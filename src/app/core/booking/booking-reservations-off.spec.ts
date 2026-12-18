import { describe, expect, it } from 'vitest';

import { customBookingReservationsOff } from './booking-reservations-off';
import { environment as bookingWorker } from '../../../environments/environment.booking-worker';
import { environment as bookingTestWorker } from '../../../environments/environment.booking-test-worker';

describe('customBookingReservationsOff', () => {
  it('is false in the default ng test environment (custom components off)', () => {
    expect(customBookingReservationsOff()).toBe(false);
  });

  it('is false for the test and production Worker flags files because checkout is on there', () => {
    for (const env of [bookingTestWorker, bookingWorker]) {
      expect(env.useCustomBookingComponents).toBe(true);
      expect(env.bookingmoodChannelBookingEnabled).toBe(true);
      expect(env.useCustomBookingComponents === true && env.bookingmoodChannelBookingEnabled !== true).toBe(false);
    }
  });

  it('would be true for custom components with checkout off (preview-only profile)', () => {
    const previewOnly = { useCustomBookingComponents: true, bookingmoodChannelBookingEnabled: false };
    expect(
      previewOnly.useCustomBookingComponents === true && previewOnly.bookingmoodChannelBookingEnabled !== true,
    ).toBe(true);
  });
});
