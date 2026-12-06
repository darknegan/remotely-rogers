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
