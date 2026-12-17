import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildAvailabilityResponse, isCabinRangeAvailable } from './availability';
import type { BookingWorkerEnv } from './booking-config';
import type { BookingmoodClient } from './bookingmood-client';

import { resetCapacityGroupCacheForTests } from './bookingmood-occupancy';
import { resetGuestCapacityCacheForTests } from './guest-adults';
import { PRODUCT_MIN_STAY_SELECT, resetProductMinStayCacheForTests } from './product-min-stay';
import { listProductsMinStayMock } from './test-min-stay-mocks';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CAPACITY = 'f8558449-6548-4559-8f5d-31448942969d';

function env(overrides: Record<string, unknown> = {}): BookingWorkerEnv {
  return {
    ASSETS: {} as Fetcher,
    BOOKINGMOOD_API_KEY: 'test',
    BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
    ...overrides,
  } as BookingWorkerEnv;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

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
      env(),
      'https://example.com',
    );

    expect(result.cabins.find((c) => c.cabinId === 1)?.available).toBe(false);
    expect(result.cabins.find((c) => c.cabinId === 1)?.availabilityState).toBe('error');
    expect(client.search).not.toHaveBeenCalled();
  });

  it('syncs imported iCal feeds and does not call Airbnb', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Airbnb must not be called');
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = {
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-11-01T00:00', end: '2026-11-13T00:00', status: 'available' },
            { start: '2026-11-13T00:00', end: '2026-11-16T00:00', status: 'booked' },
            { start: '2026-11-16T00:00', end: '2026-12-01T00:00', status: 'available' },
          ],
        },
      ]),
      search: vi.fn().mockResolvedValue([
        { productId: PRODUCT, price: { min: 20000, max: 20000 } },
      ]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      client,
      env({
        AIRBNB_PREVIEW_ENABLED: 'true',
        AIRBNB_LISTING_MAP: JSON.stringify({ 1: '1522512039110168394' }),
        AIRBNB_WEB_API_KEY: 'stale-key',
      }),
      'https://example.com',
    );

    expect(client.getAvailability).toHaveBeenCalledWith({
      productIds: [PRODUCT],
      performSync: true,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const blackGum = result.cabins.find((cabin) => cabin.cabinId === 1)!;
    expect(blackGum.availabilityState).toBe('ok');
    expect(blackGum.days['2026-11-09']).toBe('available');
    expect(blackGum.days['2026-11-13']).toBe('booked');
    expect(blackGum.available).toBe(true);
    expect(blackGum.totalPrice).toBe(200);
    expect(blackGum.nightlyRate).toBeCloseTo(200 / 3);

    const dogwood = result.cabins.find((cabin) => cabin.cabinId === 2)!;
    expect(dogwood.available).toBe(false);
    expect(dogwood.availabilityState).toBe('unconfigured');
  });

  it('keeps checkout enabled when stale Airbnb preview env is still present', async () => {
    const client = {
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-11-09T00:00', end: '2026-11-12T00:00', status: 'available' },
          ],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      client,
      env({
        BOOKING_STATE: {} as KVNamespace,
        BOOKING_COORDINATOR: {} as DurableObjectNamespace,
        BOOKINGMOOD_CAPACITY_GROUP_ID: '22222222-2222-4222-8222-222222222222',
        BOOKINGMOOD_FORM_SERVICES: JSON.stringify({
          name: PRODUCT,
          email: '33333333-3333-4333-8333-333333333333',
        }),
        BOOKINGMOOD_BOOKING_ENABLED: 'true',
        AIRBNB_PREVIEW_ENABLED: 'true',
      }),
      'https://example.com',
    );

    expect(result.bookingEnabled).toBe(true);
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

  it('reports the minimum stay for each night\'s own arrival, not the first arrival', async () => {
    const client = {
      listProducts: vi.fn().mockResolvedValue([
        {
          id: PRODUCT,
          price_calendar_entries: [
            { min_duration: 2, intervals: '{[2026-07-01,2026-07-03)}' },
            { min_duration: 4, intervals: '{[2026-07-03,2026-07-10)}' },
          ],
        },
      ]),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-07-01', end: '2026-07-06', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-07-01', departure: '2026-07-06', adults: 2 },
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
    // The quote's own minimum is for its arrival (Jul 1) ...
    expect(cabin.minNights).toBe(2);
    expect(cabin.dayRates['2026-07-01']?.minStay).toBe(2);
    expect(cabin.dayRates['2026-07-02']?.minStay).toBe(2);
    // ... and a check-in in the next season carries that season's rule.
    expect(cabin.dayRates['2026-07-03']?.minStay).toBe(4);
    expect(cabin.dayRates['2026-07-05']?.minStay).toBe(4);
  });

  it('keeps each night\'s minimum stay when the price comes from the cart-validate fallback', async () => {
    const client = {
      listProducts: vi.fn().mockResolvedValue([
        {
          id: PRODUCT,
          price_calendar_entries: [
            { min_duration: 2, intervals: '{[2026-12-07,2026-12-08)}' },
            { min_duration: 4, intervals: '{[2026-12-08,2027-01-10)}' },
          ],
        },
      ]),
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-12-07', end: '2026-12-12', status: 'available' }],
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
          price: { currency: 'USD', subtotal: 52_800, tax: 0, total: 52_800, deposit: 0 },
        },
      ]),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-12-07', departure: '2026-12-11', adults: 2 },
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
    expect(client.cartValidate).toHaveBeenCalled();
    // Priced by the fallback ...
    expect(cabin.nightlyRate).toBe(132);
    expect(cabin.dayRates['2026-12-07']?.price).toBe(132);
    expect(cabin.dayRates['2026-12-10']?.price).toBe(132);
    // ... and every night still carries the rule for its own check-in.
    expect(cabin.dayRates['2026-12-07']?.minStay).toBe(2);
    expect(cabin.dayRates['2026-12-08']?.minStay).toBe(4);
    expect(cabin.dayRates['2026-12-10']?.minStay).toBe(4);
  });

  describe('Bookingmood product reads for minimum stay', () => {
    const THREE_PRODUCTS = {
      1: PRODUCT,
      2: '22222222-2222-4222-8222-222222222222',
      3: '33333333-3333-4333-8333-333333333333',
    };

    function clientWith(minStayRead: () => Promise<unknown[]>) {
      const listProducts = vi.fn(async (select: string) =>
        select === PRODUCT_MIN_STAY_SELECT ? minStayRead() : [],
      );
      const client = {
        listProducts,
        getAvailability: vi.fn().mockResolvedValue([]),
        search: vi.fn().mockResolvedValue([]),
        listCapacityGroups: vi.fn().mockResolvedValue([{ id: CAPACITY }]),
        cartValidate: vi.fn().mockResolvedValue([]),
      } as unknown as BookingmoodClient;
      const minStayReads = () =>
        listProducts.mock.calls.filter(([select]) => select === PRODUCT_MIN_STAY_SELECT).length;
      return { client, minStayReads };
    }

    const quote = (client: BookingmoodClient) =>
      buildAvailabilityResponse(
        { arrival: '2026-07-01', departure: '2026-07-04', adults: 2 },
        client,
        {
          ASSETS: {} as Fetcher,
          BOOKINGMOOD_API_KEY: 'test',
          BOOKINGMOOD_PRODUCT_MAP: JSON.stringify(THREE_PRODUCTS),
          BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
        },
        'https://example.com',
      );

    it('makes no more reads than before per-night rules when entries are empty (the live state)', async () => {
      const { client, minStayReads } = clientWith(async () => []);

      await quote(client);

      // Empty entries are not cached (so checkout keeps retrying), which costs two reads per cabin:
      // the quote-level minimum and the per-cabin rule. Per-night rules must reuse the latter.
      expect(minStayReads()).toBe(6);
    });

    it('makes no more reads than before per-night rules when the read fails', async () => {
      const { client, minStayReads } = clientWith(async () => {
        throw new Error('429');
      });
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await quote(client);

      expect(minStayReads()).toBe(6);
    });

    it('reads each product once when it has entries, however many nights', async () => {
      const entries = [{ min_duration: 2, intervals: '{[2020-01-01,2032-01-01)}' }];
      const { client, minStayReads } = clientWith(async () => [
        { id: PRODUCT, price_calendar_entries: entries },
        { id: THREE_PRODUCTS[2], price_calendar_entries: entries },
        { id: THREE_PRODUCTS[3], price_calendar_entries: entries },
      ]);

      await quote(client);

      expect(minStayReads()).toBe(3);
    });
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

  it('marks a stay unavailable when imported booked nights fall inside the search window', async () => {
    const client = {
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-11-12T00:00', end: '2026-11-13T00:00', status: 'available' },
            { start: '2026-11-13T00:00', end: '2026-11-16T00:00', status: 'booked' },
            { start: '2026-11-16T00:00', end: '2026-11-18T00:00', status: 'available' },
          ],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-13', departure: '2026-11-16', adults: 2 },
      client,
      env(),
      'https://example.com',
    );

    const blackGum = result.cabins.find((cabin) => cabin.cabinId === 1)!;
    expect(blackGum.days['2026-11-13']).toBe('booked');
    expect(blackGum.days['2026-11-14']).toBe('booked');
    expect(blackGum.days['2026-11-15']).toBe('booked');
    expect(blackGum.available).toBe(false);
    expect(client.getAvailability).toHaveBeenCalledWith({
      productIds: [PRODUCT],
      performSync: true,
    });
  });
});

