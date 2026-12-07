import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { take } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { bookingmoodProductId } from '../../../core/booking/bookingmood-products';
import {
  buildDayKinds,
  overlayWorkerDayStatuses,
} from '../../../core/booking/channel/booking-channel-calendar';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { CABIN_POLICIES, CabinListing } from '../../../core/content/cabin-catalog';
import { CabinAvailability, DayStatus } from '../../../core/models/booking.models';
import { SearchState } from '../../../core/search/search-state.service';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { nightCount, startOfDay, toDateKey } from '../../../core/utils/date-utils';
import {
  RangeCalendarDayData,
  RangeCalendarDays,
  RangeCalendarState,
  RangeSelection,
  addMonths,
  checkoutVerdict,
  isUsablePrice,
  monthStart,
  stayTotal,
} from '../../../shared/range-calendar/range-calendar.model';

/** Months the desktop picker shows; data is loaded for this window. */
export const CABIN_CALENDAR_MONTHS = 2;

export interface BookingSummaryLine {
  label: string;
  amount: number;
}

/** Stay estimate for hosts that don't use the channel `app-price-summary`. */
export interface BookingEstimate {
  lines: BookingSummaryLine[];
  total: number;
  note: string;
}

/**
 * What the cabin page's booking card, mobile bar and date picker need, whichever booking
 * backend is on. Two implementations:
 * - `ChannelCabinBookingSource` (custom booking components on): the Bookingmood channel state,
 *   its quote and cart-validate APIs, and its stay-range guards.
 * - `SearchCabinBookingSource` (default site): the shared `SearchState` and a read-only
 *   `/api/availability` quote for the visible window; Continue links to checkout.
 *
 * Dates are only written through each backend's own APIs (`beginDateSelection` +
 * `completeStayRange`, or `SearchState.setCheckIn/Out`). Check-out is exclusive.
 */
export abstract class CabinBookingSource {
  abstract readonly mode: 'channel' | 'search';
  abstract readonly checkIn: Signal<Date | null>;
  abstract readonly checkOut: Signal<Date | null>;
  /** Availability, per-night prices and min-stay for the visible two-month window. */
  abstract readonly days: Signal<RangeCalendarDays>;
  abstract readonly calendarState: Signal<RangeCalendarState>;
  abstract readonly minNights: Signal<number>;
  abstract readonly guests: Signal<number>;
  abstract readonly maxGuests: Signal<number>;
  /** Stay problem to announce (reserved nights in range, minimum stay). */
  abstract readonly notice: Signal<string | null>;
  /** Preview builds: dates are browsable but booking is off. */
  abstract readonly bookingOff: Signal<boolean>;
  abstract readonly ctaLabel: Signal<string>;
  abstract readonly canContinue: Signal<boolean>;
  /** Set when Continue is a plain link (default site). */
  abstract readonly continueHref: Signal<string | null>;
  /** Total for the mobile bar, or null when no priced stay is selected. */
  abstract readonly stayTotal: Signal<number | null>;
  /** Estimate lines for the card (search mode). Channel mode renders `app-price-summary`. */
  abstract readonly estimate: Signal<BookingEstimate | null>;

  readonly nights = computed(() => {
    const checkIn = this.checkIn();
    const checkOut = this.checkOut();
    return checkIn && checkOut ? nightCount(checkIn, checkOut) : 0;
  });

  /** Called in the browser when the page shows a cabin (and again when it switches cabins). */
  abstract connect(cabin: CabinListing): void;
  /** First visible month of the picker; loads that window. */
  abstract showMonth(month: Date): void;
  /** Commit a picked range. Returns false when the backend refused it (see `notice`). */
  abstract applyRange(selection: RangeSelection): boolean;
  abstract changeGuests(delta: number): void;
  abstract retry(): void;
  abstract continue(): void;
}

