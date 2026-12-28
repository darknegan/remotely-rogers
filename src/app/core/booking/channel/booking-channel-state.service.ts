import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { take } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../services/booking-api.service';
import { CabinAvailability } from '../../models/booking.models';

/** Manual capacity group max from Bookingmood when channel capacity is not loaded yet. */
const BOOKINGMOOD_CAPACITY_GROUP_MAX_FALLBACK = CABIN_CONFIG.maxGuestsPerCabin;
import { environment } from '../../../../environments/environment';
import { BOOKINGMOOD_PRODUCT_IDS, bookingmoodProductId } from '../bookingmood-products';
import {
  addDays,
  formatDateRangeLabel,
  formatShortDate,
  nightCount,
  startOfDay,
  toDateKey,
} from '../../utils/date-utils';
import { minStayAtArrival } from '../min-stay-at-arrival';
import { buildCartKey } from './booking-channel-cart-key';
import { saveBookingStatusToken } from '../booking-status-token.store';
import {
  assertAllowedPaymentUrl,
} from './booking-payment-url';
import {
  PendingChannelBooking,
  clearPendingBooking,
  clearUnconfirmedAttempt,
  isPendingBookingExpired,
  loadPendingBooking,
  loadUnconfirmedAttempt,
  normalizeExpiryMs,
  savePendingBooking,
  saveUnconfirmedAttempt,
} from './booking-channel-pending-booking.store';
import {
  BookingmoodChannelClient,
  BookingmoodChannelError,
  isOutcomeUnknownError,
} from './bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import {
  RESERVED_STAY_RANGE_NOTICE,
  buildDayKinds,
  mergeScopedCalendarDayKinds,
  mergeWorkerBlockedDays,
  overlayWorkerDayStatuses,
  paintStayRangeSelection,
  productLabel,
  stayRangeIsBookable,
  stayRangeIsWorkerAvailable,
} from './booking-channel-calendar';
import {
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_CHECKOUT_UNCONFIRMED_MESSAGE,
  GUEST_PRICE_CHANGED_MESSAGE,
  GUEST_PRICING_UNAVAILABLE_MESSAGE,
  guestBookingAlreadyPaidMessage,
  guestBookingCheckFailedMessage,
  guestBookingNoLongerPendingMessage,
  guestBookingReleaseFailedMessage,
  guestPaymentLinkFailedMessage,
} from './booking-channel-guest-messages';
import { isCartValidatePricingOk } from './bookingmood-cart-validate';
import { isChannelCheckoutEnabled } from './bookingmood-channel-checkout-gate';
import {
  buildFormValuesForCart,
  BookingmoodServiceFormValue,
  findCheckboxService,
  isCheckboxService,
} from './booking-channel-form-values';
import {
  buildCheckoutPriceBreakdown,
  CheckoutPriceBreakdown,
} from './booking-channel-price-breakdown';
import {
  BookingmoodCartFormValue,
  BookingmoodCartItemRequest,
  BookingmoodCartValidateItem,
  BookingmoodChannelPayload,
  BookingmoodChannelProduct,
  BookingmoodFormService,
  BookingmoodProductAvailability,
  CalendarDayKind,
} from './bookingmood-channel.types';

export type CustomBookingStep = 'dates' | 'guest' | 'payment' | 'status';

/** One cabin's own stay (check-out is exclusive, like the shared range). */
export interface ProductStay {
  checkIn: Date;
  checkOut: Date;
}

export interface SelectedCabinOccupancy {
  productId: string;
  cabinId: number;
  occupancy: Record<string, number>;
}

export interface WorkerPriceLine {
  productId: string;
  subtotalDollars: number;
  available: boolean;
  hasPricedQuote: boolean;
}

export type { CheckoutFeeLine, CheckoutPriceBreakdown } from './booking-channel-price-breakdown';

export interface SummaryPriceLine {
  productId: string;
  subtotalDollars: number;
  hasPrice: boolean;
  available: boolean;
}

/** Worker rows from a throttled / failed upstream (`error`, `unconfigured`) carry no real days or prices. */
function isUsableWorkerRow(row: CabinAvailability): boolean {
  return row.availabilityState === undefined || row.availabilityState === 'ok';
}

/**
 * Booking states after which a booking can no longer be paid; the stored secret must go.
 * UNVERIFIED: Bookingmood does not document the status strings of `GET /bookings/:id` on the public
 * channel API. These are best guesses (the Worker fixtures and the OpenAPI payments enum use similar
 * words). Anything not listed here or in {@link PENDING_BOOKING_STATUSES} is treated as unclear.
 */
const TERMINAL_BOOKING_STATUSES = new Set([
  'paid',
  'confirmed',
  'completed',
  'complete',
  'cancelled',
  'canceled',
  'expired',
  'failed',
  'refunded',
]);

/** Subset of the terminal statuses that mean money was taken: never cancel these. */
const PAID_BOOKING_STATUSES = new Set(['paid', 'confirmed', 'completed', 'complete', 'refunded']);

/**
 * Statuses of a booking that is still waiting for payment (UNVERIFIED guesses, see above). Only these
 * allow a cancel; any other value, or none, fails closed.
 */
const PENDING_BOOKING_STATUSES = new Set([
  'pending',
  'unpaid',
  'due',
  'tentative',
  'requested',
  'awaiting_payment',
  'pending_payment',
]);

type BookingPaymentState = 'paid' | 'pending' | 'gone' | 'unclear';

/** Classifies a `GET /bookings/:id` record. Any payment marked paid wins over the booking status. */
function classifyBookingRecord(record: unknown): BookingPaymentState {
  if (!record || typeof record !== 'object') {
    return 'unclear';
  }
  const raw = record as { status?: unknown; payments?: unknown };
  if (Array.isArray(raw.payments)) {
    for (const payment of raw.payments) {
      const paymentStatus = (payment as { status?: unknown } | null)?.status;
      if (typeof paymentStatus === 'string' && paymentStatus.toLowerCase() === 'paid') {
        return 'paid';
      }
    }
  }
  const status = typeof raw.status === 'string' ? raw.status.toLowerCase() : null;
  if (status === null) {
    return 'unclear';
  }
  if (PAID_BOOKING_STATUSES.has(status)) {
    return 'paid';
  }
  if (TERMINAL_BOOKING_STATUSES.has(status)) {
    return 'gone';
  }
  return PENDING_BOOKING_STATUSES.has(status) ? 'pending' : 'unclear';
}

/** Short, secret-free description for the console only. Never shown to guests. */
function describeFailure(err: unknown, secret: string | null): string {
  let text: string;
  if (err instanceof BookingmoodChannelError) {
    text = `HTTP ${err.status} ${err.code}`;
  } else if (err instanceof Error) {
    text = `${err.name}: ${err.message}`.slice(0, 120);
  } else {
    text = 'unknown error';
  }
  return secret ? text.split(secret).join('[redacted]') : text;
}

/**
 * The booking is gone or not payable: any HTTP 404 or 409, or the documented codes
 * (`booking_not_pending`, `booking_not_found`). The status alone is enough because the codes are
 * not guaranteed to be exactly as documented (the channel API is pre-release).
 */
