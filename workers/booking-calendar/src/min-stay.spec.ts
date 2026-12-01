import { describe, expect, it, vi } from 'vitest';

import { assertMinimumStay, minNightsForCabinAtCheckIn, nightsBetween } from './min-stay';
import { BOOKINGMOOD_MIN_STAY_FLOOR } from './product-min-stay';
import { HttpError } from './bookingmood-client';
import type { BookingmoodClient } from './bookingmood-client';

describe('min-stay', () => {
  it('counts nights between date keys', () => {
    expect(nightsBetween('2026-12-14', '2026-12-16')).toBe(2);
  });

  it('rejects stays below the minimum', () => {
    expect(() => assertMinimumStay('2026-12-14', '2026-12-15', 2)).toThrow(HttpError);
    try {
      assertMinimumStay('2026-12-14', '2026-12-15', 2, 'Black Gum');
    } catch (error) {
      expect(error).toMatchObject({ status: 400, message: expect.stringContaining('Black Gum') });
    }
  });

  it('returns the site floor for an unmapped cabin without calling Bookingmood', async () => {
    const listProducts = vi.fn();
    const client = { listProducts } as unknown as BookingmoodClient;

    const min = await minNightsForCabinAtCheckIn(client, {}, 99, '2026-07-01');

    expect(min).toEqual({ minNights: BOOKINGMOOD_MIN_STAY_FLOOR, verified: false });
    expect(listProducts).not.toHaveBeenCalled();
  });
});