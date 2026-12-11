import { describe, expect, it } from 'vitest';

import { environment as bookingTestWorker } from './environment.booking-test-worker';
import { environment as bookingWorker } from './environment.booking-worker';
import { environment as prod } from './environment.prod';
import { environment as siteWorker } from './environment.site-worker';

/**
 * Per-environment booking flag matrix (see docs/bookingmood/PER-ENV-BOOKING-FLAGS.md).
 * Changing a row here is the deliberate, reviewable act of switching an environment.
 */
describe('per-environment booking flags', () => {
  it('keeps custom components and channel checkout off on production-facing builds', () => {
    for (const env of [prod, siteWorker, bookingWorker]) {
      expect(env.useCustomBookingComponents).toBe(false);
      expect(env.bookingmoodChannelBookingEnabled).toBe(false);
    }
  });

  it('enables custom components and channel checkout only on the isolated test Worker environment file', () => {
    expect(bookingTestWorker.useCustomBookingComponents).toBe(true);
    expect(bookingTestWorker.bookingmoodChannelBookingEnabled).toBe(true);
  });

  it('never enables channel checkout without the custom components that drive it', () => {
    for (const env of [prod, siteWorker, bookingWorker, bookingTestWorker]) {
      if (env.bookingmoodChannelBookingEnabled) {
        expect(env.useCustomBookingComponents).toBe(true);
      }
    }
  });

  it('offers the pet fee option on the isolated test Worker only; production and the other builds keep it hidden', () => {
    expect(bookingTestWorker.bookingmoodPetServiceId).toBe('138644ec-4a33-45e1-a33f-4a2d9ffeb9f8');
    for (const env of [prod, siteWorker, bookingWorker]) {
      expect(env.bookingmoodPetServiceId).toBe('');
    }
  });
});
