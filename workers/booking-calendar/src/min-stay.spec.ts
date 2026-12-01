import { describe, expect, it, vi } from 'vitest';

import { assertMinimumStay, nightsBetween } from './min-stay';
import { HttpError } from './bookingmood-client';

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
});