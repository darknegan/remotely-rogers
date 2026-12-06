import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PENDING_BOOKING_EXPIRY_GRACE_MS,
  PENDING_BOOKING_MAX_AGE_MS,
  PENDING_BOOKING_STORAGE_KEY,
  PendingChannelBooking,
  UNCONFIRMED_ATTEMPT_COOLDOWN_MS,
  clearPendingBooking,
  clearUnconfirmedAttempt,
  loadPendingBooking,
  loadUnconfirmedAttempt,
  normalizeExpiryMs,
  savePendingBooking,
  saveUnconfirmedAttempt,
} from './booking-channel-pending-booking.store';

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

function record(overrides: Partial<PendingChannelBooking> = {}): PendingChannelBooking {
  return {
    channelId: 'ch-1',
    bookingId: 'b-1',
    reference: '260010',
    expiresAt: NOW + 60_000,
    cartKey: 'cart#abc',
    secret: 'secret-1',
    createdAt: NOW,
    ...overrides,
  };
}

describe('pending channel booking store', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('round-trips an in-progress booking for the same channel', () => {
    savePendingBooking(record());
    expect(loadPendingBooking('ch-1', NOW)).toEqual(record());
  });

  it('returns null and wipes the record for a different channel', () => {
    savePendingBooking(record());
    expect(loadPendingBooking('ch-2', NOW)).toBeNull();
    expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
  });

  it('expires after the expiry timestamp plus the skew grace, and wipes the secret', () => {
    savePendingBooking(record({ expiresAt: NOW }));
    expect(loadPendingBooking('ch-1', NOW + PENDING_BOOKING_EXPIRY_GRACE_MS)).not.toBeNull();
    expect(loadPendingBooking('ch-1', NOW + PENDING_BOOKING_EXPIRY_GRACE_MS + 1)).toBeNull();
    expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
  });

  it('caps the age of a booking that has no expiry', () => {
    savePendingBooking(record({ expiresAt: null }));
    expect(loadPendingBooking('ch-1', NOW + PENDING_BOOKING_MAX_AGE_MS)).not.toBeNull();
    expect(loadPendingBooking('ch-1', NOW + PENDING_BOOKING_MAX_AGE_MS + 1)).toBeNull();
  });

  it('clearPendingBooking removes the secret from storage', () => {
    savePendingBooking(record());
    clearPendingBooking();
    expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
    expect(loadPendingBooking('ch-1', NOW)).toBeNull();
  });

  it('treats malformed or incomplete records as absent', () => {
    for (const raw of [
      '{',
      '[]',
      '"x"',
      JSON.stringify({ bookingId: 'b' }),
      JSON.stringify({ ...record(), bookingId: '' }),
    ]) {
      sessionStorage.setItem(PENDING_BOOKING_STORAGE_KEY, raw);
      expect(loadPendingBooking('ch-1', NOW)).toBeNull();
    }
  });

  it('survives unavailable storage without throwing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => savePendingBooking(record())).not.toThrow();
    expect(loadPendingBooking('ch-1', NOW)).toBeNull();
  });

  it('normalizes expiry given in seconds or milliseconds', () => {
    expect(normalizeExpiryMs(1_800_000_000)).toBe(1_800_000_000_000);
    expect(normalizeExpiryMs(1_800_000_000_000)).toBe(1_800_000_000_000);
    expect(normalizeExpiryMs(null)).toBeNull();
    expect(normalizeExpiryMs(0)).toBeNull();
    expect(normalizeExpiryMs(Number.NaN)).toBeNull();
  });

  describe('unconfirmed checkout attempt', () => {
    it('applies only to the same cart inside the cooldown', () => {
      saveUnconfirmedAttempt({ channelId: 'ch-1', cartKey: 'k', at: NOW });
      expect(loadUnconfirmedAttempt('ch-1', 'k', NOW + 1_000)).not.toBeNull();
      expect(loadUnconfirmedAttempt('ch-1', 'other', NOW + 1_000)).toBeNull();
      expect(loadUnconfirmedAttempt('ch-2', 'k', NOW + 1_000)).toBeNull();
      expect(loadUnconfirmedAttempt('ch-1', 'k', NOW + UNCONFIRMED_ATTEMPT_COOLDOWN_MS)).toBeNull();
    });

    it('can be cleared', () => {
      saveUnconfirmedAttempt({ channelId: 'ch-1', cartKey: 'k', at: NOW });
      clearUnconfirmedAttempt();
      expect(loadUnconfirmedAttempt('ch-1', 'k', NOW)).toBeNull();
    });
  });
});
