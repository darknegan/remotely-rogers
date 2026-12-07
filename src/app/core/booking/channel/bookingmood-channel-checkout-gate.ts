import { environment } from '../../../../environments/environment';

/**
 * Runtime gate for `POST …/cart/checkout`. Per-environment flag; see docs/bookingmood/PER-ENV-BOOKING-FLAGS.md.
 */
export function isChannelCheckoutEnabled(): boolean {
  return environment.bookingmoodChannelBookingEnabled === true;
}

/** Snapshot at module load; the default (dev/test) environment keeps it false. */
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