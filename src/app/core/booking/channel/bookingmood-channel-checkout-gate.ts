import { environment } from '../../../../environments/environment';

/**
 * Runtime gate for `POST …/cart/checkout`. Must stay false in every environment file until live booking is approved.
 */
export function isChannelCheckoutEnabled(): boolean {
  return environment.bookingmoodChannelBookingEnabled === true;
}

/** Snapshot at module load; specs on main expect this to stay false. */
export const BOOKINGMOOD_CHANNEL_CHECKOUT_ENABLED = isChannelCheckoutEnabled();

export function assertChannelCheckoutEnabled(): void {
  if (!isChannelCheckoutEnabled()) {
    throw new ChannelCheckoutDisabledError();
  }
}

export class ChannelCheckoutDisabledError extends Error {
  readonly code = 'booking_disabled';
  readonly status = 403;

  constructor() {
    super('Channel checkout is disabled in this build.');
    this.name = 'ChannelCheckoutDisabledError';
  }
}