function isBookingGoneError(err: unknown): boolean {
  return (
    err instanceof BookingmoodChannelError &&
    (err.status === 404 ||
      err.status === 409 ||
      err.code === 'booking_not_pending' ||
      err.code === 'booking_not_found')
  );
}

@Injectable()
export class BookingChannelStateService {
  private readonly client = new BookingmoodChannelClient();
  private readonly api = inject(BookingApiService);

  readonly channelId = signal(environment.bookingmoodChannelId || DEV_BOOKINGMOOD_CHANNEL_ID);
  readonly channelPayload = signal<BookingmoodChannelPayload | null>(null);
  readonly availabilityByProduct = signal<Record<string, BookingmoodProductAvailability>>({});
  readonly loading = signal(false);
  /** True after the first Worker calendar window fetch finishes (success or failure). */
  readonly calendarDataReady = signal(false);
  readonly error = signal<string | null>(null);
  readonly validating = signal(false);
  readonly checkingOut = signal(false);
  readonly validateError = signal<string | null>(null);
  readonly checkoutError = signal<string | null>(null);
  readonly validatedItems = signal<BookingmoodCartValidateItem[] | null>(null);
  readonly cartValidateValid = signal<boolean | null>(null);
  readonly quoteLoading = signal(false);
  readonly quoteError = signal<string | null>(null);
  readonly workerQuotesByProduct = signal<Record<string, CabinAvailability>>({});
  readonly workerQuotesByCabinId = signal<Record<number, CabinAvailability>>({});
  readonly rangeConflictError = signal<string | null>(null);
  /** Bookingmood answered `channel_not_bookable` (channel interaction is not "book"). */
  readonly channelNotBookable = signal(false);

  readonly checkIn = signal<Date | null>(null);
  readonly checkOut = signal<Date | null>(null);
  /**
   * Cabins whose stay differs from the shared `checkIn` / `checkOut`, keyed by product id. Filled
   * only by `setDates(..., stays)` (the group cart can hold a different stay per cabin) and
   * emptied whenever shared dates are set without it or cleared. `stayFor` reads it.
   */
  readonly productStays = signal<Record<string, ProductStay>>({});
  readonly calendarMonth = signal(startOfDay(new Date()));
  /**
   * Months of Worker availability fetched from `calendarMonth` by `refreshWorkerCalendarWindow`.
   * The group calendar shows one month; the cabin page's two-month picker sets 2.
   */
  readonly calendarWindowMonths = signal(1);

  readonly selectedProductIds = signal<string[]>([]);
  readonly occupancyByProduct = signal<Record<string, Record<string, number>>>({});
  readonly formValues = signal<Record<string, BookingmoodServiceFormValue>>({});
  /**
   * Booking-form service id of the optional pet fee (a Bookingmood `checkbox` service). Comes from
   * the environment; empty keeps the pet option hidden and sends no pet value.
   */
  readonly petServiceId = signal<string>(environment.bookingmoodPetServiceId ?? '');
  /** "Bringing a pet?" per cabin, keyed by product id. Only read for cabins that offer the pet service. */
  readonly petByProduct = signal<Record<string, boolean>>({});

  readonly step = signal<CustomBookingStep>('dates');
  readonly bookingId = signal<string | null>(null);
  readonly bookingSecret = signal<string | null>(null);
  readonly bookingReference = signal<string | null>(null);
  /** Fingerprint of the cart (stay + contact details) that created `bookingId`. */
  private createdBookingKey: string | null = null;
  private bookingExpiresAt: number | null = null;
  private bookingCreatedAt = 0;
  readonly bookingRecord = signal<unknown | null>(null);

  constructor() {
    this.restorePendingBooking();
    if (typeof window !== 'undefined') {
      const onPageShow = (event: Event): void => {
        this.handlePageShow(event as PageTransitionEvent);
      };
      window.addEventListener('pageshow', onPageShow);
      inject(DestroyRef).onDestroy(() => window.removeEventListener('pageshow', onPageShow));
    }
  }

  protected now(): number {
    return Date.now();
  }

  readonly bookingUiEnabled = computed(
    () => environment.bookingmoodChannelBookingEnabled === true && this.channelBookable(),
  );

  readonly reservationsOff = computed(() => !isChannelCheckoutEnabled());

  /** The channel refuses online bookings: payload says `bookable: false`, or the API said `channel_not_bookable`. */
  readonly channelBookingClosed = computed(
    () => this.channelNotBookable() || this.channelPayload()?.channel.bookable === false,
  );

  readonly capacityGroups = computed(
    () => this.channelPayload()?.organization.capacity_groups ?? [],
  );

  readonly products = computed(() => this.channelPayload()?.products ?? []);

  readonly primaryCapacityGroupId = computed(() => this.capacityGroups()[0]?.id ?? null);

  readonly nights = computed(() => {
    const start = this.checkIn();
    const end = this.checkOut();
    if (!start || !end) {
      return 0;
    }
    return nightCount(start, end);
  });

  readonly totalSelectedGuests = computed(() =>
    this.selectedProductIds().reduce(
      (sum, productId) => sum + this.totalGuestsForProduct(productId),
      0,
    ),
  );

  readonly sharedRangeLabel = computed(() => {
    const start = this.checkIn();
    const end = this.checkOut();
    if (!start) {
      return '';
    }
    if (!end) {
      return `${formatShortDate(start)} · Select check-out`;
    }
    if (Object.keys(this.productStays()).length > 0) {
      // Cabins are on different stays, so the shared range alone would misstate some of them.
      const labels = new Set<string>();
      for (const productId of this.selectedProductIds()) {
        const stay = this.stayFor(productId);
        if (stay) {
          labels.add(formatDateRangeLabel(stay.checkIn, stay.checkOut));
        }
      }
      if (labels.size > 0) {
        return [...labels].join(' · ');
      }
    }
    return formatDateRangeLabel(start, end);
  });

  readonly effectiveMinNights = computed(() => {
    const start = this.checkIn();
    const fallback = 1;
    if (!start) {
      return fallback;
    }
    let max = fallback;
    for (const quote of Object.values(this.workerQuotesByCabinId())) {
      max = Math.max(max, minStayAtArrival(quote, start));
    }
    return max;
  });

  readonly minStayError = computed(() => {
    const start = this.checkIn();
    const end = this.checkOut();
    if (!start || !end) {
      return null;
    }
    if (Object.keys(this.productStays()).length > 0) {
      return this.perCabinMinStayError();
    }
    const min = this.effectiveMinNights();
    if (nightCount(start, end) < min) {
      return `Minimum stay is ${min} nights.`;
    }
    return null;
  });

  /** Nights line in summaries; flags min-stay violations alongside selected night count. */
  readonly pricingReady = computed(() => {
    const start = this.checkIn();
    const end = this.checkOut();
    if (!start || !end) {
      return false;
    }
    return !this.minStayError() && !this.rangeConflictError();
  });

