import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GroupCheckoutRequest } from '../../../src/app/core/models/booking.models';
import type { BookingWorkerEnv } from './booking-config';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CAPACITY = '22222222-2222-4222-8222-222222222222';
const SERVICE = '33333333-3333-4333-8333-333333333333';

const SIX_MAP_PRODUCT_IDS = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
  '55555555-5555-4555-8555-555555555555',
  '66666666-6666-4666-8666-666666666666',
];

function sixCabinProductMap(): string {
  return JSON.stringify(
    Object.fromEntries(SIX_MAP_PRODUCT_IDS.map((id, index) => [String(index + 1), id])),
  );
}

const providerClient = {
  getAvailability: vi.fn(),
  search: vi.fn(),
  cartValidate: vi.fn(),
  cartCheckout: vi.fn(),
  listProducts: vi.fn(),
};

vi.mock('./booking-coordinator', () => ({
  claimCheckoutIdempotency: vi.fn(),
  completeCheckoutIdempotency: vi.fn(),
  releaseCheckoutIdempotency: vi.fn(),
  indeterminateCheckoutIdempotency: vi.fn(),
}));

vi.mock('./booking-status-coordinator', () => ({
  getPublicBookingStatusFromCoordinator: vi.fn(),
  seedPublicBookingStatus: vi.fn(),
}));

vi.mock('./booking-reference-map', () => ({
  seedBookingIdReferenceMapping: vi.fn(),
}));

vi.mock('./bookingmood-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./bookingmood-client')>();
  return {
    ...actual,
    requireBookingmoodClient: vi.fn(() => providerClient),
  };
});

import worker from './index';
import { claimCheckoutIdempotency } from './booking-coordinator';
import { resetProductMinStayCacheForTests } from './product-min-stay';
import { resetGuestCapacityCacheForTests } from './guest-adults';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';

function mockBookingStateKv(): KVNamespace {
  const counts = new Map<string, string>();
  return {
    get: vi.fn(async (key: string) => counts.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      counts.set(key, value);
    }),
  } as unknown as KVNamespace;
}

function writeReadyEnv(flag: string | undefined): BookingWorkerEnv {
  return {
    ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
    BOOKING_STATE: mockBookingStateKv(),
    BOOKING_COORDINATOR: {} as DurableObjectNamespace,
    BOOKINGMOOD_API_KEY: 'test-key',
    BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT, 2: PRODUCT }),
    BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
    BOOKINGMOOD_FORM_SERVICES: JSON.stringify({
      firstName: SERVICE,
      lastName: SERVICE,
      email: SERVICE,
    }),
    BOOKINGMOOD_BOOKING_ENABLED: flag,
  };
}

const singleCheckout: GroupCheckoutRequest = {
  guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
  adults: 2,
  cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
};

const groupCheckout: GroupCheckoutRequest = {
  guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
  adults: 2,
  cabins: [
    { cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' },
    { cabinId: 2, arrival: '2026-07-05', departure: '2026-07-07' },
  ],
};

async function postCheckout(env: BookingWorkerEnv, body: GroupCheckoutRequest) {
  const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
  const request = new Request('http://localhost:4200/api/checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:4200',
    },
    body: JSON.stringify(body),
  });

  const response = await worker.fetch(
    request,
    { ...env, ASSETS: { fetch: assetsFetch } as unknown as Fetcher },
  );

  return { response, assetsFetch, payload: (await response.json()) as { error?: string } };
}

async function postAvailability(
  env: BookingWorkerEnv,
  body: Record<string, unknown>,
  clientIp = '203.0.113.50',
) {
  const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
  const request = new Request('http://localhost:4200/api/availability', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:4200',
      'CF-Connecting-IP': clientIp,
    },
    body: JSON.stringify(body),
  });

  const response = await worker.fetch(
    request,
    { ...env, ASSETS: { fetch: assetsFetch } as unknown as Fetcher },
  );

  return {
    response,
    assetsFetch,
    payload: (await response.json()) as {
      bookingEnabled?: boolean;
      cabins?: Array<{ cabinId: number; available: boolean; availabilityState?: string; days?: Record<string, string> }>;
    },
  };
}

