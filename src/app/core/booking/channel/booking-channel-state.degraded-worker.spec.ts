import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { CabinAvailability } from '../../models/booking.models';
import { BookingApiService } from '../../services/booking-api.service';
import { BookingChannelStateService } from './booking-channel-state.service';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import { RECORDED_VALIDATE_SUCCESS_BODY } from './bookingmood-cart-validate-fixtures';
import { parseCartValidateResponse } from './bookingmood-cart-validate';
import { BOOKINGMOOD_PRODUCT_IDS } from '../bookingmood-products';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
const RUNNING_SPRING = BOOKINGMOOD_PRODUCT_IDS[3]!;
const BLACK_WALNUT = BOOKINGMOOD_PRODUCT_IDS[4]!;

function goodRow(cabinId: number): CabinAvailability {
  return {
    cabinId,
    nightlyRate: 132,
    totalPrice: 132,
    currency: 'USD',
    available: true,
    days: { '2026-12-07': 'available', '2026-12-08': 'available' },
    dayRates: { '2026-12-07': { price: 132, minStay: 1 } },
    minNights: 1,
    cleaningFee: 0,
    availabilityState: 'ok',
    bookingUrl: '',
  };
}

/** What the Worker returns with HTTP 200 when Bookingmood answers its calls with 429. */
function throttledRow(cabinId: number): CabinAvailability {
  return {
    cabinId,
    nightlyRate: 0,
    totalPrice: 0,
    currency: 'USD',
    available: false,
    days: { '2026-12-07': 'unknown' },
    dayRates: {},
    cleaningFee: 0,
    availabilityState: 'error',
    bookingUrl: '',
  };
}

describe('BookingChannelStateService with a throttled Worker', () => {
  let state: BookingChannelStateService;
  const fetchAvailability = vi.fn();

  beforeEach(() => {
    environment.bookingmoodChannelBookingEnabled = true;
    fetchAvailability.mockReset();
    fetchAvailability.mockReturnValue(
      of({ cabins: [3, 4].map(goodRow), bookingEnabled: true, minStayVerified: false }),
    );
    TestBed.configureTestingModule({
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability,
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    state = TestBed.inject(BookingChannelStateService);
    state.channelPayload.set({
      channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: true },
      organization: { capacity_groups: [{ id: GROUP_ID }] },
      products: [RUNNING_SPRING, BLACK_WALNUT].map((id) => ({
        id,
        name: { default: id },
        capacity: { [GROUP_ID]: { min: 1, max: 4 } },
        services: [],
      })),
    });
    state.availabilityByProduct.set({
      [RUNNING_SPRING]: { product_id: RUNNING_SPRING, events: [], price_calendar_entries: [] },
      [BLACK_WALNUT]: { product_id: BLACK_WALNUT, events: [], price_calendar_entries: [] },
    } as never);
    state.workerQuotesByCabinId.set({ 3: goodRow(3), 4: goodRow(4) });
    state.selectedProductIds.set([RUNNING_SPRING, BLACK_WALNUT]);
    state.seedOccupancy(RUNNING_SPRING);
    state.seedOccupancy(BLACK_WALNUT);
    vi.spyOn(state, 'validateCart').mockImplementation(() => undefined);
    state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 8));
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
  });

  function applyValidPricing(): void {
    const success = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
    state.validatedItems.set(success.items.slice(0, 2));
    state.cartValidateValid.set(success.cartValid);
    state.validateError.set(null);
  }

  it('does not let throttled (error) Worker rows overwrite good days or flag the stay as blocked', () => {
    fetchAvailability.mockReturnValue(
      of({ cabins: [1, 2, 3, 4, 5, 6].map(throttledRow), bookingEnabled: true, minStayVerified: false }),
    );

    state.refreshWorkerQuotes();

    expect(state.workerQuotesByCabinId()[3]?.days['2026-12-07']).toBe('available');
    expect(state.stayRangeAllowed(new Date(2026, 11, 7), new Date(2026, 11, 8))).toBe(true);
    state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 8));
    expect(state.rangeConflictError()).toBeNull();
    expect(state.pricingReady()).toBe(true);
  });

  it('allows payment once the cart is validated and the stay is not flagged', () => {
    applyValidPricing();
    expect(state.pricingReady()).toBe(true);
    expect(state.canContinueToPayment()).toBe(true);
  });

  it('blocks payment while the stay is flagged, even if cart validate passed', () => {
    applyValidPricing();
    state.rangeConflictError.set('Those dates include reserved or unavailable nights.');
    expect(state.pricingReady()).toBe(false);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('blocks payment when there is no validated price', () => {
    state.validatedItems.set(null);
    expect(state.canContinueToPayment()).toBe(false);
  });
});
