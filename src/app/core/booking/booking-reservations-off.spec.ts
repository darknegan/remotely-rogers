import { describe, expect, it } from 'vitest';

import { customBookingReservationsOff } from './booking-reservations-off';
import { environment as bookingWorker } from '../../../environments/environment.booking-worker';
import { environment as bookingTestWorker } from '../../../environments/environment.booking-test-worker';

describe('customBookingReservationsOff', () => {
  it('is false in the default ng test environment (custom components off)', () => {
    expect(customBookingReservationsOff()).toBe(false);
  });

  it('is false on the production booking Worker (custom flow with checkout on)', () => {
    expect(bookingWorker.useCustomBookingComponents).toBe(true);
    expect(bookingWorker.bookingmoodChannelBookingEnabled).toBe(true);
    expect(
      bookingWorker.useCustomBookingComponents === true &&
        bookingWorker.bookingmoodChannelBookingEnabled !== true,
    ).toBe(false);
  });

  it('would be true on the idle test Worker profile (custom UI, checkout off)', () => {
    expect(bookingTestWorker.useCustomBookingComponents).toBe(true);
    expect(bookingTestWorker.bookingmoodChannelBookingEnabled).toBe(false);
    expect(
      bookingTestWorker.useCustomBookingComponents === true &&
        bookingTestWorker.bookingmoodChannelBookingEnabled !== true,
    ).toBe(true);
  });

  it('would be true for custom components with checkout off (preview-only profile)', () => {
    const previewOnly = { useCustomBookingComponents: true, bookingmoodChannelBookingEnabled: false };
    expect(
      previewOnly.useCustomBookingComponents === true && previewOnly.bookingmoodChannelBookingEnabled !== true,
    ).toBe(true);
  });
});