  readonly summaryNightsLabel = computed(() => {
    const checkIn = this.checkIn();
    const checkOut = this.checkOut();
    if (checkIn && !checkOut) {
      return 'Select check-out';
    }
    if (Object.keys(this.productStays()).length > 0) {
      const counts = this.selectedProductIds().flatMap((productId) => {
        const stay = this.stayFor(productId);
        return stay ? [nightCount(stay.checkIn, stay.checkOut)] : [];
      });
      if (counts.length > 0) {
        const low = Math.min(...counts);
        const high = Math.max(...counts);
        if (low !== high) {
          return `${low}–${high} nights`;
        }
        return low === 1 ? '1 night' : `${low} nights`;
      }
    }
    const nights = this.nights();
    if (nights <= 0) {
      return '0 nights';
    }
    const nightsWord = nights === 1 ? '1 night' : `${nights} nights`;
    if (this.minStayError()) {
      return `${nightsWord} (minimum ${this.effectiveMinNights()} nights)`;
    }
    return nightsWord;
  });

  readonly cartLineItems = computed(() => this.validatedItems() ?? []);

  readonly cartTotalCents = computed(() =>
    this.cartLineItems().reduce((sum, row) => sum + (row.price?.total ?? 0), 0),
  );

  readonly cartIsFullyValid = computed(() =>
    isCartValidatePricingOk({
      items: this.validatedItems() ?? [],
      cartValid: this.cartValidateValid(),
    }),
  );

  readonly hasValidatedPricing = computed(() => {
    if (!this.cartIsFullyValid() || this.validateError()) {
      return false;
    }
    return this.cartLineItems().some((row) => (row.price?.total ?? 0) > 0);
  });

  readonly pricingUnavailableMessage = computed(() => {
    if (!this.checkIn() || !this.checkOut() || this.selectedProductIds().length === 0) {
      return null;
    }
    const validateMessage = this.validateError();
    if (
      this.quoteError() ||
      (validateMessage &&
        validateMessage !== this.minStayError() &&
        validateMessage !== this.rangeConflictError())
    ) {
      return GUEST_PRICING_UNAVAILABLE_MESSAGE;
    }
    return null;
  });

  readonly summaryPriceLines = computed((): SummaryPriceLine[] => {
    if (this.hasValidatedPricing()) {
      return this.selectedProductIds().map((productId, index) => {
        const row = this.cartLineItems()[index];
        const totalCents = row?.price?.total ?? 0;
        return {
          productId,
          subtotalDollars: totalCents / 100,
          hasPrice: totalCents > 0,
          available: row?.valid ?? false,
        };
      });
    }
    return this.workerPriceLines().map((line) => ({
      productId: line.productId,
      subtotalDollars: line.subtotalDollars,
      hasPrice: line.hasPricedQuote,
      available: line.available,
    }));
  });

  /** Only the live cart validate result: never Worker estimates, never cached figures. */
  readonly checkoutPriceBreakdown = computed((): CheckoutPriceBreakdown | null => {
    if (!this.hasValidatedPricing()) {
      return null;
    }
    return buildCheckoutPriceBreakdown(
      this.selectedProductIds(),
      this.cartLineItems(),
      this.feeServiceIds(),
    );
  });

  /** Booking-form services known to be fees: `fee` / `checkbox` services on any product, and the pet id. */
  private readonly feeServiceIds = computed((): ReadonlySet<string> => {
    const ids = new Set<string>();
    for (const product of this.products()) {
      for (const service of product.services ?? []) {
        if (service.type === 'fee' || isCheckboxService(service)) {
          ids.add(service.id);
        }
      }
    }
    const petId = this.petServiceId();
    if (petId) {
      ids.add(petId);
    }
    return ids;
  });

  readonly summaryTotalDollars = computed(() => {
    if (this.hasValidatedPricing()) {
      return this.cartTotalCents() / 100;
    }
    return this.workerTotalDollars();
  });

  readonly canContinueToPayment = computed(
    () =>
      !this.reservationsOff() &&
      !this.channelBookingClosed() &&
      !this.validating() &&
      !this.checkingOut() &&
      this.cartIsFullyValid() &&
      !this.validateError() &&
      // Never start payment while the stay is flagged (min stay / reserved nights) or unpriced.
      this.pricingReady() &&
      this.hasValidatedPricing() &&
      (this.validatedItems()?.length ?? 0) > 0,
  );

  readonly workerPriceLines = computed((): WorkerPriceLine[] =>
    this.selectedProductIds().map((productId) => {
      const quote = this.workerQuotesByProduct()[productId];
      const hasPricedQuote = Boolean(quote?.available && (quote.totalPrice ?? 0) > 0);
      return {
        productId,
        subtotalDollars: hasPricedQuote ? quote!.totalPrice : 0,
        available: quote?.available ?? false,
        hasPricedQuote,
      };
    }),
  );

  readonly workerTotalDollars = computed(() =>
    this.workerPriceLines().reduce(
      (sum, row) => sum + (row.hasPricedQuote ? row.subtotalDollars : 0),
      0,
    ),
  );

  readonly formServices = computed(() => {
    const product = this.products()[0];
    return product?.services ?? [];
  });

  /** Selected cabins whose product offers the configured pet service, in cart order. */
  readonly petOptionProductIds = computed(() =>
    this.selectedProductIds().filter((productId) => this.petServiceForProduct(productId) !== null),
  );

  /** The configured pet checkbox service on this product, or null (not configured or not linked). */
  petServiceForProduct(productId: string): BookingmoodFormService | null {
    const product = this.products().find((p) => p.id === productId);
    return findCheckboxService(product?.services, this.petServiceId());
  }

  petSelected(productId: string): boolean {
    return this.petByProduct()[productId] === true && this.petServiceForProduct(productId) !== null;
  }

  /** Ticks or clears "Bringing a pet?" for one cabin and re-prices the cart (pet fee and its tax). */
  setPetForProduct(productId: string, bringingPet: boolean): void {
    if (this.checkingOut() || this.petServiceForProduct(productId) === null) {
      return;
    }
    if (this.petSelected(productId) === bringingPet) {
      return;
    }
    this.petByProduct.update((current) => ({ ...current, [productId]: bringingPet }));
    this.validatedItems.set(null);
    this.cartValidateValid.set(null);
    if (this.checkIn() && this.checkOut()) {
      this.validateCart();
    }
  }

  /** Channel + Worker availability without guest selection highlighting. */
  readonly calendarBlockDayMap = computed(
    (): Record<string, CalendarDayKind> => this.buildScopedCalendarDayMap(null),
  );

  readonly calendarDayMap = computed((): Record<string, CalendarDayKind> => {
    const start = this.checkIn();
    const end = this.checkOut();
    if (!start) {
      return this.calendarBlockDayMap();
    }
    const range = end
      ? { checkIn: start, checkOut: end }
      : { checkIn: start, checkOut: startOfDay(start) };
    return this.buildScopedCalendarDayMap(range);
  });

  readonly showInitialPageSkeleton = computed(() => this.loading() || !this.calendarDataReady());