/** Checkout link for a cabin with the current search (default site). */
export function cabinCheckoutHref(cabin: CabinListing | undefined, search: SearchState): string {
  if (!cabin) {
    return '/cabins';
  }
  const productId = bookingmoodProductId(cabin.id);
  const url = new URL('/group-booking/checkout', environment.siteBaseUrl);
  url.searchParams.set('cabin', cabin.slug);
  if (productId) {
    url.searchParams.set('product_id', productId);
  }
  const arrival = search.checkIn();
  const departure = search.checkOut();
  if (arrival && departure && !search.dateError()) {
    url.searchParams.set('start', toDateKey(arrival));
    url.searchParams.set('end', toDateKey(departure));
    url.searchParams.set('guests', String(search.adults()));
  }
  return url.pathname + url.search;
}

function isBlocked(status: DayStatus | undefined): boolean {
  return status != null && status !== 'available';
}

/** Merge Worker day statuses and day rates into calendar day data. */
function workerDayData(
  quote: Pick<CabinAvailability, 'days' | 'dayRates'> | undefined,
  key: string,
  base: RangeCalendarDayData,
): RangeCalendarDayData {
  const rate = quote?.dayRates?.[key];
  const next: RangeCalendarDayData = { ...base };
  if (isUsablePrice(rate?.price)) {
    next.price = rate.price;
  }
  if (rate?.minStay != null && rate.minStay > 1) {
    next.minNights = rate.minStay;
  }
  return next;
}

function estimateFor(days: RangeCalendarDays, selection: RangeSelection): BookingEstimate | null {
  const total = stayTotal(days, selection);
  const { checkIn, checkOut } = selection;
  if (total == null || !checkIn || !checkOut) {
    return null;
  }
  const nights = nightCount(checkIn, checkOut);
  const prices = new Set<number>();
  for (let cursor = startOfDay(checkIn); cursor < checkOut; cursor.setDate(cursor.getDate() + 1)) {
    const price = days[toDateKey(cursor)]?.price;
    if (isUsablePrice(price)) {
      prices.add(price);
    }
  }
  const nightsWord = nights === 1 ? '1 night' : `${nights} nights`;
  const label = prices.size === 1 ? `$${Math.round([...prices][0]!)} × ${nightsWord}` : nightsWord;
  return {
    lines: [{ label, amount: total }],
    total,
    note: `Plus a ${CABIN_POLICIES.deposit.figure} security deposit pre-authorization, voided 2 days after departure.`,
  };
}

/** Custom booking components on: drives the Bookingmood channel state (test site). */
@Injectable()
export class ChannelCabinBookingSource extends CabinBookingSource {
  readonly mode = 'channel' as const;
  private readonly state = inject(BookingChannelStateService);
  private readonly router = inject(Router);
  private readonly cabinId = signal<number | null>(null);
  /** Worker day statuses/rates seen so far for this cabin, so a stay quote doesn't wipe the window. */
  private readonly workerCache = signal<Pick<CabinAvailability, 'days' | 'dayRates'>>({
    days: {},
    dayRates: {},
  });

  readonly checkIn = this.state.checkIn;
  readonly checkOut = this.state.checkOut;

  private readonly productId = computed(() => {
    const id = this.cabinId();
    return id == null ? null : (this.state.productForCabinId(id)?.id ?? bookingmoodProductId(id));
  });

  private readonly workerQuote = computed(() => {
    const id = this.cabinId();
    return id == null ? undefined : this.state.workerQuotesByCabinId()[id];
  });

  private readonly mergedWorker = computed(() => {
    const cache = this.workerCache();
    const latest = this.workerQuote();
    return {
      days: { ...cache.days, ...(latest?.days ?? {}) },
      dayRates: { ...cache.dayRates, ...(latest?.dayRates ?? {}) },
    };
  });

  readonly days = computed((): RangeCalendarDays => {
    const productId = this.productId();
    if (!productId) {
      return {};
    }
    const start = monthStart(this.state.calendarMonth());
    const end = addMonths(start, CABIN_CALENDAR_MONTHS);
    const row = this.state.availabilityByProduct()[productId];
    const worker = this.mergedWorker();
    // Same rules as the channel calendar's single-cabin day map, over two months.
    const kinds = overlayWorkerDayStatuses(
      buildDayKinds(row?.events, row?.price_calendar_entries, null, start, end),
      worker.days,
    );
    const days: Record<string, RangeCalendarDayData> = {};
    for (const [key, kind] of Object.entries(kinds)) {
      const base: RangeCalendarDayData =
        kind === 'reserved' || kind === 'closed' ? { status: 'unavailable' } : {};
      days[key] = workerDayData(worker, key, base);
    }
    return days;
  });

