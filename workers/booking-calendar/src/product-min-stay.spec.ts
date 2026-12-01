import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BOOKINGMOOD_MIN_STAY_FLOOR,
  loadProductPriceCalendarEntries,
  minNightsFromCalendarEntries,
  resetProductMinStayCacheForTests,
} from './product-min-stay';
import { lookupProductMinStayAtCheckIn } from './product-min-stay';
import { BookingmoodClient } from './bookingmood-client';

const PRODUCT = '11111111-1111-4111-8111-111111111111';

describe('product-min-stay', () => {
  beforeEach(() => {
    resetProductMinStayCacheForTests();
  });

  it('reads min_duration from price_calendar_entries for matching interval', () => {
    const min = minNightsFromCalendarEntries(
      [
        { min_duration: 1, intervals: '{[2020-01-01,2026-01-01)}' },
        { min_duration: 3, intervals: '{[2026-01-01,2032-01-01)}' },
      ],
      '2026-07-01',
      BOOKINGMOOD_MIN_STAY_FLOOR,
    );
    expect(min).toBe(3);
  });

  it('uses the strictest season min_duration when check-in is outside all intervals', () => {
    const min = minNightsFromCalendarEntries(
      [
        { min_duration: 2, intervals: '{[2020-01-01,2025-01-01)}' },
        { min_duration: 7, intervals: '{[2027-01-01,2032-01-01)}' },
      ],
      '2025-06-01',
      BOOKINGMOOD_MIN_STAY_FLOOR,
    );
    expect(min).toBe(7);
  });

  it('keeps the 1-night floor when every calendar entry is below it in a gap', () => {
    const min = minNightsFromCalendarEntries(
      [
        { min_duration: 1, intervals: '{[2020-01-01,2025-01-01)}' },
        { min_duration: 1, intervals: '{[2027-01-01,2032-01-01)}' },
      ],
      '2025-06-01',
      BOOKINGMOOD_MIN_STAY_FLOOR,
    );
    expect(min).toBe(1);
  });

  it('uses max min_duration across all bounded entries in a gap', () => {
    const min = minNightsFromCalendarEntries(
      [
        { min_duration: 2, intervals: '{[2025-01-01,2025-03-01)}' },
        { min_duration: 5, intervals: '{[2025-07-01,2025-09-01)}' },
      ],
      '2025-05-01',
      1,
    );
    expect(min).toBe(5);
  });

  it('marks lookup unverified when product has no calendar entries', async () => {
    const client = {
      listProducts: vi.fn().mockResolvedValue([{ id: PRODUCT, price_calendar_entries: [] }]),
    } as unknown as BookingmoodClient;

    await expect(lookupProductMinStayAtCheckIn(client, PRODUCT, '2026-07-01')).resolves.toEqual({
      minNights: 1,
      verified: false,
    });
  });

  it('caches non-empty listProducts responses for a few minutes', async () => {
    const listProducts = vi.fn().mockResolvedValue([
      {
        id: PRODUCT,
        price_calendar_entries: [{ min_duration: 2, intervals: '{[2020-01-01,2032-01-01)}' }],
      },
    ]);
    const client = { listProducts } as unknown as BookingmoodClient;

    await lookupProductMinStayAtCheckIn(client, PRODUCT, '2026-07-01');
    await lookupProductMinStayAtCheckIn(client, PRODUCT, '2026-07-01');
    expect(listProducts).toHaveBeenCalledTimes(1);
  });

  it('does not cache empty product rows across lookups', async () => {
    const listProducts = vi.fn().mockResolvedValue([{ id: PRODUCT, price_calendar_entries: [] }]);
    const client = { listProducts } as unknown as BookingmoodClient;

    await lookupProductMinStayAtCheckIn(client, PRODUCT, '2026-07-01');
    await lookupProductMinStayAtCheckIn(client, PRODUCT, '2026-07-01');
    expect(listProducts).toHaveBeenCalledTimes(2);
  });

  it('retries listProducts on each load when entries stay empty', async () => {
    const listProducts = vi.fn().mockResolvedValue([{ id: PRODUCT, price_calendar_entries: [] }]);
    const client = { listProducts } as unknown as BookingmoodClient;

    await expect(loadProductPriceCalendarEntries(client, PRODUCT)).resolves.toEqual([]);
    await expect(loadProductPriceCalendarEntries(client, PRODUCT)).resolves.toEqual([]);
    expect(listProducts).toHaveBeenCalledTimes(2);
  });

  it('marks lookup unverified when listProducts fails', async () => {
    const client = {
      listProducts: vi.fn().mockRejectedValue(new Error('down')),
    } as unknown as BookingmoodClient;

    await expect(lookupProductMinStayAtCheckIn(client, PRODUCT, '2026-07-01')).resolves.toEqual({
      minNights: 1,
      verified: false,
    });
  });
});