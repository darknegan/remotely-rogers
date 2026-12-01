import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildAvailabilityResponse } from './availability';
import type { BookingmoodClient } from './bookingmood-client';

import { resetCapacityGroupCacheForTests } from './bookingmood-occupancy';
import { resetGuestCapacityCacheForTests } from './guest-adults';
import { resetProductMinStayCacheForTests } from './product-min-stay';
import { listProductsMinStayMock } from './test-min-stay-mocks';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CAPACITY = 'f8558449-6548-4559-8f5d-31448942969d';

describe('buildAvailabilityResponse', () => {
  beforeEach(() => {
    resetCapacityGroupCacheForTests();
    resetProductMinStayCacheForTests();
    resetGuestCapacityCacheForTests();
  });

  it.each([
    ['zero guests', 0],
    ['too many guests', 5],
    ['non-integer guests', 2.5],
  ] as const)('rejects availability when adults is %s', async (_label, adults) => {
    const client = {
      listProducts: vi.fn(),
      getAvailability: vi.fn(),
      search: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      buildAvailabilityResponse(
        { arrival: '2026-07-01', departure: '2026-07-03', adults },
        client,
        {
          ASSETS: {} as Fetcher,
          BOOKINGMOOD_API_KEY: 'test',
          BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        },
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(client.listProducts).not.toHaveBeenCalled();
    expect(client.getAvailability).not.toHaveBeenCalled();
    expect(client.search).not.toHaveBeenCalled();
  });

  it('rejects string adults and missing adults without upstream calls', async () => {
    const client = {
      listProducts: vi.fn(),
      getAvailability: vi.fn(),
      search: vi.fn(),
    } as unknown as BookingmoodClient;
    const env = {
      ASSETS: {} as Fetcher,
      BOOKINGMOOD_API_KEY: 'test',
      BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
    };

    await expect(
      buildAvailabilityResponse(
        { arrival: '2026-07-01', departure: '2026-07-03', adults: '3' as unknown as number },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      buildAvailabilityResponse(
        { arrival: '2026-07-01', departure: '2026-07-03', adults: undefined as unknown as number },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(client.getAvailability).not.toHaveBeenCalled();
  });

  it('allows adults between 1 and 4 before upstream availability calls', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-07-01', end: '2026-07-05', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
    } as unknown as BookingmoodClient;

    await buildAvailabilityResponse(
      { arrival: '2026-07-01', departure: '2026-07-03', adults: 4 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
      },
      'https://example.com',
    );

    expect(client.getAvailability).toHaveBeenCalled();
  });

  it('allows a 1-night stay when Bookingmood min_duration is 1', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, 1),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-07-01', end: '2026-07-02', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-07-01', departure: '2026-07-02', adults: 2 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
      },
      'https://example.com',
    );

    expect(result.minStayVerified).toBe(true);
    expect(client.getAvailability).toHaveBeenCalled();
  });

  it('returns minStayVerified false when min-stay lookup is unavailable', async () => {
    const client = {
      listProducts: vi.fn().mockRejectedValue(new Error('down')),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-07-01', end: '2026-07-05', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-07-01', departure: '2026-07-02', adults: 2 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
      },
      'https://example.com',
    );

    expect(result.minStayVerified).toBe(false);
    expect(client.getAvailability).toHaveBeenCalled();
  });

  it('rejects quote requests below Bookingmood minimum stay', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, 2),
      getAvailability: vi.fn(),
      search: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      buildAvailabilityResponse(
        { arrival: '2026-07-01', departure: '2026-07-02', adults: 2 },
        client,
        {
          ASSETS: {} as Fetcher,
          BOOKINGMOOD_API_KEY: 'test',
          BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        },
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(client.getAvailability).not.toHaveBeenCalled();
    expect(client.search).not.toHaveBeenCalled();
  });

  it('marks cabins unavailable on provider errors (never falsely available)', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
      getAvailability: vi.fn().mockRejectedValue(new Error('upstream down')),
      search: vi.fn(),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-07-01', departure: '2026-07-03', adults: 2 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      },
      'https://example.com',
    );

    expect(result.cabins.find((c) => c.cabinId === 1)?.available).toBe(false);
    expect(result.cabins.find((c) => c.cabinId === 1)?.availabilityState).toBe('error');
    expect(client.search).not.toHaveBeenCalled();
  });

  it('spreads search stay price across per-night dayRates', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-07-01', end: '2026-07-03', status: 'available' },
          ],
        },
      ]),
      search: vi.fn().mockResolvedValue([
        {
          productId: PRODUCT,
          match: true,
          availability: 'available',
          occupancyMatches: true,
          optionsMatch: true,
          price: { min: 26_400, max: 26_400 },
        },
      ]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-07-01', departure: '2026-07-03', adults: 2 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
      },
      'https://example.com',
    );

    const cabin = result.cabins.find((c) => c.cabinId === 1)!;
    expect(cabin.nightlyRate).toBe(132);
    expect(cabin.totalPrice).toBe(264);
    expect(cabin.dayRates['2026-07-01']?.price).toBe(132);
    expect(cabin.dayRates['2026-07-02']?.price).toBe(132);
    expect(cabin.dayRates['2026-07-01']?.minStay).toBe(CABIN_CONFIG.minNights);
    expect(cabin.minNights).toBe(CABIN_CONFIG.minNights);
    expect(client.search).toHaveBeenCalledWith(
      expect.objectContaining({
        occupancy: {},
      }),
    );
    expect(client.cartValidate).not.toHaveBeenCalled();
  });

  it('falls back to cart-validate when search returns no price', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-12-07', end: '2026-12-10', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([
        {
          productId: PRODUCT,
          match: true,
          availability: 'available',
          occupancyMatches: true,
          optionsMatch: true,
          price: null,
        },
      ]),
      listCapacityGroups: vi.fn().mockResolvedValue([{ id: CAPACITY }]),
      cartValidate: vi.fn().mockResolvedValue([
        {
          id: 'quote-1',
          valid: true,
          availabilityMatch: true,
          occupancyMatch: true,
          price: { currency: 'USD', subtotal: 26_400, tax: 0, total: 26_400, deposit: 0 },
        },
      ]),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-12-07', departure: '2026-12-09', adults: 2 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
      },
      'https://example.com',
    );

    const cabin = result.cabins.find((c) => c.cabinId === 1)!;
    expect(cabin.nightlyRate).toBe(132);
    expect(cabin.totalPrice).toBe(264);
    expect(client.cartValidate).toHaveBeenCalledWith(
      expect.objectContaining({
        items: expect.arrayContaining([
          expect.objectContaining({
            occupancy: { [CAPACITY]: 2 },
          }),
        ]),
      }),
    );
  });

  it('uses cart occupancy on validate even when search sends an empty occupancy map', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-12-07', end: '2026-12-10', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn().mockResolvedValue([{ id: CAPACITY }]),
      cartValidate: vi.fn().mockResolvedValue([
        {
          id: 'quote-1',
          valid: true,
          availabilityMatch: true,
          occupancyMatch: true,
          price: { currency: 'USD', subtotal: 26_400, tax: 0, total: 26_400, deposit: 0 },
        },
      ]),
    } as unknown as BookingmoodClient;

    await buildAvailabilityResponse(
      { arrival: '2026-12-07', departure: '2026-12-09', adults: 2 },
      client,
      {
        ASSETS: {} as Fetcher,
        BOOKINGMOOD_API_KEY: 'test',
        BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
        BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
      },
      'https://example.com',
    );

    expect(client.search).toHaveBeenCalledWith(expect.objectContaining({ occupancy: {} }));
    expect(client.cartValidate).toHaveBeenCalled();
  });
});