  readonly calendarState = computed((): RangeCalendarState => {
    if (this.state.error()) {
      return 'error';
    }
    return this.state.loading() || !this.state.calendarDataReady() ? 'loading' : 'ready';
  });

  readonly minNights = computed(() => Math.max(1, this.workerQuote()?.minNights ?? 1));

  private readonly groupId = computed(() => {
    const productId = this.productId();
    return productId ? this.state.capacityGroupIdForProduct(productId) : null;
  });

  readonly guests = computed(() => {
    const productId = this.productId();
    const groupId = this.groupId();
    if (!productId || !groupId) {
      return 0;
    }
    return this.state.occupancyByProduct()[productId]?.[groupId] ?? 0;
  });

  readonly maxGuests = computed(() => {
    const productId = this.productId();
    return productId ? this.state.maxGuestsForProduct(productId) : 0;
  });

  readonly notice = computed(() => this.state.rangeConflictError() ?? this.state.minStayError());
  readonly bookingOff = this.state.reservationsOff;
  readonly ctaLabel = computed(() =>
    this.state.reservationsOff() ? 'Booking unavailable' : 'Continue to your details',
  );
  readonly canContinue = computed(() => !this.state.reservationsOff() && this.state.pricingReady());
  readonly continueHref = signal<string | null>(null).asReadonly();
  readonly stayTotal = computed(() => {
    if (!this.state.pricingReady()) {
      return null;
    }
    const total = this.state.summaryTotalDollars();
    return total > 0
      ? total
      : stayTotal(this.days(), { checkIn: this.checkIn(), checkOut: this.checkOut() });
  });
  readonly estimate = signal<BookingEstimate | null>(null).asReadonly();

  connect(cabin: CabinListing): void {
    if (this.cabinId() !== cabin.id) {
      this.workerCache.set({ days: {}, dayRates: {} });
    }
    this.cabinId.set(cabin.id);
    this.state.calendarWindowMonths.set(CABIN_CALENDAR_MONTHS);
    this.state.setSingleProductForCabin(cabin.id);
    this.state.loadChannel();
    const productId = this.productId();
    if (productId) {
      this.state.refreshAvailability([productId]);
    }
  }

  showMonth(month: Date): void {
    const current = monthStart(this.state.calendarMonth());
    const target = monthStart(month);
    const delta =
      (target.getFullYear() - current.getFullYear()) * 12 +
      (target.getMonth() - current.getMonth());
    if (delta !== 0) {
      this.rememberWorkerWindow();
      this.state.shiftMonth(delta);
    }
  }

  applyRange(selection: RangeSelection): boolean {
    const { checkIn, checkOut } = selection;
    if (!checkIn || !checkOut) {
      return false;
    }
    this.rememberWorkerWindow();
    // Existing two-step flow: first click anchors check-in, second is the exclusive check-out.
    this.state.beginDateSelection(checkIn);
    return this.state.completeStayRange(checkOut);
  }

  changeGuests(delta: number): void {
    const productId = this.productId();
    const groupId = this.groupId();
    if (productId && groupId) {
      this.state.changeOccupancy(productId, groupId, delta);
    }
  }

  retry(): void {
    this.state.loadChannel();
  }

  continue(): void {
    const id = this.cabinId();
    if (this.state.reservationsOff() || id == null || !this.canContinue()) {
      return;
    }
    void this.router.navigate(['/group-booking/checkout'], {
      queryParams: { mode: 'custom', cabin: id },
    });
  }

  private rememberWorkerWindow(): void {
    this.workerCache.set(this.mergedWorker());
  }
}

/** Default site: dates live in `SearchState`; prices come from a read-only availability quote. */
@Injectable()
export class SearchCabinBookingSource extends CabinBookingSource {
  readonly mode = 'search' as const;
  private readonly search = inject(SearchState);
  private readonly api = inject(BookingApiService);
  private readonly cabin = signal<CabinListing | null>(null);
  private readonly windowStart = signal(monthStart(new Date()));
  private readonly responses = signal<Record<string, CabinAvailability[]>>({});
  private readonly failed = signal<Record<string, boolean>>({});
  private readonly inFlight = new Set<string>();

