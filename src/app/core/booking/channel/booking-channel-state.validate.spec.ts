import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../services/booking-api.service';
import { GUEST_PRICING_UNAVAILABLE_MESSAGE } from './booking-channel-guest-messages';
import { BookingChannelStateService } from './booking-channel-state.service';
import { BookingmoodChannelClient } from './bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import { BOOKINGMOOD_PRODUCT_IDS } from '../bookingmood-products';
import {
  RECORDED_BM400_MISSING_COUPON_CODES_BODY,
  RECORDED_VALIDATE_EMPTY_OCCUPANCY_BODY,
  RECORDED_VALIDATE_SUCCESS_BODY,
} from './bookingmood-cart-validate-fixtures';
import { parseCartValidateResponse } from './bookingmood-cart-validate';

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

  it('maps recorded BM400 failures to guest pricing copy', async () => {
    validateCartSpy.mockRejectedValue(
      Object.assign(new Error(RECORDED_BM400_MISSING_COUPON_CODES_BODY.message), {
        code: 'BM400',
      }),
    );

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.validateError()).not.toMatch(/BM400|schema/i);
    expect(state.canContinueToPayment()).toBe(false);
  });

  const okItem = {
    id: 'item-1',
    valid: true,
    availabilityMatch: true,
    occupancyMatch: true,
    price: { currency: 'USD', subtotal: 13200, tax: 0, total: 13200, deposit: 0 },
  };

  it('stores top-level cartValid and blocks when it is false', async () => {
    validateCartSpy.mockResolvedValue({
      cartValid: false,
      items: [okItem],
    });

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.cartValidateValid()).toBe(false);
    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('blocks when item valid is false', async () => {
    validateCartSpy.mockResolvedValue({
      cartValid: true,
      items: [{ ...okItem, valid: false }],
    });

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('blocks when occupancyMatch is false', async () => {
    validateCartSpy.mockResolvedValue(parseCartValidateResponse(RECORDED_VALIDATE_EMPTY_OCCUPANCY_BODY));

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.cartValidateValid()).toBe(false);
    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('blocks when availabilityMatch is false', async () => {
    validateCartSpy.mockResolvedValue({
      cartValid: true,
      items: [{ ...okItem, availabilityMatch: false }],
    });

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.validateError()).toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('accepts recorded success envelope for payment gating', async () => {
    environment.bookingmoodChannelBookingEnabled = true;
    validateCartSpy.mockResolvedValue(parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY));

    state.validateCart();
    await vi.waitFor(() => expect(state.validating()).toBe(false));

    expect(state.cartValidateValid()).toBe(true);
    expect(state.validateError()).toBeNull();
    expect(state.canContinueToPayment()).toBe(true);
    environment.bookingmoodChannelBookingEnabled = false;
  });

  it('retryPricingLoad only re-runs validate and worker quotes', () => {
    const api = TestBed.inject(BookingApiService);
    const fetchAvailability = vi.mocked(api.fetchAvailability);
    fetchAvailability.mockClear();
    validateCartSpy.mockResolvedValue(parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY));

    state.retryPricingLoad();
    expect(fetchAvailability).toHaveBeenCalled();
    expect(validateCartSpy).toHaveBeenCalled();
  });
});