  private buildScopedCalendarDayMap(
    range: { checkIn: Date; checkOut: Date } | null,
  ): Record<string, CalendarDayKind> {
    const scopeIds = this.calendarScopeProductIds();
    if (scopeIds.length === 0) {
      return {};
    }
    const month = this.calendarMonth();
    const visibleEnd = new Date(month.getFullYear(), month.getMonth() + 1, 1);

    const perProduct = scopeIds.map((productId) => {
      const row = this.availabilityByProduct()[productId];
      return buildDayKinds(row?.events, row?.price_calendar_entries, null, month, visibleEnd);
    });
    let kinds = scopeIds.length === 1 ? perProduct[0]! : mergeScopedCalendarDayKinds(perProduct);
    if (range) {
      kinds = paintStayRangeSelection(kinds, range, month, visibleEnd);
    }

    const workerMaps = scopeIds.map((productId) => {
      const cabinId = this.cabinIdForProductId(productId);
      return cabinId != null ? this.workerQuotesByCabinId()[cabinId]?.days : undefined;
    });
    const workerDays = scopeIds.length === 1 ? workerMaps[0] : mergeWorkerBlockedDays(workerMaps);
    if (workerDays) {
      kinds = overlayWorkerDayStatuses(kinds, workerDays);
    }
    return kinds;
  }

  private channelBookable(): boolean {
    return this.channelPayload()?.channel.bookable === true;
  }

  singleProductId(): string | null {
    return this.selectedProductIds()[0] ?? null;
  }

  setSingleProductForCabin(cabinId: number): void {
    const productId = bookingmoodProductId(cabinId);
    if (!productId) {
      return;
    }
    this.setSelectedProducts([productId]);
    this.seedOccupancy(productId);
    this.revalidateSelectedStayRange();
  }

  /**
   * Replaces the cart's cabins. A cabin that leaves the cart forgets its "Bringing a pet?" tick, so
   * adding it back later starts unticked (the guest never pays a pet fee they did not choose in
   * this cart).
   */
  setSelectedProducts(productIds: string[]): void {
    this.selectedProductIds.set(productIds);
    const keep = new Set(productIds);
    const current = this.petByProduct();
    if (Object.keys(current).some((id) => !keep.has(id))) {
      this.petByProduct.set(
        Object.fromEntries(Object.entries(current).filter(([id]) => keep.has(id))),
      );
    }
  }

  seedOccupancy(productId: string): void {
    const groupId = this.capacityGroupIdForProduct(productId);
    if (!groupId) {
      return;
    }
    const product = this.products().find((p) => p.id === productId);
    const max = this.maxGuestsForProduct(productId);
    const min = product?.capacity?.[groupId]?.min ?? 1;
    this.occupancyByProduct.update((current) => ({
      ...current,
      [productId]: {
        ...(current[productId] ?? {}),
        [groupId]: Math.min(Math.max(min, 1), max),
      },
    }));
  }

  /** `onReady` runs once the channel payload and Worker calendar window have settled (not on failure). */
  loadChannel(onReady?: () => void): void {
    if (!environment.useCustomBookingComponents) {
      return;
    }

    this.loading.set(true);
    this.calendarDataReady.set(false);
    this.error.set(null);
    this.channelNotBookable.set(false);
    // A stale checkout error would keep the page in checkout-failed over loading / price-failed.
    this.clearCheckoutError();

    void this.client
      .getChannel(this.channelId())
      .then((payload) => {
        this.channelPayload.set(payload);
        const availability = payload.availability ?? [];
        const map: Record<string, BookingmoodProductAvailability> = {};
        for (const row of availability) {
          map[row.product_id] = row;
        }
        this.availabilityByProduct.set(map);
        this.refreshWorkerCalendarWindow(() => {
          for (const productId of this.selectedProductIds()) {
            this.seedOccupancy(productId);
          }
          this.calendarDataReady.set(true);
          this.loading.set(false);
          onReady?.();
        });
      })
      .catch((err: unknown) => {
        this.calendarDataReady.set(true);
        this.loading.set(false);
        this.noteChannelNotBookable(err);
        this.error.set(this.readableError(err));
      });
  }

  refreshAvailability(productIds: string[]): void {
    if (!environment.useCustomBookingComponents || productIds.length === 0) {
      return;
    }

    void this.client
      .getAvailability(this.channelId(), productIds)
      .then((rows) => {
        this.availabilityByProduct.update((current) => {
          const next = { ...current };
          for (const row of rows) {
            next[row.product_id] = row;
          }
          return next;
        });
      })
      .catch(() => {
        this.error.set('Could not refresh availability. Try again.');
      });
  }

  /** Clears a completed or refused range and anchors a new check-in (mock 01). */
  beginDateSelection(checkIn: Date): void {
    this.clearDateSelection();
    this.checkIn.set(startOfDay(checkIn));
    this.workerQuotesByProduct.set({});
    this.quoteLoading.set(false);
    this.quoteError.set(null);
  }

  clearDateSelection(): void {
    this.petByProduct.set({});
    this.checkIn.set(null);
    this.checkOut.set(null);
    this.productStays.set({});
    this.validatedItems.set(null);
    this.cartValidateValid.set(null);
    this.validateError.set(null);
    this.rangeConflictError.set(null);
    this.workerQuotesByProduct.set({});
    this.quoteLoading.set(false);
    this.quoteError.set(null);
  }

  /**
   * Sets the shared range. `stays` gives cabins whose stay differs their own (keyed by product
   * id); leave it out for the usual one-range-for-everyone booking.
   */
  setDates(checkIn: Date, checkOut: Date, stays: Record<string, ProductStay> = {}): void {
    this.productStays.set(
      Object.fromEntries(
        Object.entries(stays).map(([productId, stay]) => [
          productId,
          { checkIn: startOfDay(stay.checkIn), checkOut: startOfDay(stay.checkOut) },
        ]),
      ),
    );
    this.checkIn.set(startOfDay(checkIn));
    this.checkOut.set(startOfDay(checkOut));
    this.validatedItems.set(null);
    this.cartValidateValid.set(null);
    this.validateError.set(null);
    this.rangeConflictError.set(null);
    if (this.minStayError()) {
      this.validateError.set(this.minStayError());
    }
    if (!this.selectedStaysAllowed(checkIn, checkOut)) {
      this.rangeConflictError.set(RESERVED_STAY_RANGE_NOTICE);
    }
    this.refreshWorkerQuotes();
    if (this.selectedProductIds().length > 0) {
      this.validateCart();
    }
  }

  /** Complete a stay range; returns false when reserved/closed nights block the range (mock 03). */
  completeStayRange(checkOut: Date): boolean {
    const checkIn = this.checkIn();
    if (!checkIn) {
      return false;
    }
    const normalizedOut = startOfDay(checkOut);
    if (!this.stayRangeAllowed(checkIn, normalizedOut)) {
      this.checkOut.set(null);
      this.workerQuotesByProduct.set({});
      this.quoteError.set(null);
      this.rangeConflictError.set(RESERVED_STAY_RANGE_NOTICE);
      this.refreshWorkerQuotes();
      return false;
    }
    this.setDates(checkIn, normalizedOut);
    return true;
  }

