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
    sessionStorage.clear();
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
    sessionStorage.clear();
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

    void state.proceedToPayment('test-turnstile-token');
    void state.proceedToPayment('test-turnstile-token');
    expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
    expect(state.checkingOut()).toBe(true);
    expect(state.canContinueToPayment()).toBe(false);

    resolveCheckout({ booking_id: 'booking-1' });
    await vi.waitFor(() => expect(state.bookingId()).toBe('booking-1'));
  });

  it('shows checkout-specific error copy when checkout fails', async () => {
    cartCheckoutSpy.mockRejectedValue(new Error('network'));

    await state.proceedToPayment('test-turnstile-token');

    expect(state.checkoutError()).toBe(GUEST_CHECKOUT_START_FAILED_MESSAGE);
    expect(state.validateError()).not.toBe(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    expect(state.checkingOut()).toBe(false);
  });

  it('continueToPayment stores the guest values and starts checkout once', async () => {
    cartCheckoutSpy.mockResolvedValue({ booking_id: 'booking-2' });

    await Promise.all([
      state.continueToPayment({ 'svc-name': 'Pat Guest' }, 'test-turnstile-token'),
      state.continueToPayment({ 'svc-name': 'Pat Guest' }, 'test-turnstile-token'),
    ]);

    expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
    expect(state.formValues()).toEqual({ 'svc-name': 'Pat Guest' });
    expect(state.bookingId()).toBe('booking-2');
  });

  describe('after checkout returns a booking', () => {
    let assignSpy: ReturnType<typeof vi.fn>;
    let payBookingSpy: ReturnType<typeof vi.spyOn>;
    const originalLocation = window.location;

    beforeEach(() => {
      assignSpy = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...originalLocation, assign: assignSpy },
      });
      payBookingSpy = vi.spyOn(BookingmoodChannelClient.prototype, 'payBooking');
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
      payBookingSpy.mockRestore();
    });

    it('redirects to a Stripe Checkout payment_url', async () => {
      cartCheckoutSpy.mockResolvedValue({
        booking_id: 'b-1',
        secret: 's-1',
        reference: '260010',
        payment_url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      });

      await state.proceedToPayment('test-turnstile-token');

      expect(assignSpy).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_123');
      expect(state.checkoutError()).toBeNull();
    });

    it('never POSTs checkout twice: a payment-link failure retries via /pay only', async () => {
      cartCheckoutSpy.mockResolvedValue({
        booking_id: 'b-1',
        secret: 's-1',
        reference: '260010',
        payment_url: 'https://evil.example.com/pay',
      });
      payBookingSpy.mockResolvedValue({
        payment_url: 'https://checkout.stripe.com/c/pay/cs_test_456',
      });

      await state.proceedToPayment('test-turnstile-token');

      expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
      expect(assignSpy).not.toHaveBeenCalled();
      expect(state.checkoutError()).toContain('260010');
      expect(state.checkoutError()).not.toBe(GUEST_CHECKOUT_START_FAILED_MESSAGE);
      expect(console.error).toHaveBeenCalledWith(
        'bookingmood_payment_link_failed',
        expect.stringContaining('not allowed'),
      );
      expect(state.checkingOut()).toBe(false);

      await state.proceedToPayment('test-turnstile-token');

      expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
      expect(payBookingSpy).toHaveBeenCalledWith('b-1', 's-1');
      expect(assignSpy).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_456');
    });

    it('fetches a payment link via /pay when checkout returns payment_url null', async () => {
      cartCheckoutSpy.mockResolvedValue({ booking_id: 'b-2', secret: 's-2', payment_url: null });
      payBookingSpy.mockResolvedValue({
        payment_url: 'https://checkout.stripe.com/c/pay/cs_test_789',
      });

      await state.proceedToPayment('test-turnstile-token');

      expect(payBookingSpy).toHaveBeenCalledWith('b-2', 's-2');
      expect(assignSpy).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_789');
      expect(state.checkingOut()).toBe(true);
    });

    it('releases the button with a booking-aware message when no payment link exists', async () => {
      cartCheckoutSpy.mockResolvedValue({
        booking_id: 'b-3',
        secret: 's-3',
        reference: '260011',
        payment_url: null,
      });
      payBookingSpy.mockResolvedValue({ payment_url: null });

      await state.proceedToPayment('test-turnstile-token');

      expect(state.checkoutError()).toContain('260011');
      expect(state.checkingOut()).toBe(false);
      expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
    });

    it('replaces an unpaid booking with a new one only after cancelling it, when the cart changed', async () => {
      const cancelSpy = vi.spyOn(BookingmoodChannelClient.prototype, 'cancelBooking').mockResolvedValue();
      const lookupSpy = vi
        .spyOn(BookingmoodChannelClient.prototype, 'getBooking')
        .mockResolvedValue({ id: 'b-4', status: 'pending' });
      cartCheckoutSpy
        .mockResolvedValueOnce({ booking_id: 'b-4', secret: 's-4', payment_url: null })
        .mockResolvedValueOnce({ booking_id: 'b-5', secret: 's-5', payment_url: null });
      payBookingSpy.mockResolvedValue({ payment_url: null });
      await state.proceedToPayment('test-turnstile-token');
      expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);

      state.occupancyByProduct.update((current) => ({
        ...current,
        [PRODUCT_ID]: { [GROUP_ID]: 2 },
      }));
      await state.proceedToPayment('test-turnstile-token');

      expect(cancelSpy).toHaveBeenCalledWith('b-4', 's-4');
      expect(cartCheckoutSpy).toHaveBeenCalledTimes(2);
      expect(state.bookingId()).toBe('b-5');
      expect(lookupSpy).toHaveBeenCalledWith('b-4', 's-4');
      cancelSpy.mockRestore();
      lookupSpy.mockRestore();
    });
  });

  it('S3: canContinueToPayment is false when the channel does not accept online bookings', () => {
    expect(state.canContinueToPayment()).toBe(true);
    state.channelPayload.update((payload) => ({
      ...payload!,
      channel: { ...payload!.channel, bookable: false },
    }));
    expect(state.canContinueToPayment()).toBe(false);
    state.channelPayload.update((payload) => ({
      ...payload!,
      channel: { ...payload!.channel, bookable: true },
    }));
    expect(state.canContinueToPayment()).toBe(true);
    state.channelNotBookable.set(true);
    expect(state.canContinueToPayment()).toBe(false);
  });

  it('S5: retryPricingLoad resets channelNotBookable', () => {
    vi.spyOn(BookingmoodChannelClient.prototype, 'validateCart').mockImplementation(
      () => new Promise(() => undefined),
    );
    state.channelNotBookable.set(true);
    state.retryPricingLoad();
    expect(state.channelNotBookable()).toBe(false);
  });

  it('S4: loadChannel clears a stale checkoutError', () => {
    const previous = environment.useCustomBookingComponents;
    environment.useCustomBookingComponents = true;
    try {
      vi.spyOn(BookingmoodChannelClient.prototype, 'getChannel').mockImplementation(
        () => new Promise(() => undefined),
      );
      state.checkoutError.set("We couldn't confirm whether your booking was started.");
      state.loadChannel();
      expect(state.checkoutError()).toBeNull();
    } finally {
      environment.useCustomBookingComponents = previous;
    }
  });
});
