import { describe, expect, it } from 'vitest';

import {
  CHECKOUT_ALREADY_PAID_TITLE,
  CHECKOUT_CHECK_FAILED_TITLE,
  CHECKOUT_FAILED_TITLE,
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_CHECKOUT_UNCONFIRMED_MESSAGE,
  checkoutFailedTitleFor,
  guestBookingAlreadyPaidMessage,
  guestBookingCheckFailedMessage,
  guestBookingNoLongerPendingMessage,
  guestBookingReleaseFailedMessage,
  guestPaymentLinkFailedMessage,
} from './booking-channel-guest-messages';

describe('checkoutFailedTitleFor', () => {
  it('gives already-paid and check-failed their own titles, with or without a reference', () => {
    for (const reference of [null, 'RR-1', '260011']) {
      expect(checkoutFailedTitleFor(guestBookingAlreadyPaidMessage(reference))).toBe(
        CHECKOUT_ALREADY_PAID_TITLE,
      );
      expect(checkoutFailedTitleFor(guestBookingCheckFailedMessage(reference))).toBe(
        CHECKOUT_CHECK_FAILED_TITLE,
      );
    }
  });

  it('keeps the default title for every other message and for no message', () => {
    for (const message of [
      null,
      '',
      GUEST_CHECKOUT_START_FAILED_MESSAGE,
      GUEST_CHECKOUT_UNCONFIRMED_MESSAGE,
      guestBookingNoLongerPendingMessage('RR-1'),
      guestBookingReleaseFailedMessage('RR-1'),
      guestPaymentLinkFailedMessage('RR-1'),
    ]) {
      expect(checkoutFailedTitleFor(message)).toBe(CHECKOUT_FAILED_TITLE);
    }
  });
});
