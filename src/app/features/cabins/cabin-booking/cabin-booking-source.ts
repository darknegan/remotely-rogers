import { isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  PLATFORM_ID,
  Signal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { take } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { bookingmoodProductId } from '../../../core/booking/bookingmood-products';
import {
  buildDayKinds,
  overlayWorkerDayStatuses,
} from '../../../core/booking/channel/booking-channel-calendar';
import { RESERVED_STAY_RANGE_NOTICE } from '../../../core/booking/channel/booking-channel-calendar';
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
  nightsLabel,
} from '../../../shared/range-calendar/range-calendar.model';

/** Months the desktop picker shows; data is loaded for this window. */
export const CABIN_CALENDAR_MONTHS = 2;

/** Wait after the last date/guest change before quoting the exact stay (default site). */
export const STAY_QUOTE_DEBOUNCE_MS = 300;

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
  /** Shown with the picker when availability couldn't load and dates are unchecked until checkout. */
  readonly availabilityNote: Signal<string | null> = signal<string | null>(null).asReadonly();
  /** A booking link that needs no dates (default site), so guests can always reach checkout. */
  readonly bookWithoutDatesHref: Signal<string | null> = signal<string | null>(null).asReadonly();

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
export function cabinCheckoutHref(
  cabin: CabinListing | undefined,
  search: SearchState | null,
): string {
  if (!cabin) {
    return '/cabins';
  }
  const productId = bookingmoodProductId(cabin.id);
  const url = new URL('/group-booking/checkout', environment.siteBaseUrl);
  url.searchParams.set('cabin', cabin.slug);
  if (productId) {
    url.searchParams.set('product_id', productId);
  }
  const arrival = search?.checkIn();
  const departure = search?.checkOut();
  if (search && arrival && departure && !search.dateError()) {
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

/** Custom booking components on: drives the Bookingmood channel state (test site). */
@Injectable()
export class ChannelCabinBookingSource extends CabinBookingSource {
  readonly mode = 'channel' as const;
  private readonly state = inject(BookingChannelStateService);
  private readonly router = inject(Router);
  private readonly cabinId = signal<number | null>(null);
  private readonly connectedCabin = signal<CabinListing | null>(null);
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

  /** Set when a picked range was refused before touching the committed stay. */
  private readonly refusedNotice = signal<string | null>(null);
  readonly notice = computed(
    () => this.refusedNotice() ?? this.state.rangeConflictError() ?? this.state.minStayError(),
  );
  readonly bookingOff = this.state.reservationsOff;
  readonly ctaLabel = computed(() =>
    this.state.reservationsOff() ? 'Booking unavailable' : 'Continue to your details',
  );
  readonly canContinue = computed(() => !this.state.reservationsOff() && this.state.pricingReady());
  readonly continueHref = signal<string | null>(null).asReadonly();
  override readonly bookWithoutDatesHref = computed(() => {
    const cabin = this.connectedCabin();
    if (!cabin || this.state.reservationsOff()) {
      return null;
    }
    return cabinCheckoutHref(cabin, null);
  });
  readonly stayTotal = computed(() => {
    if (!this.state.pricingReady()) {
      return null;
    }
    // Only the quoted stay total; day rates are a window average, not real nightly prices.
    const total = this.state.summaryTotalDollars();
    return total > 0 ? total : null;
  });
  readonly estimate = signal<BookingEstimate | null>(null).asReadonly();

  connect(cabin: CabinListing): void {
    if (this.cabinId() !== cabin.id) {
      this.workerCache.set({ days: {}, dayRates: {} });
      this.refusedNotice.set(null);
    }
    this.cabinId.set(cabin.id);
    this.connectedCabin.set(cabin);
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
    // Refuse up front so an already-committed stay isn't wiped (beginDateSelection clears it).
    if (this.state.checkOut() && !this.state.stayRangeAllowed(checkIn, checkOut)) {
      this.refusedNotice.set(RESERVED_STAY_RANGE_NOTICE);
      return false;
    }
    this.refusedNotice.set(null);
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

/** Shown when the default site couldn't load availability; dates still work and checkout re-checks them. */
export const AVAILABILITY_UNAVAILABLE_NOTE =
  'Live availability didn’t load. You can still pick dates; they’re confirmed at checkout.';

/**
 * Default site: dates live in `SearchState`. A read-only `/api/availability` quote for the visible
 * window marks booked nights; when it fails (error, unconfigured, rate-limited) the picker still
 * works with no availability data, because checkout re-checks the stay. The estimate is a quote for
 * the exact selected stay, never a window average.
 */
@Injectable()
export class SearchCabinBookingSource extends CabinBookingSource {
  readonly mode = 'search' as const;
  private readonly search = inject(SearchState);
  private readonly api = inject(BookingApiService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cabin = signal<CabinListing | null>(null);
  private readonly windowStart = signal(windowStartFor(new Date()));
  private readonly responses = signal<Record<string, CabinAvailability[]>>({});
  private readonly failed = signal<Record<string, boolean>>({});
  private readonly inFlight = new Set<string>();
  /** Successful exact-stay totals by `cabin|arrival|departure|adults`. Failures are not kept. */
  private readonly stayQuotes = signal<Record<string, number>>({});
  /** Failed exact-stay keys; cleared on the next open, Apply or Retry so they can be fetched again. */
  private readonly stayFailed = signal<Record<string, true>>({});
  private readonly stayInFlight = new Set<string>();
  private stayQuoteTimer: ReturnType<typeof setTimeout> | null = null;

  readonly checkIn = this.search.checkIn;
  readonly checkOut = this.search.checkOut;

  private readonly windowKey = computed(() => toDateKey(this.windowStart()));

  private readonly quote = computed(() => {
    const cabin = this.cabin();
    const rows = this.responses()[this.windowKey()];
    return cabin && rows ? rows.find((row) => row.cabinId === cabin.id) : undefined;
  });

  /** Availability is unknown for this window (request failed, or no usable row for this cabin). */
  private readonly degraded = computed(() => {
    if (this.failed()[this.windowKey()]) {
      return true;
    }
    return Boolean(this.responses()[this.windowKey()]) && !this.quote();
  });

  /**
   * Booked / blocked nights only. The Worker's window quote spreads one window-long price evenly
   * across nights, so its per-night "prices" are not real nightly rates and are not shown.
   */
  readonly days = computed((): RangeCalendarDays => {
    const quote = this.quote();
    if (!quote) {
      return {};
    }
    const days: Record<string, RangeCalendarDayData> = {};
    for (const [key, status] of Object.entries(quote.days ?? {})) {
      if (isBlocked(status)) {
        days[key] = { status: 'unavailable' };
      }
    }
    return days;
  });

  readonly calendarState = computed((): RangeCalendarState => {
    if (this.degraded()) {
      // No availability data: every future day is selectable (min-stay unknown).
      return 'ready';
    }
    return this.quote() ? 'ready' : 'loading';
  });

  readonly minNights = computed(() =>
    this.degraded() ? 1 : Math.max(1, this.quote()?.minNights ?? 1),
  );
  readonly guests = this.search.adults;
  readonly maxGuests = computed(() => this.cabin()?.guests ?? 4);
  readonly notice = signal<string | null>(null).asReadonly();
  override readonly availabilityNote = computed(() =>
    this.degraded() ? AVAILABILITY_UNAVAILABLE_NOTE : null,
  );
  readonly bookingOff = signal(false).asReadonly();
  readonly ctaLabel = signal('Continue to your details').asReadonly();

  readonly canContinue = computed(() => this.search.canSearch());
  readonly continueHref = computed(() => cabinCheckoutHref(this.cabin() ?? undefined, this.search));
  /** Checkout for this cabin with no dates (what the old "Book now" did); always works. */
  override readonly bookWithoutDatesHref = computed(() =>
    cabinCheckoutHref(this.cabin() ?? undefined, null),
  );

  private readonly stayKey = computed(() => {
    const cabin = this.cabin();
    const checkIn = this.search.checkIn();
    const checkOut = this.search.checkOut();
    if (!cabin || !checkIn || !checkOut || !this.search.canSearch()) {
      return null;
    }
    return `${cabin.id}|${toDateKey(checkIn)}|${toDateKey(checkOut)}|${Math.max(1, this.search.adults())}`;
  });

  readonly estimate = computed((): BookingEstimate | null => {
    const key = this.stayKey();
    const total = key ? this.stayQuotes()[key] : undefined;
    const checkIn = this.search.checkIn();
    const checkOut = this.search.checkOut();
    if (!isUsablePrice(total) || !checkIn || !checkOut) {
      return null;
    }
    return {
      lines: [{ label: nightsLabel(nightCount(checkIn, checkOut)), amount: total }],
      total,
      note: `Plus a ${CABIN_POLICIES.deposit.figure} security deposit pre-authorization, voided 2 days after departure.`,
    };
  });
  readonly stayTotal = computed(() => this.estimate()?.total ?? null);

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => this.cancelStayQuote());
    effect(() => {
      const key = this.stayKey();
      if (key && this.browser) {
        untracked(() => this.scheduleStayQuote(key));
      } else {
        untracked(() => this.cancelStayQuote());
      }
    });
  }

  connect(cabin: CabinListing): void {
    this.cabin.set(cabin);
  }

  showMonth(month: Date): void {
    this.windowStart.set(windowStartFor(month));
    this.load();
    this.retryFailedStayQuote();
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
    // Quote immediately (don't wait for the debounce) and retry a previous failure for this stay.
    this.cancelStayQuote();
    const key = this.stayKey();
    if (key) {
      this.clearStayFailure(key);
      this.loadStayQuote(key);
    }
    return true;
  }

  changeGuests(delta: number): void {
    const next = Math.min(this.maxGuests(), Math.max(1, this.search.adults() + delta));
    this.search.setAdults(next);
  }

  retry(): void {
    this.failed.update((current) => ({ ...current, [this.windowKey()]: false }));
    this.load();
    this.retryFailedStayQuote();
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
        departure: toDateKey(addMonths(monthStart(start), CABIN_CALENDAR_MONTHS)),
        adults: Math.max(1, this.search.adults()),
      })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          this.inFlight.delete(key);
          const usable = response.cabins.filter(isUsableRow);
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

  /** Read-only quote for exactly the selected stay; the estimate shows only a usable total. */
  private loadStayQuote(key: string): void {
    if (key in this.stayQuotes() || key in this.stayFailed() || this.stayInFlight.has(key)) {
      return;
    }
    const [cabinId, arrival, departure, adults] = key.split('|');
    this.stayInFlight.add(key);
    const succeed = (total: number) => {
      this.stayInFlight.delete(key);
      this.clearStayFailure(key);
      this.stayQuotes.update((current) => ({ ...current, [key]: total }));
    };
    const fail = () => {
      this.stayInFlight.delete(key);
      this.stayFailed.update((current) => ({ ...current, [key]: true }));
    };
    this.api
      .fetchAvailability({ arrival: arrival!, departure: departure!, adults: Number(adults) })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          const row = response.cabins.find((item) => String(item.cabinId) === cabinId);
          if (row && isUsableRow(row) && isUsablePrice(row.totalPrice)) {
            succeed(row.totalPrice);
          } else {
            fail();
          }
        },
        error: () => fail(),
      });
  }

  private scheduleStayQuote(key: string): void {
    this.cancelStayQuote();
    this.stayQuoteTimer = setTimeout(() => {
      this.stayQuoteTimer = null;
      this.loadStayQuote(key);
    }, STAY_QUOTE_DEBOUNCE_MS);
  }

  private cancelStayQuote(): void {
    if (this.stayQuoteTimer != null) {
      clearTimeout(this.stayQuoteTimer);
      this.stayQuoteTimer = null;
    }
  }

  private clearStayFailure(key: string): void {
    if (!(key in this.stayFailed())) {
      return;
    }
    this.stayFailed.update((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  /** A failed quote is not cached forever: opening the picker, Apply or Retry can fetch it again. */
  private retryFailedStayQuote(): void {
    const key = this.stayKey();
    if (!key || !(key in this.stayFailed())) {
      return;
    }
    this.clearStayFailure(key);
    this.loadStayQuote(key);
  }
}

function isUsableRow(row: CabinAvailability): boolean {
  return row.availabilityState === undefined || row.availabilityState === 'ok';
}

/** First day the picker loads for a month: today when that month is the current one. */
function windowStartFor(month: Date): Date {
  const first = monthStart(month);
  const today = startOfDay(new Date());
  return first < today ? today : first;
}
