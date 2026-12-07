import { describe, expect, it } from 'vitest';

import { CabinAvailability } from '../models/booking.models';
import { parseDateKey } from '../utils/date-utils';
import { minStayAtArrival } from './min-stay-at-arrival';

function quote(extra: Partial<CabinAvailability>): CabinAvailability {
  return {
    cabinId: 1,
    nightlyRate: 120,
    totalPrice: 0,
    currency: 'USD',
    available: true,
    days: {},
    dayRates: {},
    cleaningFee: 0,
    ...extra,
  };
}

describe('minStayAtArrival', () => {
  it('prefers the rule for the arrival night over the quote-level minimum', () => {
    const q = quote({
      minNights: 2,
      dayRates: {
        '2026-12-10': { price: 120, minStay: 2 },
        '2026-12-16': { price: 120, minStay: 4 },
      },
    });
    expect(minStayAtArrival(q, parseDateKey('2026-12-10'))).toBe(2);
    expect(minStayAtArrival(q, parseDateKey('2026-12-16'))).toBe(4);
  });

  it('falls back to the quote-level minimum, then to one night', () => {
    expect(minStayAtArrival(quote({ minNights: 3 }), parseDateKey('2026-12-16'))).toBe(3);
    expect(minStayAtArrival(quote({}), parseDateKey('2026-12-16'))).toBe(1);
    expect(minStayAtArrival(undefined, parseDateKey('2026-12-16'))).toBe(1);
  });

  it('ignores a zero or missing night rule', () => {
    const q = quote({ minNights: 3, dayRates: { '2026-12-16': { price: 120, minStay: 0 } } });
    expect(minStayAtArrival(q, parseDateKey('2026-12-16'))).toBe(3);
  });
});