describe('isCabinRangeAvailable', () => {
  it('refreshes the iCal feed and rejects a stay that covers a booked night', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Airbnb must not be called');
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = {
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-11-13T00:00', end: '2026-11-16T00:00', status: 'booked' },
          ],
        },
      ]),
    } as unknown as BookingmoodClient;

    const open = await isCabinRangeAvailable(
      client,
      env({
        AIRBNB_PREVIEW_ENABLED: 'true',
        AIRBNB_LISTING_MAP: JSON.stringify({ 1: '1522512039110168394' }),
        AIRBNB_WEB_API_KEY: 'stale-key',
      }),
      1,
      '2026-11-13',
      '2026-11-16',
    );

    expect(open).toBe(false);
    expect(client.getAvailability).toHaveBeenCalledWith({
      productIds: [PRODUCT],
      performSync: true,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses the range when performSync fails instead of throwing', async () => {
    const client = {
      getAvailability: vi.fn().mockRejectedValue(new Error('ical sync failed')),
    } as unknown as BookingmoodClient;

    const open = await isCabinRangeAvailable(
      client,
      env(),
      1,
      '2026-11-13',
      '2026-11-16',
    );

    expect(open).toBe(false);
    expect(client.getAvailability).toHaveBeenCalledWith({
      productIds: [PRODUCT],
      performSync: true,
    });
  });
});