import { Signal, computed, inject } from '@angular/core';

import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingStateService } from '../../group-booking/booking-state.service';

/**
 * The six designed checkout states (plus `stay-blocked` for min-stay / reserved-night conflicts):
 *
 * - `loading`         availability + cart validate in flight (form is already usable)
 * - `ready`           cart validate ok
 * - `price-failed`    validate `valid: false`, error, or no price (also a failed channel load)
 * - `not-bookable`    reservations off, or the channel does not accept online bookings
 * - `handoff`         checkout POST in flight, about to redirect to the Stripe `payment_url`
 * - `checkout-failed` checkout error, or no usable payment link
 */
export type CheckoutViewState =
  | 'loading'
  | 'ready'
  | 'price-failed'
  | 'not-bookable'
  | 'handoff'
  | 'checkout-failed'
  | 'stay-blocked';

export interface CheckoutViewFlags {
  checkingOut: boolean;
  bookingOff: boolean;
  checkoutFailed: boolean;
  /** The channel payload itself failed to load (no channel data, so range checks are meaningless). */
  channelFailed: boolean;
  stayBlocked: boolean;
  pricingInFlight: boolean;
  hasValidatedPricing: boolean;
  pricingFailed: boolean;
}

export function resolveCheckoutViewState(flags: CheckoutViewFlags): CheckoutViewState {
  if (flags.checkingOut) {
    return 'handoff';
  }
  if (flags.bookingOff) {
    return 'not-bookable';
  }
  // A leftover checkoutError would win over loading / price-failed; clear it on navigation
  // (Back to dates, or loading the page) via BookingChannelStateService.clearCheckoutError().
  if (flags.checkoutFailed) {
    return 'checkout-failed';
  }
  if (flags.pricingInFlight) {
    return 'loading';
  }
  if (flags.channelFailed) {
    return 'price-failed';
  }
  if (flags.stayBlocked) {
    return 'stay-blocked';
  }
  if (flags.hasValidatedPricing) {
    return 'ready';
  }
  if (flags.pricingFailed) {
    return 'price-failed';
  }
  // Nothing has answered yet (channel still loading, validate not started).
  return 'loading';
}

/** Step bar position: 2 = Details while the price loads, 3 = Review, 4 = Payment during the handoff. */
export function checkoutStepForState(state: CheckoutViewState): number {
  if (state === 'loading') {
    return 2;
  }
  if (state === 'handoff') {
    return 4;
  }
  return 3;
}

/** Booking is impossible online right now (flag off, Worker says writes are off, or channel not bookable). */
export function injectCheckoutBookingOff(): Signal<boolean> {
  const group = inject(BookingStateService);
  const channel = inject(BookingChannelStateService);
  return computed(
    () => group.reservationsOff() || channel.reservationsOff() || channel.channelBookingClosed(),
  );
}

export function injectCheckoutViewState(): Signal<CheckoutViewState> {
  const channel = inject(BookingChannelStateService);
  const bookingOff = injectCheckoutBookingOff();
  return computed(() =>
    resolveCheckoutViewState({
      checkingOut: channel.checkingOut(),
      bookingOff: bookingOff(),
      checkoutFailed: channel.checkoutError() !== null,
      channelFailed: channel.error() !== null,
      stayBlocked: channel.rangeConflictError() !== null || channel.minStayError() !== null,
      pricingInFlight: channel.validating() || channel.loading(),
      hasValidatedPricing: channel.hasValidatedPricing(),
      pricingFailed: channel.pricingUnavailableMessage() !== null || channel.error() !== null,
    }),
  );
}
