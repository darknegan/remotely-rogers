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

/** Checkout page callouts (redesign). Copy comes from the design handoff; never raw API text. */
export const CHECKOUT_PRICE_FAILED_TITLE = GUEST_PRICING_UNAVAILABLE_MESSAGE;
export const CHECKOUT_PRICE_FAILED_BODY = 'Your details are saved. Try again, or call us at';

export const CHECKOUT_NOT_BOOKABLE_TITLE = 'Online booking unavailable';
export const CHECKOUT_NOT_BOOKABLE_BODY =
  "These dates can't be booked online right now. Call or email us and we'll set it up:";

export const CHECKOUT_FAILED_TITLE = "We couldn't start your payment.";
/**
 * Safer fallback from the handoff. "We'll pick up the same reservation" / "This won't create a second
 * booking" only become true with the double-booking PR, and "No booking was made" is never safe to claim:
 * a timed-out checkout may already have created one.
 */
export const CHECKOUT_FAILED_BODY = "You haven't been charged yet. If this keeps happening, call us at";

export const CHECKOUT_HANDOFF_TITLE = 'Taking you to Stripe';
export const CHECKOUT_HANDOFF_BODY =
  "Your booking is being prepared. You'll finish payment on Stripe's secure page in a moment.";

/** Placeholder until Drake confirms the wording. Do not ship as final copy. */
export const CHECKOUT_CANCELLATION_POLICY_PLACEHOLDER = '[placeholder — Drake to confirm]';