async function getProducts(env: BookingWorkerEnv) {
  const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
  const request = new Request('http://localhost:4200/api/products', {
    method: 'GET',
    headers: { Origin: 'http://localhost:4200' },
  });

  const response = await worker.fetch(
    request,
    { ...env, ASSETS: { fetch: assetsFetch } as unknown as Fetcher },
  );

  return {
    response,
    assetsFetch,
    payload: (await response.json()) as { products?: Array<{ id: string; name: string }> },
  };
}

describe('booking worker fetch handler', () => {
  beforeEach(() => {
    resetProductMinStayCacheForTests();
    resetGuestCapacityCacheForTests();
    vi.clearAllMocks();
    providerClient.cartValidate.mockReset();
    providerClient.cartCheckout.mockReset();
    providerClient.getAvailability.mockReset();
    providerClient.search.mockReset();
    providerClient.listProducts.mockReset();
    providerClient.listProducts.mockImplementation(async (_select, productIds) => {
      const ids = productIds?.length ? productIds : [PRODUCT];
      return ids.map((id) => ({
        id,
        price_calendar_entries: [
          {
            min_duration: CABIN_CONFIG.minNights,
            intervals: '{[2020-01-01,2032-01-01)}',
          },
        ],
        capacity: {
          [CAPACITY]: { min: 1, max: CABIN_CONFIG.maxGuestsPerCabin },
        },
      }));
    });
  });

  describe('GET /api/products', () => {
    it('returns every allowlisted cabin product via listProducts with six distinct ids', async () => {
      providerClient.listProducts.mockImplementation(async (_select, productIds) => {
        expect(productIds).toHaveLength(6);
        expect(new Set(productIds).size).toBe(6);
        return productIds!.map((id) => ({
          id,
          name: { default: `product-${id.slice(0, 8)}` },
        }));
      });

      const env = {
        ...writeReadyEnv('false'),
        BOOKINGMOOD_PRODUCT_MAP: sixCabinProductMap(),
      };

      const { response, payload, assetsFetch } = await getProducts(env);

      expect(response.status).toBe(200);
      expect(payload.products).toHaveLength(6);
      expect(new Set(payload.products?.map((p) => p.id)).size).toBe(6);
      expect(providerClient.listProducts).toHaveBeenCalledTimes(1);
      expect(assetsFetch).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/checkout', () => {
    it.each([
      ['flag absent', undefined],
      ['flag false', 'false'],
    ] as const)('returns 503 without upstream or durable effects when %s (single cart)', async (_label, flag) => {
      const { response, assetsFetch, payload } = await postCheckout(writeReadyEnv(flag), singleCheckout);

      expect(response.status).toBe(503);
      expect(payload.error).toMatch(/disabled/i);
      expect(providerClient.cartValidate).not.toHaveBeenCalled();
      expect(providerClient.cartCheckout).not.toHaveBeenCalled();
      expect(providerClient.getAvailability).not.toHaveBeenCalled();
      expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    it('returns 503 without upstream calls when write flag absent (group cart)', async () => {
      const { response, assetsFetch, payload } = await postCheckout(writeReadyEnv(undefined), groupCheckout);

      expect(response.status).toBe(503);
      expect(payload.error).toMatch(/disabled/i);
      expect(providerClient.cartValidate).not.toHaveBeenCalled();
      expect(providerClient.cartCheckout).not.toHaveBeenCalled();
      expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['zero', 0],
      ['too many', 5],
      ['non-integer', 2.5],
      ['string', '3'],
      ['missing', undefined],
    ] as const)('returns 400 for %s adults when checkout is enabled', async (_label, adults) => {
      vi.mocked(claimCheckoutIdempotency).mockResolvedValue({ status: 'claimed', fingerprint: 'fp' });
      const { response, payload } = await postCheckout(writeReadyEnv('true'), {
        ...singleCheckout,
        adults,
      });

      expect(response.status).toBe(400);
      expect(payload.error).toMatch(/whole number/i);
      expect(providerClient.cartValidate).not.toHaveBeenCalled();
      expect(providerClient.cartCheckout).not.toHaveBeenCalled();
      expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/availability', () => {
    it('returns bookingEnabled false and unavailable cabins when mapping missing (no asset fallback)', async () => {
      const assetsFetch = vi.fn();
      const env = {
        ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
        BOOKINGMOOD_API_KEY: 'test-key',
        BOOKINGMOOD_BOOKING_ENABLED: 'false',
      };

      const { response, payload } = await postAvailability(env, {
        arrival: '2026-07-01',
        departure: '2026-07-03',
        adults: 2,
      });

      expect(response.status).toBe(200);
      expect(payload.bookingEnabled).toBe(false);
      const cabin = payload.cabins?.find((c) => c.cabinId === 1);
      expect(cabin?.available).toBe(false);
      expect(cabin?.availabilityState).toBe('unconfigured');
      expect(Object.values(cabin?.days ?? {}).every((d) => d === 'unknown')).toBe(true);
      expect(providerClient.getAvailability).not.toHaveBeenCalled();
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    it('never marks cabins available when provider availability fails', async () => {
      providerClient.getAvailability.mockRejectedValue(new Error('upstream down'));
      providerClient.search.mockResolvedValue([]);

      const { response, payload, assetsFetch } = await postAvailability(writeReadyEnv('false'), {
        arrival: '2026-07-01',
        departure: '2026-07-03',
        adults: 2,
      });

      expect(response.status).toBe(200);
      expect(payload.bookingEnabled).toBe(false);
      const cabin = payload.cabins?.find((c) => c.cabinId === 1);
      expect(cabin?.available).toBe(false);
      expect(cabin?.availabilityState).toBe('error');
      expect(providerClient.search).not.toHaveBeenCalled();
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['zero', 0],
      ['too many', 5],
      ['non-integer', 2.5],
      ['string', '3'],
      ['missing', undefined],
    ] as const)('returns 400 for %s adults before Bookingmood calls', async (_label, adults) => {
      const { response, payload } = await postAvailability(writeReadyEnv('false'), {
        arrival: '2026-07-01',
        departure: '2026-07-03',
        adults,
      });

      expect(response.status).toBe(400);
      expect(payload.error).toMatch(/whole number/i);
      expect(providerClient.getAvailability).not.toHaveBeenCalled();
      expect(providerClient.search).not.toHaveBeenCalled();
    });

    it('returns 429 with Retry-After when rate limit exceeded', async () => {
      providerClient.getAvailability.mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-07-01', end: '2026-07-05', status: 'available' }],
        },
      ]);
      providerClient.search.mockResolvedValue([]);

      const kv = mockBookingStateKv();
      const env: BookingWorkerEnv = {
        ...writeReadyEnv('false'),
        BOOKING_STATE: kv,
        BOOKING_RATE_LIMIT_MAX: '1',
        BOOKING_RATE_LIMIT_WINDOW_MS: '60000',
      };

      const first = await postAvailability(env, {
        arrival: '2026-07-01',
        departure: '2026-07-03',
        adults: 2,
      });
      expect(first.response.status).toBe(200);

      const second = await postAvailability(env, {
        arrival: '2026-07-01',
        departure: '2026-07-03',
        adults: 2,
      });
      expect(second.response.status).toBe(429);
      expect(second.response.headers.get('Retry-After')).toBeTruthy();
      expect(second.payload.error).toMatch(/too many requests/i);
    });
  });
});
