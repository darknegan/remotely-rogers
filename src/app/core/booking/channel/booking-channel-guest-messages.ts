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

/** Phone number shown wherever we send a guest to a person instead of retrying. */
export const GUEST_CONTACT_PHONE = '479-440-5011';

/**
 * Shown when checkout got no answer (timeout / dropped connection): a booking may or may not exist.
 * No email is promised: an unpaid hold probably sends none.
 */
export const GUEST_CHECKOUT_UNCONFIRMED_MESSAGE = `We couldn't confirm whether your booking was started. We may have saved it. To avoid booking you twice, please wait a minute, then call us at ${GUEST_CONTACT_PHONE}.`;

/** Shown when the earlier booking is gone (cancelled or expired) so the guest can start over. */
export function guestBookingNoLongerPendingMessage(reference: string | null): string {
  return `Your earlier booking${refSuffix(reference)} is no longer waiting for payment. It may already be paid, cancelled or expired. If you aren't sure, call us at ${GUEST_CONTACT_PHONE}. To book again, press Continue.`;
}

/** Shown when the earlier booking is already paid: it is left untouched. */
export function guestBookingAlreadyPaidMessage(reference: string | null): string {
  return `Your earlier booking${refSuffix(reference)} has already been paid, so we left it as it is. To change it, call us at ${GUEST_CONTACT_PHONE}. To book these dates as a separate stay, press Continue.`;
}

/** Shown when the guest changed the stay or details and the earlier unpaid booking could not be released. */
export function guestBookingReleaseFailedMessage(reference: string | null): string {
  return `You already started a booking${refSuffix(reference)}, and we couldn't replace it with your changes. Please try again in a moment or call us at ${GUEST_CONTACT_PHONE}. You will not be booked twice.`;
}

/** Shown when the earlier booking's status could not be confirmed, so nothing was cancelled or booked. */
export function guestBookingCheckFailedMessage(reference: string | null): string {
  return `We couldn't confirm the status of your earlier booking${refSuffix(reference)}, so we haven't changed it or started a new one. Please wait a minute and try again, or call us at ${GUEST_CONTACT_PHONE}. You will not be booked twice.`;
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

/** Cancellation policy shown on custom checkout (confirmed Dec 17, 2026). */
export const CHECKOUT_CANCELLATION_POLICY_PLACEHOLDER =
  'Cancellations at least 48 hours before check-in receive a full refund; cancellations within 48 hours of check-in are charged one night.';

export const CHECKOUT_ALREADY_PAID_TITLE = 'Your earlier booking is already paid.';
export const CHECKOUT_CHECK_FAILED_TITLE = "We couldn't check your earlier booking.";

/** Title for `GUEST_PRICE_CHANGED_MESSAGE`. */
export const CHECKOUT_PRICE_CHANGED_TITLE = 'Your price was updated';

/**
 * Shown when the last cart validate before checkout (same items and form values as checkout)
 * returned a different total than the one on screen: nothing was booked, the new total is shown.
 */
export const GUEST_PRICE_CHANGED_MESSAGE =
  'The price for your stay changed when we confirmed it. Nothing was booked. Please review the new total, then press Continue.';

/**
 * Callout title for a checkout error. "We couldn't start your payment." is wrong when the earlier
 * booking is already paid, or when its status could not be checked, so those two get their own titles.
 * Matches on the generated messages above so the wording stays in one file.
 */
export function checkoutFailedTitleFor(checkoutError: string | null): string {
  if (checkoutError) {
    if (checkoutError === GUEST_PRICE_CHANGED_MESSAGE) {
      return CHECKOUT_PRICE_CHANGED_TITLE;
    }
    if (checkoutError === guestBookingAlreadyPaidMessage(referenceOf(checkoutError))) {
      return CHECKOUT_ALREADY_PAID_TITLE;
    }
    if (checkoutError === guestBookingCheckFailedMessage(referenceOf(checkoutError))) {
      return CHECKOUT_CHECK_FAILED_TITLE;
    }
  }
  return CHECKOUT_FAILED_TITLE;
}

/** Pulls "(reference X)" back out of a generated message so it can be regenerated and compared. */
function referenceOf(text: string): string | null {
  return /\(reference ([^)]+)\)/.exec(text)?.[1] ?? null;
}
