/** Shown when cart validate or Worker pricing cannot produce a quote (never raw API text). */
export const GUEST_PRICING_UNAVAILABLE_MESSAGE = "We couldn't load a price for this stay.";

/** Shown when `POST …/cart/checkout` fails (distinct from pricing/validate). */
export const GUEST_CHECKOUT_START_FAILED_MESSAGE =
  "We couldn't start secure payment. Please try again.";

/** Shown when checkout succeeded (a booking exists) but the payment page could not be opened. */
export function guestPaymentLinkFailedMessage(reference: string | null): string {
  const ref = reference ? ` (reference ${reference})` : '';
  return `Your booking was created${ref} and the dates are held, but we couldn't open the payment page. Press Continue to try again, or contact us. You will not be booked twice.`;
}

const refSuffix = (reference: string | null): string => (reference ? ` (reference ${reference})` : '');

/** Shown when checkout got no answer (timeout / dropped connection): a booking may or may not exist. */
export const GUEST_CHECKOUT_UNCONFIRMED_MESSAGE =
  "We couldn't confirm whether your booking was started. To avoid booking you twice, please check your email for a confirmation, wait a minute, and then try again.";

/** Shown when the earlier booking is gone (paid, cancelled or expired) so the guest can start over. */
export function guestBookingNoLongerPendingMessage(reference: string | null): string {
  return `Your earlier booking${refSuffix(reference)} is no longer waiting for payment. It may already be paid, cancelled or expired, so please check your email. To book again, press Continue.`;
}

/** Shown when the guest changed the stay or details and the earlier unpaid booking could not be released. */
export function guestBookingReleaseFailedMessage(reference: string | null): string {
  return `You already started a booking${refSuffix(reference)}, and we couldn't replace it with your changes. Please try again in a moment or contact us. You will not be booked twice.`;
}
