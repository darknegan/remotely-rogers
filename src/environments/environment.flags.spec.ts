import { describe, expect, it } from 'vitest';

import {
  DEV_BOOKINGMOOD_CHANNEL_ID,
  PRODUCTION_EMBED_CHANNEL_ID,
  isBookingmoodChannelAllowed,
} from '../app/core/booking/channel/bookingmood-channel-allowlist';
import { environment as bookingTestWorker } from './environment.booking-test-worker';
import { environment as bookingWorker } from './environment.booking-worker';
import { environment as prod } from './environment.prod';
import { environment as siteWorker } from './environment.site-worker';

/**
 * Per-environment booking flag matrix (see docs/bookingmood/PER-ENV-BOOKING-FLAGS.md).
 * Changing a row here is the deliberate, reviewable act of switching an environment.
 */
describe('per-environment booking flags', () => {
  it('keeps custom components and channel checkout off on dev, default prod and site builds', () => {
    for (const env of [prod, siteWorker]) {
      expect(env.useCustomBookingComponents).toBe(false);
      expect(env.bookingmoodChannelBookingEnabled).toBe(false);
    }
  });

  it('runs the custom flow with live channel checkout on the production booking Worker', () => {
    expect(bookingWorker.useCustomBookingComponents).toBe(true);
    expect(bookingWorker.bookingmoodChannelBookingEnabled).toBe(true);
  });

  it('keeps the isolated test Worker checkout off in its Angular profile until supervised runs enable it', () => {
    expect(bookingTestWorker.useCustomBookingComponents).toBe(true);
    expect(bookingTestWorker.bookingmoodChannelBookingEnabled).toBe(false);
  });

  it('uses the allowlisted dev channel for the custom flow, never the stock embed channel', () => {
    for (const env of [bookingWorker, bookingTestWorker]) {
      expect(env.bookingmoodChannelId).toBe(DEV_BOOKINGMOOD_CHANNEL_ID);
      expect(isBookingmoodChannelAllowed(env.bookingmoodChannelId)).toBe(true);
      expect(env.bookingmoodChannelId).not.toBe(PRODUCTION_EMBED_CHANNEL_ID);
    }
  });

  it('never enables channel checkout without the custom components that drive it', () => {
    for (const env of [prod, siteWorker, bookingWorker, bookingTestWorker]) {
      if (env.bookingmoodChannelBookingEnabled) {
        expect(env.useCustomBookingComponents).toBe(true);
      }
    }
  });

  it('offers the pet fee option on both booking Workers; default prod and site builds keep it hidden', () => {
    const petServiceId = '138644ec-4a33-45e1-a33f-4a2d9ffeb9f8';
    for (const env of [bookingWorker, bookingTestWorker]) {
      expect(env.bookingmoodPetServiceId).toBe(petServiceId);
    }
    for (const env of [prod, siteWorker]) {
      expect(env.bookingmoodPetServiceId).toBe('');
    }
  });
});
