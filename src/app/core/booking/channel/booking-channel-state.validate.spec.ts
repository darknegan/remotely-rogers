import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../services/booking-api.service';
import { GUEST_PRICING_UNAVAILABLE_MESSAGE } from './booking-channel-guest-messages';
import { BookingChannelStateService } from './booking-channel-state.service';
import { BookingmoodChannelClient } from './bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import { BOOKINGMOOD_PRODUCT_IDS } from '../bookingmood-products';

const PRODUCT_ID = '936c1ff7-2900-410b-9ced-cc2cf6ec3b65';
const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';

describe('BookingChannelStateService cart validate', () => {
  let state: BookingChannelStateService;
  let validateCartSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    validateCartSpy = vi.spyOn(BookingmoodChannelClient.prototype, 'validateCart');
    TestBed.configureTestingModule({
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled: false })),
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
      products: [
        {
          id: PRODUCT_ID,
          name: { default: 'Black Gum Getaway' },
          capacity: { [GROUP_ID]: { min: 1, max: 2 } },
          services: [],
        },
      ],
    });
    state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 10));
    state.selectedProductIds.set([PRODUCT_ID]);
    const cabinId = Number(
      Object.entries(BOOKINGMOOD_PRODUCT_IDS).find(([, pid]) => pid === PRODUCT_ID)?.[0] ?? 1,
    );
    state.workerQuotesByCabinId.set({
      [cabinId]: {
        cabinId,
        totalPrice: 264,
        nightlyRate: 88,
        currency: 'USD',
        available: true,
        days: {
          '2026-12-07': 'available',
          '2026-12-08': 'available',
          '2026-12-09': 'available',
        },
        dayRates: {},
        cleaningFee: 75,
      },
    });
    state.rangeConflictError.set(null);
  });

  afterEach(() => {
    validateCartSpy.mockRestore();
  });

  it('populates default occupancy on cart items when occupancy map is empty', () => {
    const items = state.buildCartItems();
    expect(items[0]?.occupancy).toEqual({ [GROUP_ID]: 1 });
  });

  it('maps schema failures to guest pricing copy', async () => {
    validateCartSpy.mockRejectedValue(
      new Error("The request doesn't match the endpoint's schema"),
    );

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.validateError()).not.toMatch(/schema/i);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('blocks payment when any validated row is invalid', async () => {
    validateCartSpy.mockResolvedValue([
      {
        id: 'item-1',
        valid: false,
        availabilityMatch: true,
        occupancyMatch: false,
      },
    ]);

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('retryPricingLoad only re-runs validate and worker quotes', () => {
    const api = TestBed.inject(BookingApiService);
    const fetchAvailability = vi.mocked(api.fetchAvailability);
    fetchAvailability.mockClear();
    validateCartSpy.mockResolvedValue([
      {
        id: 'item-1',
        valid: true,
        availabilityMatch: true,
        occupancyMatch: true,
        price: { currency: 'USD', subtotal: 13200, tax: 0, total: 13200, deposit: 0 },
      },
    ]);

    state.retryPricingLoad();
    expect(fetchAvailability).toHaveBeenCalled();
    expect(validateCartSpy).toHaveBeenCalled();
  });
});