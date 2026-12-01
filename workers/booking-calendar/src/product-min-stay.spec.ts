import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import {
  minNightsFromCalendarEntries,
  resetProductMinStayCacheForTests,
} from './product-min-stay';
import { minNightsForProductAtCheckIn } from './product-min-stay';
import { BookingmoodClient, HttpError } from './bookingmood-client';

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
      CABIN_CONFIG.minNights,
    );
    expect(min).toBe(3);
  });

  it('fails closed with 503 when product has no calendar entries', async () => {
    const client = {
      listProducts: vi.fn().mockResolvedValue([{ id: PRODUCT, price_calendar_entries: [] }]),
    } as unknown as BookingmoodClient;

    await expect(
      minNightsForProductAtCheckIn(client, {}, PRODUCT, '2026-07-01'),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining('minimum stay'),
    });
  });

  it('caches listProducts responses for a few minutes', async () => {
    const listProducts = vi.fn().mockResolvedValue([
      {
        id: PRODUCT,
        price_calendar_entries: [{ min_duration: 2, intervals: '{[2020-01-01,2032-01-01)}' }],
      },
    ]);
    const client = { listProducts } as unknown as BookingmoodClient;

    await minNightsForProductAtCheckIn(client, {}, PRODUCT, '2026-07-01');
    await minNightsForProductAtCheckIn(client, {}, PRODUCT, '2026-07-01');
    expect(listProducts).toHaveBeenCalledTimes(1);
  });

  it('maps upstream listProducts failures to 503', async () => {
    const client = {
      listProducts: vi.fn().mockRejectedValue(new HttpError(502, 'down')),
    } as unknown as BookingmoodClient;

    await expect(
      minNightsForProductAtCheckIn(client, {}, PRODUCT, '2026-07-01'),
    ).rejects.toMatchObject({ status: 503 });
  });
});