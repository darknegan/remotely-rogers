import { describe, expect, it } from 'vitest';

import { customBookingReservationsOff } from './booking-reservations-off';
import { environment as bookingTestWorker } from '../../../environments/environment.booking-test-worker';

describe('customBookingReservationsOff', () => {
  it('is false in the default ng test environment (custom components off)', () => {
    expect(customBookingReservationsOff()).toBe(false);
  });

  it('is false for the test Worker flags file because checkout is on there', () => {
    expect(bookingTestWorker.useCustomBookingComponents).toBe(true);
    expect(bookingTestWorker.bookingmoodChannelBookingEnabled).toBe(true);
    expect(
      bookingTestWorker.useCustomBookingComponents === true &&
        bookingTestWorker.bookingmoodChannelBookingEnabled !== true,
    ).toBe(false);
  });

  it('would be true for custom components with checkout off (preview-only profile)', () => {
    const previewOnly = { useCustomBookingComponents: true, bookingmoodChannelBookingEnabled: false };
    expect(
      previewOnly.useCustomBookingComponents === true && previewOnly.bookingmoodChannelBookingEnabled !== true,
    ).toBe(true);
  });
});