  /** The stay a cabin is booked for: its own when it has one, otherwise the shared range. */
  stayFor(productId: string): ProductStay | null {
    const own = this.productStays()[productId];
    if (own) {
      return own;
    }
    const checkIn = this.checkIn();
    const checkOut = this.checkOut();
    return checkIn && checkOut ? { checkIn, checkOut } : null;
  }

  private perCabinMinStayError(): string | null {
    let required = 0;
    for (const productId of this.selectedProductIds()) {
      const stay = this.stayFor(productId);
      if (!stay) {
        continue;
      }
      const min = this.minNightsForProduct(productId, stay.checkIn);
      if (nightCount(stay.checkIn, stay.checkOut) < min) {
        required = Math.max(required, min);
      }
    }
    return required > 0 ? `Minimum stay is ${required} nights.` : null;
  }

  private minNightsForProduct(productId: string, checkIn: Date): number {
    const cabinId = this.cabinIdForProductId(productId);
    return minStayAtArrival(cabinId != null ? this.workerQuotesByCabinId()[cabinId] : undefined, checkIn);
  }

  refreshWorkerQuotes(): void {
    const checkIn = this.checkIn();
    const checkOut = this.checkOut();
    const productIds = this.selectedProductIds();
    if (!checkIn || !checkOut || !this.pricingReady()) {
      this.workerQuotesByProduct.set({});
      this.quoteLoading.set(false);
      this.quoteError.set(null);
      return;
    }

    // Cabins on their own stays are priced by the live cart validate. A quote for the shared range
    // would only narrow each cabin's `days` to that window (false "reserved nights" on the next
    // toggle) and buy no estimate, so it is not asked for. This looks at the stays themselves, not
    // at the selection: `syncChannelFromGroupBooking` sets the dates before the cabins, so the
    // selection is still empty on the first sync.
    if (Object.keys(this.productStays()).length > 0) {
      this.workerQuotesByProduct.set({});
      this.quoteLoading.set(false);
      this.quoteError.set(null);
      return;
    }

    const pricingRequest = productIds.length > 0;
    if (pricingRequest) {
      this.quoteLoading.set(true);
      this.quoteError.set(null);
    }

    const adults = Math.max(1, productIds.length > 0 ? this.totalSelectedGuests() : 2);
    this.api
      .fetchAvailability({
        arrival: toDateKey(checkIn),
        departure: toDateKey(checkOut),
        adults,
      })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          // The Worker answers HTTP 200 with every cabin `availabilityState: 'error'` (all days `unknown`)
          // when Bookingmood throttles it (429). Never let that overwrite good data or flag the stay as blocked.
          const usable = response.cabins.filter((row) => isUsableWorkerRow(row));
          this.storeWorkerCabins(usable);
          const byProduct: Record<string, CabinAvailability> = {};
          for (const productId of productIds) {
            const cabinId = this.cabinIdForProductId(productId);
            if (cabinId == null) {
              continue;
            }
            const row = usable.find((candidate) => candidate.cabinId === cabinId);
            if (row) {
              byProduct[productId] = row;
            }
          }
          this.workerQuotesByProduct.set(byProduct);
          if (pricingRequest) {
            this.quoteLoading.set(false);
            if (usable.length === 0 && response.cabins.length > 0 && !this.hasValidatedPricing()) {
              this.quoteError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
            }
          }
        },
        error: () => {
          if (pricingRequest) {
            this.quoteLoading.set(false);
            this.quoteError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
          }
        },
      });
  }

  /** Bumped per `refreshWorkerCalendarWindow` call so an older, slower response can't win. */
  private workerWindowRequest = 0;

  refreshWorkerCalendarWindow(onSettled?: () => void): void {
    const request = ++this.workerWindowRequest;
    const month = this.calendarMonth();
    const windowStart = startOfDay(month);
    const windowEnd = new Date(
      month.getFullYear(),
      month.getMonth() + Math.max(1, this.calendarWindowMonths()),
      1,
    );
    const adults = Math.max(1, this.totalSelectedGuests() || 2);

    this.api
      .fetchAvailability({
        arrival: toDateKey(windowStart),
        departure: toDateKey(windowEnd),
        adults,
      })
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          // Out-of-order guard: only the latest window may write prices / min-stay.
          if (request === this.workerWindowRequest) {
            this.storeWorkerCabins(response.cabins.filter((row) => isUsableWorkerRow(row)));
          }
          onSettled?.();
        },
        error: () => {
          /* calendar still works from channel events */
          onSettled?.();
        },
      });
  }

  private storeWorkerCabins(cabins: CabinAvailability[]): void {
    this.workerQuotesByCabinId.update((current) => {
      const next = { ...current };
      for (const row of cabins) {
        next[row.cabinId] = row;
      }
      return next;
    });
  }

  shiftMonth(delta: number): void {
    const month = this.calendarMonth();
    this.calendarMonth.set(new Date(month.getFullYear(), month.getMonth() + delta, 1));
    const ids = this.selectedProductIds().length
      ? this.selectedProductIds()
      : this.products().map((p) => p.id);
    this.refreshAvailability(ids);
    this.refreshWorkerCalendarWindow();
  }

  toggleProductSelection(productId: string): void {
    const selected = new Set(this.selectedProductIds());
    if (selected.has(productId)) {
      selected.delete(productId);
      this.rebaseSharedStay(productId, [...selected]);
    } else {
      selected.add(productId);
      this.seedOccupancy(productId);
    }
    this.setSelectedProducts([...selected]);
    this.validatedItems.set(null);
    this.cartValidateValid.set(null);
    this.revalidateSelectedStayRange();
    this.refreshWorkerQuotes();
    if (this.checkIn() && this.checkOut()) {
      this.validateCart();
    }
  }

  /**
   * When cabins are on different stays, the shared `checkIn` / `checkOut` is only the stay of the
   * cabins without their own. Dropping a cabin must not leave the shared range (and the labels
   * that read it) on that cabin's dates, so it moves to the first remaining cabin's stay, and
   * overrides that now match it are dropped. No remaining cabin changes its stay.
   */
  private rebaseSharedStay(removedProductId: string, remainingIds: string[]): void {
    const stays = this.productStays();
    if (Object.keys(stays).length === 0) {
      return;
    }
    const next: Record<string, ProductStay> = {};
    const first = remainingIds.length > 0 ? this.stayFor(remainingIds[0]!) : null;
    const shared = first ?? this.stayFor(removedProductId);
    for (const productId of remainingIds) {
      const stay = this.stayFor(productId);
      if (
        stay &&
        shared &&
        (stay.checkIn.getTime() !== shared.checkIn.getTime() ||
          stay.checkOut.getTime() !== shared.checkOut.getTime())
      ) {
        next[productId] = stay;
      }
    }
    if (first) {
      this.checkIn.set(first.checkIn);
      this.checkOut.set(first.checkOut);
    }
    this.productStays.set(next);
  }

  changeOccupancy(productId: string, groupId: string, delta: number): void {
    const product = this.products().find((p) => p.id === productId);
    const limits = product?.capacity?.[groupId];
    const max = limits?.max ?? this.maxGuestsForProduct(productId);
    const min = limits?.min ?? 1;
    this.occupancyByProduct.update((current) => {
      const row = { ...(current[productId] ?? {}) };
      const next = Math.min(max, Math.max(min, (row[groupId] ?? min) + delta));
      row[groupId] = next;
      return { ...current, [productId]: row };
    });
    this.validatedItems.set(null);
    this.cartValidateValid.set(null);
    this.refreshWorkerQuotes();
    if (this.checkIn() && this.checkOut()) {
      this.validateCart();
    }
  }

  totalGuestsForProduct(productId: string): number {
    const row = this.occupancyByProduct()[productId] ?? {};
    return Object.values(row).reduce((sum, value) => sum + value, 0);
  }

  productForCabinId(cabinId: number): BookingmoodChannelProduct | undefined {
    const id = bookingmoodProductId(cabinId);
    return this.products().find((p) => p.id === id);
  }

  isProductSelectable(productId: string): boolean {
    return this.productStayAllowed(productId, this.checkIn(), this.checkOut());
  }

  stayRangeAllowed(checkIn: Date, checkOut: Date): boolean {
    const selected = this.selectedProductIds();
    const scopeIds = selected.length > 0 ? selected : this.calendarScopeProductIds();
    if (scopeIds.length === 0) {
      return false;
    }
    if (selected.length > 0) {
      return selected.every((productId) => this.productStayAllowed(productId, checkIn, checkOut));
    }
    return scopeIds.some((productId) => this.productStayAllowed(productId, checkIn, checkOut));
  }

  /** Cabins whose channel + Worker data feed the group calendar when pickers have no selection yet. */
  private calendarScopeProductIds(): string[] {
    const selected = this.selectedProductIds();
    if (selected.length > 0) {
      return selected;
    }
    const fromChannel = this.products().map((product) => product.id);
    if (fromChannel.length > 0) {
      return fromChannel;
    }
    return Object.values(BOOKINGMOOD_PRODUCT_IDS);
  }

  private revalidateSelectedStayRange(): void {
    const checkIn = this.checkIn();
    const checkOut = this.checkOut();
    if (!checkIn || !checkOut) {
      return;
    }
    const allowed = this.selectedStaysAllowed(checkIn, checkOut);
    if (!allowed) {
      this.rangeConflictError.set(RESERVED_STAY_RANGE_NOTICE);
    } else {
      this.rangeConflictError.set(null);
    }
  }

  /** Shared range for everyone, or each cabin against its own stay when some cabins have one. */
  private selectedStaysAllowed(checkIn: Date, checkOut: Date): boolean {
    if (Object.keys(this.productStays()).length === 0) {
      return this.stayRangeAllowed(checkIn, checkOut);
    }
    return this.selectedProductIds().every((productId) => {
      const stay = this.stayFor(productId);
      return !stay || this.productStayAllowed(productId, stay.checkIn, stay.checkOut);
    });
  }

  private productStayAllowed(
    productId: string,
    checkIn: Date | null,
    checkOut: Date | null,
  ): boolean {
    if (!checkIn || !checkOut) {
      return false;
    }
    const row = this.availabilityByProduct()[productId];
    if (!stayRangeIsBookable(checkIn, checkOut, row?.events, row?.price_calendar_entries)) {
      return false;
    }
    const cabinId = this.cabinIdForProductId(productId);
    if (cabinId == null) {
      return false;
    }
    const workerDays = this.workerQuotesByCabinId()[cabinId]?.days;
    return stayRangeIsWorkerAvailable(checkIn, checkOut, workerDays);
  }

  private cabinIdForProductId(productId: string): number | null {
    for (const [id, pid] of Object.entries(BOOKINGMOOD_PRODUCT_IDS)) {
      if (pid === productId) {
        return Number(id);
      }
    }
    return null;
  }

  buildCartItems(): BookingmoodCartItemRequest[] {
    const checkIn = this.checkIn();
    const checkOut = this.checkOut();
    if (!checkIn || !checkOut) {
      return [];
    }

    const contactValues = this.mapFormValuesForApi();
    return this.selectedProductIds().map((productId, index) => {
      const stay = this.stayFor(productId) ?? { checkIn, checkOut };
      return {
        id: `item-${index + 1}`,
        product_id: productId,
        interval: { start: toDateKey(stay.checkIn), end: toDateKey(stay.checkOut) },
        occupancy: this.occupancyForCartItem(productId),
        form_values: { ...contactValues, ...this.extraFormValuesForProduct(productId) },
      };
    });
  }

  /**
   * Per-cabin booking-form values beyond the shared contact details: `{ [petServiceId]: true }`
   * when the guest brings a pet to this cabin and the cabin offers the pet service, else nothing.
   * The cleaning fee is a Bookingmood `fee` service and needs no value from the guest.
   */
  private extraFormValuesForProduct(productId: string): Record<string, BookingmoodCartFormValue> {
    const pet = this.petServiceForProduct(productId);
    if (!pet || !this.petSelected(productId)) {
      return {};
    }
    return buildFormValuesForCart([pet], { [pet.id]: true });
  }

  /** Ensures each cart line includes a capacity group (defaults to one guest). */
  occupancyForCartItem(productId: string): Record<string, number> {
    const existing = this.occupancyByProduct()[productId];
    if (existing && Object.keys(existing).length > 0) {
      return { ...existing };
    }
    const groupId = this.capacityGroupIdForProduct(productId);
    if (groupId) {
      return { [groupId]: 1 };
    }
    return {};
  }

  /** Re-fetches Worker quotes and channel cart validate only (never checkout). */
  retryPricingLoad(): void {
    this.validateError.set(null);
    this.quoteError.set(null);
    this.channelNotBookable.set(false);
    this.refreshWorkerQuotes();
    this.validateCart();
  }

  /** Drops a leftover checkout error (for example after Back to dates, or when the page reloads). */
  clearCheckoutError(): void {
    this.checkoutError.set(null);
  }

  mapFormValuesForApi(): Record<string, BookingmoodCartFormValue> {
    return buildFormValuesForCart(this.formServices(), this.formValues());
  }

  capacityGroupIdForProduct(productId: string): string | null {
    const product = this.products().find((p) => p.id === productId);
    if (product?.capacity) {
      const keys = Object.keys(product.capacity);
      if (keys.length > 0) {
        return keys[0] ?? null;
      }
    }
    return this.primaryCapacityGroupId();
  }

  maxGuestsForProduct(productId: string): number {
    const groupId = this.capacityGroupIdForProduct(productId);
    const product = this.products().find((p) => p.id === productId);
    if (groupId && product?.capacity?.[groupId]?.max != null) {
      return product.capacity[groupId].max!;
    }
    return BOOKINGMOOD_CAPACITY_GROUP_MAX_FALLBACK;
  }

  /** Latest cart validate wins; older in-flight responses are ignored. */
  private validateRequestId = 0;

  /**
   * `buildCartKey` of the items (dates, occupancy and every form value) that the last successful
   * `validateCart` priced, or null when the latest validate failed or none has run.
   */
  private validatedCartKey: string | null = null;

  validateCart(): void {
    void this.runCartValidate();
  }

  /** `validateCart`, resolving once this request's answer (or failure) has been applied. */
  private runCartValidate(): Promise<void> {
    const run = this.startCartValidate();
    this.latestValidate = run;
    return run;
  }

  /** The most recently started validate, so a caller whose own request was superseded can wait for the newer one. */
  private latestValidate: Promise<void> = Promise.resolve();

  private startCartValidate(): Promise<void> {
    const items = this.buildCartItems();
    if (items.length === 0) {
      return Promise.resolve();
    }

    const requestId = ++this.validateRequestId;
    const cartKey = buildCartKey(items);
    this.validating.set(true);
    this.validateError.set(null);

    return this.client
      .validateCart(this.channelId(), items)
      .then((result) => {
        if (requestId !== this.validateRequestId) {
          return;
        }
        this.validatedItems.set(result.items);
        this.cartValidateValid.set(result.cartValid);
        this.validating.set(false);
        if (isCartValidatePricingOk(result)) {
          this.validatedCartKey = cartKey;
        } else {
          this.validatedCartKey = null;
          this.validateError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
        }
      })
      .catch((err: unknown) => {
        if (requestId !== this.validateRequestId) {
          return;
        }
        this.noteChannelNotBookable(err);
        this.validating.set(false);
        this.validateError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
        this.validatedItems.set(null);
        this.cartValidateValid.set(null);
        this.validatedCartKey = null;
      });
  }

  continueToGuestDetails(): void {
    if (this.reservationsOff()) {
      return;
    }
    this.validateCart();
    this.step.set('guest');
  }

  /** Combined details + price page: stores the lead guest values, then starts checkout (single-flight). */
  async continueToPayment(
    formValues: Record<string, BookingmoodServiceFormValue>,
    turnstileToken: string,
  ): Promise<void> {
    if (this.reservationsOff() || this.checkingOut()) {
      return;
    }
    this.formValues.set(formValues);
    await this.proceedToPayment(turnstileToken);
  }

  /**
   * Checkout must send exactly the items and `form_values` that were validated. The page validates
   * before the guest has typed their details, so when the checkout items (now carrying the
   * contact values) differ from the validated ones they are validated once more, here, before
   * checkout. Checkout goes ahead only when that validate prices these very items with the total
   * already on screen; a changed total stops with GUEST_PRICE_CHANGED_MESSAGE and shows the new
   * price. Runs while `checkingOut` is already set, so a second submit cannot slip in. When the
   * payload already matches (or no validate has priced the cart) checkout starts without a wait.
   */
  private checkoutPayloadNeedsValidate(cartKey: string): boolean {
    return this.validatedCartKey !== null && this.validatedCartKey !== cartKey;
  }

  /** See `checkoutPayloadNeedsValidate`: validates the checkout items; true only if checkout may go ahead. */
  private async revalidateCheckoutPayload(cartKey: string): Promise<boolean> {
    const shownTotalCents = this.cartTotalCents();
    let run = this.runCartValidate();
    await run;
    // Another validate may have superseded ours (its answer is then ignored): wait for the newest.
    for (let waits = 0; waits < 3 && this.latestValidate !== run; waits++) {
      run = this.latestValidate;
      await run;
    }
    if (this.validatedCartKey !== cartKey && this.validateError() === null) {
      // The cart changed while we confirmed it: never book it unseen, and say why checkout stopped.
      this.checkoutError.set(GUEST_PRICE_CHANGED_MESSAGE);
      return false;
    }
    if (
      this.validatedCartKey !== cartKey ||
      this.validateError() !== null ||
      !this.hasValidatedPricing() ||
      !this.pricingReady()
    ) {
      return false;
    }
    if (this.cartTotalCents() !== shownTotalCents) {
      this.checkoutError.set(GUEST_PRICE_CHANGED_MESSAGE);
      return false;
    }
    return true;
  }

  async proceedToPayment(turnstileToken: string): Promise<void> {
    if (this.checkingOut()) {
      return;
    }
    if (!this.canContinueToPayment()) {
      return;
    }

    const items = this.buildCartItems();
    const cartKey = buildCartKey(items);
    this.checkingOut.set(true);
    this.checkoutError.set(null);

    // Re-read the tab's stored booking: another view of this page may have created or cleared it.
    this.restorePendingBooking();

    // The cart changed (dates, cabins, guests or contact details) while an unpaid booking exists:
    // release that booking first, and only start a new one once it is really gone.
    if (this.bookingId() !== null && this.createdBookingKey !== cartKey) {
      const released = await this.releaseStoredBooking();
      if (!released) {
        this.checkingOut.set(false);
        return;
      }
    }

    let paymentUrl: string | null = null;
    if (this.bookingId() === null) {
      // No stored booking. If a recent checkout for this cart got no answer, a booking may exist
      // that we cannot see, so wait out the cooldown instead of POSTing again.
      if (loadUnconfirmedAttempt(this.channelId(), cartKey, this.now())) {
        this.checkoutError.set(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);
        this.checkingOut.set(false);
        return;
      }
      if (
        this.checkoutPayloadNeedsValidate(cartKey) &&
        !(await this.revalidateCheckoutPayload(cartKey))
      ) {
        this.checkingOut.set(false);
        return;
      }
      try {
        const result = await this.client.cartCheckout(this.channelId(), items, turnstileToken);
        this.rememberBooking(result, cartKey);
        clearUnconfirmedAttempt();
        this.step.set('payment');
        paymentUrl = result.payment_url ?? null;
      } catch (err) {
        console.error('bookingmood_checkout_failed', describeFailure(err, null));
        if (isOutcomeUnknownError(err)) {
          saveUnconfirmedAttempt({ channelId: this.channelId(), cartKey, at: this.now() });
          this.checkoutError.set(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);
        } else {
          clearUnconfirmedAttempt();
          this.checkoutError.set(GUEST_CHECKOUT_START_FAILED_MESSAGE);
        }
        this.checkingOut.set(false);
        return;
      }
    }

    // From here a real booking exists. Never POST checkout again for it: only (re)open payment.
    const bookingId = this.bookingId();
    const secret = this.bookingSecret();
    try {
      let url = paymentUrl;
      if (!url && bookingId && secret) {
        url = (await this.client.payBooking(bookingId, secret)).payment_url ?? null;
      }
      if (!url) {
        throw new Error('No payment link returned.');
      }
      const safeUrl = assertAllowedPaymentUrl(url);
      if (typeof window !== 'undefined') {
        window.location.assign(safeUrl);
      }
    } catch (err) {
      console.error('bookingmood_payment_link_failed', describeFailure(err, secret));
      if (isBookingGoneError(err)) {
        // Paid, cancelled or expired meanwhile: forget it (and its secret) so the guest can start over.
        const reference = this.bookingReference();
        this.forgetBooking();
        this.checkoutError.set(guestBookingNoLongerPendingMessage(reference));
      } else {
        this.checkoutError.set(guestPaymentLinkFailedMessage(this.bookingReference()));
      }
      this.checkingOut.set(false);
    }
  }

  private noteChannelNotBookable(err: unknown): void {
    if (err instanceof BookingmoodChannelError && err.code === 'channel_not_bookable') {
      this.channelNotBookable.set(true);
    }
  }

  /**
   * Cancels the stored unpaid booking so a changed cart can be booked. Returns true only when no
   * live booking remains. Never starts a new checkout itself.
   *
   * A paid booking must never be cancelled, so the booking is looked up first and the cancel is sent
   * only when it is clearly unpaid/pending. A failed or unclear lookup fails closed: no cancel, no POST.
   */
  private async releaseStoredBooking(): Promise<boolean> {
    const bookingId = this.bookingId();
    const secret = this.bookingSecret();
    const reference = this.bookingReference();
    if (!bookingId || !secret) {
      // Cannot look up or cancel without the secret, and we must not book on top of it.
      this.checkoutError.set(guestBookingCheckFailedMessage(reference));
      return false;
    }

    let state: BookingPaymentState;
    try {
      state = classifyBookingRecord(await this.client.getBooking(bookingId, secret));
    } catch (err) {
      console.error('bookingmood_release_lookup_failed', describeFailure(err, secret));
      if (isBookingGoneError(err)) {
        this.forgetBooking();
        this.checkoutError.set(guestBookingNoLongerPendingMessage(reference));
      } else {
        this.checkoutError.set(guestBookingCheckFailedMessage(reference));
      }
      return false;
    }

    if (state === 'paid') {
      this.forgetBooking();
      this.checkoutError.set(guestBookingAlreadyPaidMessage(reference));
      return false;
    }
    if (state === 'gone') {
      this.forgetBooking();
      this.checkoutError.set(guestBookingNoLongerPendingMessage(reference));
      return false;
    }
    if (state === 'unclear') {
      console.error('bookingmood_release_status_unclear');
      this.checkoutError.set(guestBookingCheckFailedMessage(reference));
      return false;
    }

    try {
      await this.client.cancelBooking(bookingId, secret);
      this.forgetBooking();
      return true;
    } catch (err) {
      console.error('bookingmood_release_failed', describeFailure(err, secret));
      if (isBookingGoneError(err)) {
        // Already paid, cancelled or expired: do not book on top of it in the same click.
        this.forgetBooking();
        this.checkoutError.set(guestBookingNoLongerPendingMessage(reference));
      } else {
        this.checkoutError.set(guestBookingReleaseFailedMessage(reference));
      }
      return false;
    }
  }

  private rememberBooking(
    result: {
      booking_id: string;
      secret?: string;
      reference?: string;
      payment_expiry_timestamp?: number | null;
      statusToken?: string;
    },
    cartKey: string,
  ): void {
    this.bookingId.set(result.booking_id);
    this.bookingSecret.set(result.secret ?? null);
    this.bookingReference.set(result.reference ?? null);
    this.createdBookingKey = cartKey;
    this.bookingExpiresAt = normalizeExpiryMs(result.payment_expiry_timestamp);
    this.bookingCreatedAt = this.now();
    this.persistBooking();
    if (result.reference && result.statusToken) {
      saveBookingStatusToken(result.reference, result.statusToken);
    }
  }

  private persistBooking(): void {
    const bookingId = this.bookingId();
    if (!bookingId || this.createdBookingKey === null) {
      return;
    }
    savePendingBooking({
      channelId: this.channelId(),
      bookingId,
      reference: this.bookingReference(),
      expiresAt: this.bookingExpiresAt,
      cartKey: this.createdBookingKey,
      secret: this.bookingSecret(),
      createdAt: this.bookingCreatedAt,
    });
  }

  /** Loads this tab's in-progress booking (dropping expired ones) into the signals. */
  private restorePendingBooking(): void {
    const stored: PendingChannelBooking | null = loadPendingBooking(this.channelId(), this.now());
    if (!stored) {
      // Storage may be unavailable (blocked, private mode): never drop a booking known in memory
      // unless it has expired, or the next Continue would book again.
      const inMemoryId = this.bookingId();
      if (
        inMemoryId !== null &&
        this.createdBookingKey !== null &&
        isPendingBookingExpired(
          {
            channelId: this.channelId(),
            bookingId: inMemoryId,
            reference: this.bookingReference(),
            expiresAt: this.bookingExpiresAt,
            cartKey: this.createdBookingKey,
            secret: this.bookingSecret(),
            createdAt: this.bookingCreatedAt,
          },
          this.now(),
        )
      ) {
        this.forgetBooking();
      }
      return;
    }
    this.bookingId.set(stored.bookingId);
    this.bookingSecret.set(stored.secret);
    this.bookingReference.set(stored.reference);
    this.createdBookingKey = stored.cartKey;
    this.bookingExpiresAt = stored.expiresAt;
    this.bookingCreatedAt = stored.createdAt;
  }

  private clearBookingSignals(): void {
    this.bookingId.set(null);
    this.bookingSecret.set(null);
    this.bookingReference.set(null);
    this.createdBookingKey = null;
    this.bookingExpiresAt = null;
    this.bookingCreatedAt = 0;
  }

  /** Drops the booking and its secret from memory and sessionStorage (paid, cancelled, expired, gone). */
  private forgetBooking(): void {
    clearPendingBooking();
    this.clearBookingSignals();
  }

  /**
   * The guest came back to this page (Back from Stripe, bfcache restore): the button must not stay on
   * "Starting secure payment…". A stored booking is kept, so Continue reopens its payment link.
   */
  private handlePageShow(event: PageTransitionEvent): void {
    if (event.persisted || this.checkingOut()) {
      this.checkingOut.set(false);
      this.restorePendingBooking();
    }
  }

  loadBookingStatus(bookingId: string, secret: string): void {
    void this.client
      .getBooking(bookingId, secret)
      .then((record) => {
        this.bookingRecord.set(record);
        this.step.set('status');
        const status = typeof record.status === 'string' ? record.status.toLowerCase() : null;
        if (this.bookingId() === bookingId && status !== null && TERMINAL_BOOKING_STATUSES.has(status)) {
          this.forgetBooking();
        }
      })
      .catch((err: unknown) => {
        console.error('bookingmood_booking_status_failed', describeFailure(err, secret));
        if (this.bookingId() === bookingId && isBookingGoneError(err)) {
          this.forgetBooking();
        }
      });
  }

  guestFacingChannelError(err: unknown): string {
    if (err instanceof BookingmoodChannelError) {
      if (err.code === 'channel_not_bookable') {
        return 'Online pricing is unavailable right now. You can still review dates and cabins.';
      }
      if (err.status === 429) {
        return 'Too many requests. Please wait a moment and try again.';
      }
      return 'Something went wrong. Please try again.';
    }
    if (err instanceof Error) {
      return 'Something went wrong. Please try again.';
    }
    return 'Something went wrong. Please try again.';
  }

  readableError(err: unknown): string {
    return this.guestFacingChannelError(err);
  }

  guestStepperLabel(): string {
    return 'Guests';
  }

  productName(product: BookingmoodChannelProduct): string {
    return productLabel(product.name);
  }

  serviceLabel(service: BookingmoodFormService): string {
    return service.label?.default ?? service.type;
  }
}
