import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../services/booking-api.service';
import {
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_PRICING_UNAVAILABLE_MESSAGE,
} from './booking-channel-guest-messages';
import { BookingChannelStateService } from './booking-channel-state.service';
import { BookingmoodChannelClient } from './bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import { RECORDED_VALIDATE_SUCCESS_BODY } from './bookingmood-cart-validate-fixtures';
import { parseCartValidateResponse } from './bookingmood-cart-validate';

const PRODUCT_ID = '936c1ff7-2900-410b-9ced-cc2cf6ec3b65';
const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';

describe('BookingChannelStateService checkout', () => {
  let state: BookingChannelStateService;
  let cartCheckoutSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    environment.bookingmoodChannelBookingEnabled = true;
    cartCheckoutSpy = vi.spyOn(BookingmoodChannelClient.prototype, 'cartCheckout');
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
    state.seedOccupancy(PRODUCT_ID);
    const success = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
    state.validatedItems.set(success.items.slice(0, 1));
    state.cartValidateValid.set(success.cartValid);
    state.validateError.set(null);
    state.rangeConflictError.set(null);
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
    cartCheckoutSpy.mockRestore();
  });

  it('two rapid proceedToPayment calls invoke cartCheckout once', async () => {
    let resolveCheckout!: (value: { booking_id: string }) => void;
    cartCheckoutSpy.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCheckout = resolve;
        }),
    );

    void state.proceedToPayment();
    void state.proceedToPayment();
    expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
    expect(state.checkingOut()).toBe(true);
    expect(state.canContinueToPayment()).toBe(false);

    resolveCheckout({ booking_id: 'booking-1' });
    await vi.waitFor(() => expect(state.bookingId()).toBe('booking-1'));
  });

  it('shows checkout-specific error copy when checkout fails', async () => {
    cartCheckoutSpy.mockRejectedValue(new Error('network'));

    await state.proceedToPayment();

    expect(state.checkoutError()).toBe(GUEST_CHECKOUT_START_FAILED_MESSAGE);
    expect(state.validateError()).not.toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.checkingOut()).toBe(false);
  });

  it('continueToPayment stores the guest values and starts checkout once', async () => {
    cartCheckoutSpy.mockResolvedValue({ booking_id: 'booking-2' });

    await Promise.all([
      state.continueToPayment({ 'svc-name': 'Pat Guest' }),
      state.continueToPayment({ 'svc-name': 'Pat Guest' }),
    ]);

    expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
    expect(state.formValues()).toEqual({ 'svc-name': 'Pat Guest' });
    expect(state.bookingId()).toBe('booking-2');
  });
});
