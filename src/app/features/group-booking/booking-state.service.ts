import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, take } from 'rxjs';

import { minStayAtArrival } from '../../core/booking/min-stay-at-arrival';
import { BookingApiService } from '../../core/services/booking-api.service';
import {
  CabinAvailability,
  CabinCartItem,
  CabinConfig,
  CabinSelection,
  DateRange,
  BookingStatusResponse,
  GuestDetails,
} from '../../core/models/booking.models';
import {
  addDays,
  differenceInCalendarDays,
  eachNight,
  nightCount,
  parseDateKey,
  startOfDay,
  toDateKey,
} from '../../core/utils/date-utils';
import { findNextOpenStay, formatNextOpenLabel } from './booking-next-open';
import { chargeNightPrice } from '../../core/utils/night-price';
import {
  loadBookingStatusToken,
  saveBookingStatusToken,
} from '../../core/booking/booking-status-token.store';

const MAX_AUTO_FILL_GAP_DAYS = 5;
const CART_STORAGE_KEY = 'rr-group-booking-cart';

/** Fallback window before the calendar measures how many days fit. */
export const DEFAULT_VIEW_DAYS = 14;
export const MIN_VIEW_DAYS = 7;
export const MAX_VIEW_DAYS = 28;

interface PendingCellSelection {
  cabinId: number;
  arrival: Date;
}

interface PersistedCart {
  guestCount: number;
  cabinGuestCounts?: Record<string, number>;
  cabinSelections: Record<string, { cabinId: number; arrival: string; departure: string }>;
  availabilityMap: Record<number, CabinAvailability>;
}

