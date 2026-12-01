import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  assertAdultsAllowed,
  assertAdultsCount,
  MAX_GUESTS,
  resetGuestCapacityCacheForTests,
  resolveMaxAdults,
} from './guest-adults';
import { BookingmoodClient } from './bookingmood-client';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CAPACITY = 'f8558449-6548-4559-8f5d-31448942969d';

function capacityListProductsMock(max: number) {
  return vi.fn().mockResolvedValue([
    {
      id: PRODUCT,
      capacity: { [CAPACITY]: { min: 1, max } },
    },
  ]);
}

describe('guest-adults', () => {
  beforeEach(() => {
    resetGuestCapacityCacheForTests();
  });

  it('rejects non-integer adults and string values (no coercion)', () => {
    expect(() => assertAdultsCount(2.5, MAX_GUESTS)).toThrow(/whole number/);
    expect(() => assertAdultsCount('3', MAX_GUESTS)).toThrow(/whole number/);
  });

  it('rejects 0 and values above the max', () => {
    expect(() => assertAdultsCount(0, MAX_GUESTS)).toThrow(/whole number/);
    expect(() => assertAdultsCount(5, MAX_GUESTS)).toThrow(/whole number/);
  });

  it('allows 1 through MAX_GUESTS', () => {
    for (let n = 1; n <= MAX_GUESTS; n += 1) {
      expect(() => assertAdultsCount(n, MAX_GUESTS)).not.toThrow();
    }
  });

  it('reads capacity max from Bookingmood products when configured', async () => {
    const client = {
      listProducts: capacityListProductsMock(4),
    } as unknown as BookingmoodClient;

    const max = await resolveMaxAdults(client, {
      ASSETS: {} as Fetcher,
      BOOKINGMOOD_API_KEY: 'test',
      BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
    });

    expect(max).toBe(4);
  });

  it('falls back to MAX_GUESTS when capacity is missing on products', async () => {
    const client = {
      listProducts: vi.fn().mockResolvedValue([{ id: PRODUCT, capacity: {} }]),
    } as unknown as BookingmoodClient;

    const max = await resolveMaxAdults(client, {
      ASSETS: {} as Fetcher,
      BOOKINGMOOD_API_KEY: 'test',
      BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
    });

    expect(max).toBe(MAX_GUESTS);
  });

  it('assertAdultsAllowed rejects out-of-range adults without Bookingmood calls', async () => {
    const listProducts = capacityListProductsMock(4);
    const client = { listProducts } as unknown as BookingmoodClient;
    const env = {
      ASSETS: {} as Fetcher,
      BOOKINGMOOD_API_KEY: 'test',
      BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
    };

    await expect(assertAdultsAllowed(5, client, env)).rejects.toMatchObject({ status: 400 });
    expect(listProducts).not.toHaveBeenCalled();

    listProducts.mockClear();
    await expect(assertAdultsAllowed(3, client, env)).resolves.toBe(3);
    expect(listProducts).toHaveBeenCalled();
  });
});