  readonly checkIn = this.search.checkIn;
  readonly checkOut = this.search.checkOut;

  private readonly windowKey = computed(() => toDateKey(this.windowStart()));

  private readonly quote = computed(() => {
    const cabin = this.cabin();
    const rows = this.responses()[this.windowKey()];
    return cabin && rows ? rows.find((row) => row.cabinId === cabin.id) : undefined;
  });

  readonly days = computed((): RangeCalendarDays => {
    const quote = this.quote();
    if (!quote) {
      return {};
    }
    const days: Record<string, RangeCalendarDayData> = {};
    const keys = new Set([...Object.keys(quote.days ?? {}), ...Object.keys(quote.dayRates ?? {})]);
    for (const key of keys) {
      const base: RangeCalendarDayData = isBlocked(quote.days?.[key])
        ? { status: 'unavailable' }
        : {};
      days[key] = workerDayData(quote, key, base);
    }
    return days;
  });

  readonly calendarState = computed((): RangeCalendarState => {
    if (this.failed()[this.windowKey()]) {
      return 'error';
    }
    return this.quote() ? 'ready' : 'loading';
  });

  readonly minNights = computed(() => Math.max(1, this.quote()?.minNights ?? 1));
  readonly guests = this.search.adults;
  readonly maxGuests = computed(() => this.cabin()?.guests ?? 4);
  readonly notice = signal<string | null>(null).asReadonly();
  readonly bookingOff = signal(false).asReadonly();
  readonly ctaLabel = signal('Continue to your details').asReadonly();

  private readonly selection = computed(
    (): RangeSelection => ({ checkIn: this.search.checkIn(), checkOut: this.search.checkOut() }),
  );

  readonly canContinue = computed(() => this.search.canSearch());
  readonly continueHref = computed(() => cabinCheckoutHref(this.cabin() ?? undefined, this.search));
  readonly estimate = computed(() => estimateFor(this.days(), this.selection()));
  readonly stayTotal = computed(() => this.estimate()?.total ?? null);

  connect(cabin: CabinListing): void {
    this.cabin.set(cabin);
  }

  showMonth(month: Date): void {
    this.windowStart.set(monthStart(month));
    this.load();
  }

  applyRange(selection: RangeSelection): boolean {
    const { checkIn, checkOut } = selection;
    if (!checkIn || !checkOut) {
      return false;
    }
    if (checkoutVerdict(this.days(), checkIn, checkOut, this.minNights()) !== 'ok') {
      return false;
    }
    this.search.setCheckIn(checkIn);
    this.search.setCheckOut(checkOut);
    return true;
  }

  changeGuests(delta: number): void {
    const next = Math.min(this.maxGuests(), Math.max(1, this.search.adults() + delta));
    this.search.setAdults(next);
  }

  retry(): void {
    this.failed.update((current) => ({ ...current, [this.windowKey()]: false }));
    this.load();
  }

  /** Continue is a link (`continueHref`); nothing to do here. */
  continue(): void {}

  private load(): void {
    const key = this.windowKey();
    if (this.responses()[key] || this.inFlight.has(key)) {
      return;
    }
    const start = this.windowStart();
    this.inFlight.add(key);
    this.failed.update((current) => ({ ...current, [key]: false }));
    this.api
      .fetchAvailability({
        arrival: toDateKey(start),
        departure: toDateKey(addMonths(start, CABIN_CALENDAR_MONTHS)),
        adults: Math.max(1, this.search.adults()),
      })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          this.inFlight.delete(key);
          const usable = response.cabins.filter(
            (row) => row.availabilityState === undefined || row.availabilityState === 'ok',
          );
          if (usable.length === 0) {
            this.failed.update((current) => ({ ...current, [key]: true }));
            return;
          }
          this.responses.update((current) => ({ ...current, [key]: usable }));
        },
        error: () => {
          this.inFlight.delete(key);
          this.failed.update((current) => ({ ...current, [key]: true }));
        },
      });
  }
}