@Injectable()
export class BookingStateService {
  private readonly api = inject(BookingApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly config = this.api.getConfig();
  readonly cabins = this.config.cabins;

  readonly viewStartDate = signal<Date | null>(null);
  readonly viewDayCount = signal(DEFAULT_VIEW_DAYS);
  readonly guestCount = signal(2);
  /** Per-cabin guest counts from custom channel occupancy (falls back to shared guestCount). */
  readonly cabinGuestCounts = signal<Record<number, number>>({});
  readonly availabilityMap = signal<Record<number, CabinAvailability>>({});
  private readonly cabinSelectionsState = signal<Record<number, CabinSelection>>({});
  /** Read-only so external writers must go through `replaceCabinSelections`. */
  readonly cabinSelections = this.cabinSelectionsState.asReadonly();
  readonly pendingSelection = signal<PendingCellSelection | null>(null);
  /** First-click 1-night placeholders, keyed by cabin id.
   * Survives a click on another row, which overwrites the global pending slot.
   */
  private readonly firstClickPlaceholders = signal<Record<number, Date>>({});
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly dateError = signal<string | null>(null);
  readonly selectionError = signal<string | null>(null);
  readonly hasSearched = signal(false);
  readonly checkoutLoading = signal(false);
  readonly checkoutError = signal<string | null>(null);
  readonly checkoutReference = signal<string | null>(null);
  /** `true` / `false` only after an availability response; `null` while unknown (loading or never fetched). */
  readonly bookingEnabled = signal<boolean | null>(null);
  readonly bookingStatus = signal<BookingStatusResponse | null>(null);
  readonly nextOpenLabels = signal<Record<number, string>>({});
  /** Latest `revalidateSavedCart` call; a response for an older one is ignored. */
  private revalidateRequestId = 0;

  /** Set when session cart lines were dropped or corrected after revalidation. */
  readonly savedCartAdjusted = signal(false);
  /** Stay dates from the cabins listing bar (checkout-exclusive). */
  readonly listingStayRange = signal<DateRange | null>(null);
  private readonly listingQuotes = signal<Record<number, CabinAvailability>>({});

  readonly viewRange = computed((): DateRange | null => {
    const start = this.viewStartDate();
    if (!start) {
      return null;
    }

    return {
      arrival: start,
      departure: addDays(start, this.viewDayCount()),
    };
  });

  readonly timelineDates = computed(() => {
    const range = this.viewRange();
    if (!range) {
      return [];
    }

    return eachNight(range.arrival, range.departure);
  });

  readonly headerMonth = computed(() => {
    const range = this.viewRange();
    if (!range) {
      return '';
    }

    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
    }).format(range.arrival);
  });

  readonly cartItems = computed((): CabinCartItem[] => {
    const selections = this.cabinSelections();
    const quotes = this.availabilityMap();

    return this.cabins
      .filter((cabin) => selections[cabin.id])
      .map((cabin) => {
        const selection = selections[cabin.id];
        const quote = quotes[cabin.id];
        const nights = nightCount(selection.arrival, selection.departure);
        const stayNights = eachNight(selection.arrival, selection.departure);
        const nightsTotal = stayNights.reduce(
          (sum, night) => sum + chargeNightPrice(quote, night),
          0,
        );

        return {
          cabin,
          selection,
          nights,
          guests: this.cabinGuestCounts()[cabin.id] ?? this.guestCount(),
          totalPrice: nightsTotal + (quote?.cleaningFee ?? 0),
          currency: quote?.currency ?? 'USD',
        };
      });
  });

  readonly selectedTotal = computed(() =>
    this.cartItems().reduce((sum, item) => sum + item.totalPrice, 0),
  );

  readonly cartMinStayError = computed(() => {
    for (const item of this.cartItems()) {
      const required = this.minNightsRequiredForCabin(item.cabin.id, item.selection.arrival);
      if (item.nights < required) {
        return `Minimum stay is ${required} nights per cabin.`;
      }
    }
    return null;
  });

  /** Mirrors Worker availability when writes are explicitly off (`bookingEnabled === false`). */
  readonly reservationsOff = computed(() => this.bookingEnabled() === false);

  readonly checkoutBlockedByWorker = computed(() => this.bookingEnabled() === false);

  /** Cart is ready to open checkout (does not treat loading/error as write-disabled). */
  readonly canContinue = computed(
    () =>
      this.cartItems().length > 0 && !this.dateError() && !this.cartMinStayError(),
  );

  readonly canCheckout = computed(
    () => this.bookingEnabled() === true && this.canContinue(),
  );

  constructor() {
    this.hydrateCart();
    effect(() => {
      this.guestCount();
      this.cabinSelections();
      this.availabilityMap();
      this.persistCart();
    });
  }

  setGuestCount(count: number): void {
    const max = this.config.maxGuestsPerCabin;
    this.guestCount.set(Math.min(max, Math.max(1, count)));
  }

  /** Align embedded calendar with the cabins listing date bar. */
  syncFromListingSearch(arrival: Date, departure: Date, adults: number): void {
    this.listingStayRange.set({ arrival, departure });
    this.setGuestCount(adults);
    this.setViewStartDate(arrival);
    if (this.dateError()) {
      return;
    }

    this.searchAvailability();
  }

  /** Merge day-level quotes from the listing search into the calendar map (same API payload). */
  mergeListingAvailability(quotes: Record<number, CabinAvailability>): void {
    if (Object.keys(quotes).length === 0) {
      return;
    }

    this.listingQuotes.set(quotes);
    this.applyListingQuoteMerge();
  }

  isInListingStay(date: Date): boolean {
    const range = this.listingStayRange();
    if (!range) {
      return false;
    }

    const key = toDateKey(date);
    return key >= toDateKey(range.arrival) && key < toDateKey(range.departure);
  }

  refreshNextOpenLabels(
    cabinIds: number[],
    checkout: Date,
    quotes: Record<number, CabinAvailability>,
  ): void {
    if (cabinIds.length === 0) {
      this.nextOpenLabels.set({});
      return;
    }

    const labels: Record<number, string> = {};
    const needsHorizon: number[] = [];

    for (const cabinId of cabinIds) {
      const quote = quotes[cabinId];
      const window = findNextOpenStay(
        quote?.days ?? {},
        checkout,
        quote?.minNights ?? quote?.dayRates?.[toDateKey(checkout)]?.minStay ?? 1,
      );
      if (window) {
        labels[cabinId] = formatNextOpenLabel(window);
      } else {
        needsHorizon.push(cabinId);
      }
    }

    if (needsHorizon.length === 0) {
      this.nextOpenLabels.set(labels);
      return;
    }

    const horizonStart = startOfDay(checkout);
    const horizonEnd = addDays(horizonStart, 60);

    this.api
      .fetchAvailability({
        arrival: toDateKey(horizonStart),
        departure: toDateKey(horizonEnd),
        adults: this.guestCount(),
      })
      .subscribe({
        next: (response) => {
          const extended = Object.fromEntries(response.cabins.map((c) => [c.cabinId, c]));
          for (const cabinId of needsHorizon) {
            const quote = extended[cabinId];
            const window = findNextOpenStay(
        quote?.days ?? {},
        checkout,
        quote?.minNights ?? quote?.dayRates?.[toDateKey(checkout)]?.minStay ?? 1,
      );
            if (window) {
              labels[cabinId] = formatNextOpenLabel(window);
            } else {
              labels[cabinId] = 'Check calendar for open nights';
            }
          }
          this.nextOpenLabels.set({ ...labels });
        },
        error: () => {
          for (const cabinId of needsHorizon) {
            labels[cabinId] = 'Check calendar for open nights';
          }
          this.nextOpenLabels.set({ ...labels });
        },
      });
  }

  getDefaultViewStartDate(): Date {
    return startOfDay(new Date());
  }

  initializeDefaultView(): void {
    if (this.viewStartDate()) {
      return;
    }

    this.setViewStartDate(this.getDefaultViewStartDate());
  }

  resetToDefaultView(): void {
    this.setViewStartDate(this.getDefaultViewStartDate());
    this.searchAvailability();
  }

  shiftView(direction: -1 | 1): void {
    const start = this.viewStartDate();
    if (!start) {
      return;
    }

    this.setViewStartDate(addDays(start, direction * this.viewDayCount()));
    this.searchAvailability();
  }

  /**
   * Show as many nights as fit the calendar width. Refetches only after a
   * search has already run, so the first load can measure before fetching.
   */
  setViewDayCount(days: number): void {
    if (!Number.isFinite(days)) {
      return;
    }

    const next = Math.min(MAX_VIEW_DAYS, Math.max(MIN_VIEW_DAYS, Math.trunc(days)));
    if (next === this.viewDayCount()) {
      return;
    }

    this.viewDayCount.set(next);
    if (this.hasSearched() && this.viewStartDate() && !this.dateError()) {
      this.searchAvailability();
    }
  }

  setViewStartDate(date: Date | null): void {
    if (!date) {
      this.dateError.set('Select a start date for the calendar.');
      this.viewStartDate.set(null);
      return;
    }

    const normalized = startOfDay(date);
    const today = startOfDay(new Date());

    if (normalized < today) {
      this.dateError.set('Start date cannot be in the past.');
      this.viewStartDate.set(null);
      return;
    }

    this.dateError.set(null);
    this.viewStartDate.set(normalized);
  }

  searchAvailability(): void {
    const range = this.viewRange();
    if (!range || this.dateError()) {
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.hasSearched.set(true);
    this.checkoutReference.set(null);
    this.checkoutError.set(null);

    this.api
      .fetchAvailability({
        arrival: toDateKey(range.arrival),
        departure: toDateKey(range.departure),
        adults: this.guestCount(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          if (response.bookingEnabled === true) {
            this.bookingEnabled.set(true);
          } else if (response.bookingEnabled === false) {
            this.bookingEnabled.set(false);
          }
          const map: Record<number, CabinAvailability> = {};
          for (const cabin of response.cabins) {
            map[cabin.cabinId] = cabin;
          }
          this.availabilityMap.set(map);
          this.applyListingQuoteMerge();
        },
        error: () => {
          this.error.set('Availability unavailable. Please try again later.');
          this.availabilityMap.set({});
        },
      });
  }

  selectCell(cabinId: number, date: Date): void {
    this.selectionError.set(null);

    if (!this.isCellSelectable(cabinId, date)) {
      return;
    }

    const normalized = startOfDay(date);
    const existing = this.cabinSelections()[cabinId];

    if (existing && this.isDateInCabinSelection(cabinId, normalized)) {
      this.clearCabinSelection(cabinId);
      return;
    }

    if (!existing) {
      const pending = this.pendingSelection();
      if (pending?.cabinId === cabinId && toDateKey(pending.arrival) !== toDateKey(normalized)) {
        const anchor = startOfDay(pending.arrival);
        const gapDays = Math.abs(differenceInCalendarDays(anchor, normalized));

        if (gapDays >= 1 && gapDays <= MAX_AUTO_FILL_GAP_DAYS) {
          this.applyCheckoutRange(cabinId, anchor, normalized);
          this.pendingSelection.set({ cabinId, arrival: normalized });
          return;
        }
      }

      this.applySelection(cabinId, normalized, normalized, { merge: false });
      if (!this.selectionError()) {
        this.markFirstClickPlaceholder(cabinId, normalized);
      }
      this.pendingSelection.set({ cabinId, arrival: normalized });
      return;
    }

    const pending = this.pendingSelection();
    const anchor =
      pending?.cabinId === cabinId ? startOfDay(pending.arrival) : addDays(existing.departure, -1);
    const gapDays = Math.abs(differenceInCalendarDays(anchor, normalized));

    if (gapDays >= 1 && gapDays <= MAX_AUTO_FILL_GAP_DAYS) {
      this.applyCheckoutRange(cabinId, anchor, normalized);
      this.pendingSelection.set({ cabinId, arrival: normalized });
      return;
    }

    const extended = this.extendSelectionByOneDay(existing, normalized);
    if (extended && this.isRangeAvailable(cabinId, extended.arrival, extended.departure)) {
      this.assignCabinSelection(cabinId, { cabinId, ...extended });
      this.pendingSelection.set({ cabinId, arrival: normalized });
      return;
    }

    this.applySelection(cabinId, normalized, normalized, { merge: false });
    if (!this.selectionError()) {
      this.markFirstClickPlaceholder(cabinId, normalized);
    }
    this.pendingSelection.set({ cabinId, arrival: normalized });
  }

  clearCabinSelection(cabinId: number): void {
    this.removeCabinSelection(cabinId);
    if (this.pendingSelection()?.cabinId === cabinId) {
      this.pendingSelection.set(null);
    }
  }

  isCellSelectable(cabinId: number, date: Date): boolean {
    const today = startOfDay(new Date());
    if (startOfDay(date) < today) {
      return false;
    }

    const quote = this.availabilityMap()[cabinId];
    const status = quote?.days?.[toDateKey(date)];
    return status === 'available';
  }

  isCabinSelected(cabinId: number): boolean {
    return !!this.cabinSelections()[cabinId];
  }

  isDateInCabinSelection(cabinId: number, date: Date): boolean {
    const selection = this.cabinSelections()[cabinId];
    if (!selection) {
      return false;
    }

    const key = toDateKey(date);
    return key >= toDateKey(selection.arrival) && key < toDateKey(selection.departure);
  }

  isPendingAnchor(cabinId: number, date: Date): boolean {
    const pending = this.pendingSelection();
    if (!pending || pending.cabinId !== cabinId) {
      return false;
    }

    return toDateKey(pending.arrival) === toDateKey(date);
  }

  isDateInPendingRange(cabinId: number, date: Date): boolean {
    const pending = this.pendingSelection();
    if (!pending || pending.cabinId !== cabinId) {
      return false;
    }

    return toDateKey(date) === toDateKey(pending.arrival);
  }

  getCabinById(cabinId: number): CabinConfig | undefined {
    return this.cabins.find((cabin) => cabin.id === cabinId);
  }

  getCabinSelection(cabinId: number): CabinSelection | undefined {
    return this.cabinSelections()[cabinId];
  }

  /**
   * Replace cart stays from outside the cell-click path (channel sync, cart
   * revalidation, hydration, tests). Always clears first-click placeholders
   * so a stale 1-night flag cannot make a later click drop a checkout night.
   */
  replaceCabinSelections(selections: Record<number, CabinSelection>): void {
    this.cabinSelectionsState.set({ ...selections });
    this.clearAllFirstClickPlaceholders();
  }

  submitCheckout(guest: GuestDetails): void {
    if (this.bookingEnabled() !== true || this.cartItems().length === 0 || this.checkoutLoading()) {
      return;
    }

    this.checkoutLoading.set(true);
    this.checkoutError.set(null);

    this.api
      .createCheckout({
        guest,
        adults: this.guestCount(),
        embed: this.route?.snapshot.queryParamMap.get('embed') === '1',
        cabins: this.cartItems().map((item) => ({
          cabinId: item.cabin.id,
          arrival: toDateKey(item.selection.arrival),
          departure: toDateKey(item.selection.departure),
        })),
      })
      .subscribe({
        next: (response) => {
          if (response.reference) {
            this.checkoutReference.set(response.reference);
          }

          this.api.resetCheckoutIdempotencyKey();

          if (response.reference && response.statusToken) {
            saveBookingStatusToken(response.reference, response.statusToken);
          }

          const paymentUrl = response.paymentUrl ?? response.url;
          if (typeof window !== 'undefined' && paymentUrl) {
            window.location.assign(paymentUrl);
            return;
          }

          if (typeof window !== 'undefined' && response.reference) {
            void this.router.navigate(['/group-booking/checkout/success'], {
              queryParams: { reference: response.reference },
              queryParamsHandling: 'merge',
            });
            return;
          }

          this.checkoutLoading.set(false);
          this.checkoutError.set('Bookingmood did not return a payment link.');
        },
        error: (error: { error?: { error?: string } }) => {
          this.checkoutLoading.set(false);
          this.checkoutError.set(
            error?.error?.error ?? 'Unable to start checkout. Please try again.',
          );
        },
      });
  }

  loadCheckoutReference(reference: string, statusToken?: string | null): void {
    if (!reference) {
      return;
    }

    this.checkoutReference.set(reference);
    this.bookingStatus.set(null);
    this.checkoutLoading.set(true);
    this.checkoutError.set(null);

    const token = statusToken?.trim() ?? loadBookingStatusToken(reference);
    if (!token) {
      this.checkoutLoading.set(false);
      this.checkoutError.set(
        'We could not verify this booking yet. Open the confirmation link from checkout or contact the host.',
      );
      return;
    }

    this.api.getBookingStatus(reference, token).subscribe({
      next: (status) => {
        this.bookingStatus.set(status);
        this.checkoutLoading.set(false);
      },
      error: () => {
        this.checkoutLoading.set(false);
        this.checkoutError.set(
          'We could not verify this booking yet. Payment and confirmation are only shown after webhook-verified status is available.',
        );
      },
    });
  }

  startNewBooking(): void {
    this.checkoutReference.set(null);
    this.checkoutError.set(null);
  }

  /**
   * Complete a stay from two cell clicks. The later date is exclusive check-out
   * (not a paid night), matching the single-cabin calendar and Bookingmood
   * `[arrival, departure)` intervals.
   *
   * The first click stores a 1-night placeholder. Completing the range must
   * replace that placeholder (no merge), or a backward second click would keep
   * the placeholder check-out and overcount nights. Merge stays on after a
   * finished stay so a later click can extend it.
   */
  private applyCheckoutRange(cabinId: number, a: Date, b: Date): void {
    const arrival = a <= b ? a : b;
    const checkout = a <= b ? b : a;
    const wasPlaceholder = this.isFirstClickPlaceholder(cabinId);
    this.applySelection(cabinId, arrival, addDays(checkout, -1), {
      merge: !wasPlaceholder,
    });
  }

  /** True when this cabin still has an unresolved first-click 1-night placeholder. */
  private isFirstClickPlaceholder(cabinId: number): boolean {
    const existing = this.cabinSelections()[cabinId];
    const placeholderArrival = this.firstClickPlaceholders()[cabinId];
    if (!existing || !placeholderArrival) {
      return false;
    }

    return (
      toDateKey(existing.arrival) === toDateKey(placeholderArrival) &&
      toDateKey(existing.departure) === toDateKey(addDays(existing.arrival, 1))
    );
  }

  private markFirstClickPlaceholder(cabinId: number, arrival: Date): void {
    this.firstClickPlaceholders.update((current) => ({
      ...current,
      [cabinId]: startOfDay(arrival),
    }));
  }

  private clearFirstClickPlaceholder(cabinId: number): void {
    if (!(cabinId in this.firstClickPlaceholders())) {
      return;
    }

    this.firstClickPlaceholders.update((current) => {
      const next = { ...current };
      delete next[cabinId];
      return next;
    });
  }

  private clearAllFirstClickPlaceholders(): void {
    if (Object.keys(this.firstClickPlaceholders()).length === 0) {
      return;
    }
    this.firstClickPlaceholders.set({});
  }

  /** Write one cabin's stay and drop its first-click placeholder. */
  private assignCabinSelection(cabinId: number, selection: CabinSelection): void {
    this.cabinSelectionsState.update((current) => ({
      ...current,
      [cabinId]: selection,
    }));
    this.clearFirstClickPlaceholder(cabinId);
  }

  private removeCabinSelection(cabinId: number): void {
    if (!(cabinId in this.cabinSelections())) {
      this.clearFirstClickPlaceholder(cabinId);
      return;
    }
    this.cabinSelectionsState.update((current) => {
      const next = { ...current };
      delete next[cabinId];
      return next;
    });
    this.clearFirstClickPlaceholder(cabinId);
  }

  private applySelection(
    cabinId: number,
    rangeStart: Date,
    rangeEndLastNight: Date,
    options: { merge?: boolean } = { merge: true },
  ): void {
    let arrival = startOfDay(rangeStart);
    let lastNight = startOfDay(rangeEndLastNight);

    if (lastNight < arrival) {
      [arrival, lastNight] = [lastNight, arrival];
    }

    const existing = this.cabinSelections()[cabinId];
    if (existing && options.merge !== false) {
      if (arrival > existing.arrival) {
        arrival = existing.arrival;
      }

      const existingLastNight = addDays(existing.departure, -1);
      if (lastNight < existingLastNight) {
        lastNight = existingLastNight;
      }
    }

    const departure = addDays(lastNight, 1);

    if (!this.isRangeAvailable(cabinId, arrival, departure)) {
      this.selectionError.set(
        'Some nights in that range are unavailable. Choose consecutive available dates.',
      );
      return;
    }

    const requiredMin = this.minNightsRequiredForCabin(cabinId, arrival);
    if (nightCount(arrival, departure) < requiredMin) {
      this.selectionError.set(`Minimum stay is ${requiredMin} nights per cabin.`);
      return;
    }

    this.selectionError.set(null);

    this.assignCabinSelection(cabinId, { cabinId, arrival, departure });
  }

  private extendSelectionByOneDay(
    selection: CabinSelection,
    date: Date,
  ): { arrival: Date; departure: Date } | null {
    const normalized = startOfDay(date);
    const dayBeforeArrival = addDays(selection.arrival, -1);
    const checkout = selection.departure;
    const dayAfterCheckout = addDays(selection.departure, 1);

    if (toDateKey(normalized) === toDateKey(dayBeforeArrival)) {
      return { arrival: normalized, departure: selection.departure };
    }

    // Clicking the current check-out day does not add a night.
    if (toDateKey(normalized) === toDateKey(checkout)) {
      return { arrival: selection.arrival, departure: selection.departure };
    }

    if (toDateKey(normalized) === toDateKey(dayAfterCheckout)) {
      return { arrival: selection.arrival, departure: normalized };
    }

    return null;
  }

  private minNightsRequiredForCabin(cabinId: number, arrival: Date): number {
    return minStayAtArrival(this.availabilityMap()[cabinId], arrival);
  }

  private isRangeAvailable(cabinId: number, arrival: Date, departure: Date): boolean {
    const quote = this.availabilityMap()[cabinId];
    if (!quote) {
      return false;
    }

    return eachNight(arrival, departure).every(
      (night) => quote.days[toDateKey(night)] === 'available',
    );
  }

  private applyListingQuoteMerge(): void {
    const quotes = this.listingQuotes();
    if (Object.keys(quotes).length === 0) {
      return;
    }

    this.availabilityMap.update((current) => {
      const next = { ...current };
      for (const [id, quote] of Object.entries(quotes)) {
        const cabinId = Number(id);
        const existing = next[cabinId];
        if (!existing) {
          next[cabinId] = quote;
          continue;
        }

        next[cabinId] = {
          ...existing,
          days: { ...existing.days, ...quote.days },
          dayRates: { ...existing.dayRates, ...quote.dayRates },
        };
      }
      return next;
    });
  }

  /** Drop or fix session cart lines that no longer match availability, guests, or min-stay. */
  revalidateSavedCart(onComplete?: () => void): void {
    // A newer call supersedes any response still in flight: that response was computed from the
    // cart as it was, and applying it later would bring back cabins dropped since.
    const requestId = ++this.revalidateRequestId;
    const isStale = () => requestId !== this.revalidateRequestId;
    const selections = this.cabinSelections();
    const cabinIds = Object.keys(selections).map(Number).filter(Number.isFinite);
    if (cabinIds.length === 0) {
      onComplete?.();
      return;
    }

    // Each cabin keeps its own stay. One Worker call covers every stay, and each cabin is
    // then checked against its own nights, so cabins with different dates or night counts
    // are validated together instead of being measured against the first cabin's dates.
    const stays = cabinIds.flatMap((cabinId) => (selections[cabinId] ? [selections[cabinId]!] : []));
    if (stays.length === 0) {
      onComplete?.();
      return;
    }
    const windowArrival = stays.reduce(
      (earliest, stay) => (stay.arrival < earliest ? stay.arrival : earliest),
      stays[0]!.arrival,
    );
    const windowDeparture = stays.reduce(
      (latest, stay) => (stay.departure > latest ? stay.departure : latest),
      stays[0]!.departure,
    );

    const initialGuestTotal = this.guestCount();
    this.api
      .fetchAvailability({
        arrival: toDateKey(windowArrival),
        departure: toDateKey(windowDeparture),
        adults: Math.max(1, this.guestCount()),
      })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          if (isStale()) {
            onComplete?.();
            return;
          }
          this.bookingEnabled.set(response.bookingEnabled ?? null);
          const quotes = Object.fromEntries(response.cabins.map((row) => [row.cabinId, row]));
          this.availabilityMap.set(quotes);

          const nextSelections: Record<number, CabinSelection> = {};
          const nextGuestCounts: Record<number, number> = {};
          let guestTotal = 0;

          for (const cabinId of cabinIds) {
            const selection = selections[cabinId];
            if (!selection) {
              continue;
            }
            if (
              nightCount(selection.arrival, selection.departure) <
              this.minNightsRequiredForCabin(cabinId, selection.arrival)
            ) {
              continue;
            }
            if (!this.isRangeAvailable(cabinId, selection.arrival, selection.departure)) {
              continue;
            }
            const quote = quotes[cabinId];
            if (!quote) {
              continue;
            }
            // `available` describes the whole requested window. It only speaks for this cabin
            // when the window is exactly its stay; otherwise the per-night check above decides.
            const coversWholeWindow =
              selection.arrival.getTime() === windowArrival.getTime() &&
              selection.departure.getTime() === windowDeparture.getTime();
            if (coversWholeWindow && !quote.available) {
              continue;
            }

            nextSelections[cabinId] = selection;
            const guests = Math.max(1, this.cabinGuestCounts()[cabinId] ?? this.guestCount());
            nextGuestCounts[cabinId] = guests;
            guestTotal += guests;
          }

          this.replaceCabinSelections(nextSelections);
          this.cabinGuestCounts.set(nextGuestCounts);
          if (guestTotal > 0) {
            this.guestCount.set(guestTotal);
          } else if (Object.keys(nextSelections).length === 0) {
            this.guestCount.set(2);
          }

          const trimmed =
            Object.keys(nextSelections).length < cabinIds.length ||
            (guestTotal > 0 && guestTotal !== initialGuestTotal && cabinIds.length > 0);
          if (trimmed) {
            this.savedCartAdjusted.set(true);
          }
          onComplete?.();
        },
        error: () => {
          if (isStale()) {
            onComplete?.();
            return;
          }
          this.replaceCabinSelections({});
          this.cabinGuestCounts.set({});
          this.guestCount.set(2);
          onComplete?.();
        },
      });
  }

  private hydrateCart(): void {
    if (typeof sessionStorage === 'undefined') {
      return;
    }

    const raw = sessionStorage.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return;
    }

    try {
      const parsed = JSON.parse(raw) as PersistedCart;
      if (typeof parsed.guestCount === 'number') {
        this.guestCount.set(parsed.guestCount);
      }

      if (parsed.cabinGuestCounts && typeof parsed.cabinGuestCounts === 'object') {
        const counts: Record<number, number> = {};
        for (const [id, count] of Object.entries(parsed.cabinGuestCounts)) {
          const cabinId = Number(id);
          if (Number.isFinite(cabinId) && typeof count === 'number') {
            counts[cabinId] = count;
          }
        }
        this.cabinGuestCounts.set(counts);
      }

      if (parsed.availabilityMap && typeof parsed.availabilityMap === 'object') {
        this.availabilityMap.set(parsed.availabilityMap);
      }

      if (parsed.cabinSelections && typeof parsed.cabinSelections === 'object') {
        const next: Record<number, CabinSelection> = {};
        for (const selection of Object.values(parsed.cabinSelections)) {
          if (!selection?.arrival || !selection?.departure) {
            continue;
          }

          next[selection.cabinId] = {
            cabinId: selection.cabinId,
            arrival: parseDateKey(selection.arrival),
            departure: parseDateKey(selection.departure),
          };
        }
        const filtered: Record<number, CabinSelection> = {};
        for (const selection of Object.values(next)) {
          if (
            nightCount(selection.arrival, selection.departure) >=
            this.minNightsRequiredForCabin(selection.cabinId, selection.arrival)
          ) {
            filtered[selection.cabinId] = selection;
          }
        }
        this.replaceCabinSelections(filtered);
      }
    } catch {
      sessionStorage.removeItem(CART_STORAGE_KEY);
    }
  }

  private persistCart(): void {
    if (typeof sessionStorage === 'undefined') {
      return;
    }

    const payload: PersistedCart = {
      guestCount: this.guestCount(),
      cabinGuestCounts: Object.fromEntries(
        Object.entries(this.cabinGuestCounts()).map(([id, count]) => [String(id), count]),
      ),
      availabilityMap: this.availabilityMap(),
      cabinSelections: Object.fromEntries(
        Object.entries(this.cabinSelections()).map(([id, selection]) => [
          id,
          {
            cabinId: selection.cabinId,
            arrival: toDateKey(selection.arrival),
            departure: toDateKey(selection.departure),
          },
        ]),
      ),
    };

    sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(payload));
  }
}
