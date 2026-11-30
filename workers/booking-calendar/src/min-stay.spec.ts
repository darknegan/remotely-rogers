import { describe, expect, it } from 'vitest';

import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { assertMinimumStay, minNightsForCabin, nightsBetween } from './min-stay';
import { HttpError } from './bookingmood-client';

describe('min-stay', () => {
  it('counts nights between date keys', () => {
    expect(nightsBetween('2026-12-14', '2026-12-16')).toBe(2);
  });

  it('uses cabin config default minimum nights', () => {
    expect(minNightsForCabin({}, 1)).toBe(CABIN_CONFIG.minNights);
  });

  it('honors per-cabin overrides from env json', () => {
    expect(
      minNightsForCabin({ BOOKINGMOOD_PRODUCT_MIN_NIGHTS: JSON.stringify({ 1: 3 }) }, 1),
    ).toBe(3);
  });

  it('rejects stays below the minimum', () => {
    expect(() => assertMinimumStay('2026-12-14', '2026-12-15', 2)).toThrow(HttpError);
    try {
      assertMinimumStay('2026-12-14', '2026-12-15', 2, 'Black Gum');
    } catch (error) {
      expect(error).toMatchObject({ status: 400, message: expect.stringContaining('Black Gum') });
    }
  });
});