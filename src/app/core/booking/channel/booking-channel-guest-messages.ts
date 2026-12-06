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
