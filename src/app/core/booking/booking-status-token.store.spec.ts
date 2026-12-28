import { afterEach, describe, expect, it } from 'vitest';

import {
  clearBookingStatusToken,
  loadBookingStatusToken,
  saveBookingStatusToken,
} from './booking-status-token.store';

describe('booking-status-token store', () => {
  afterEach(() => {
    clearBookingStatusToken('REF-1');
  });

  it('persists and loads tokens by reference without using the URL', () => {
    saveBookingStatusToken('REF-1', 'secret-token');
    expect(loadBookingStatusToken('REF-1')).toBe('secret-token');
    expect(loadBookingStatusToken('REF-2')).toBeNull();
  });
});