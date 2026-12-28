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

vi.mock('./turnstile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./turnstile')>();
  return {
    ...actual,
    verifyTurnstileToken: vi.fn(async () => ({ ok: true, status: 200, userMessage: '' })),
  };
});

vi.mock('./channel-checkout', () => ({
  createChannelBookingCheckout: vi.fn(async () => ({
    booking_id: 'channel-booking-1',
    payment_url: 'https://www.bookingmood.com/pay/channel-1',
    reference: 'REF-CHANNEL-1',
  })),
}));

import worker from './index';
import { createChannelBookingCheckout } from './channel-checkout';
import { claimCheckoutIdempotency } from './booking-coordinator';
import { verifyTurnstileToken } from './turnstile';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../src/app/core/booking/channel/bookingmood-channel-allowlist';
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

function mockRateLimitBinding(allow = true): RateLimit {
  return {
    limit: vi.fn(async () => ({ success: allow })),
  };
}

function writeReadyEnv(flag: string | undefined): BookingWorkerEnv {
  return {
    ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
    BOOKING_STATE: mockBookingStateKv(),
    BOOKING_COORDINATOR: {} as DurableObjectNamespace,
    BOOKING_API_RATE_LIMIT: mockRateLimitBinding(),
    BOOKING_CHECKOUT_RATE_LIMIT: mockRateLimitBinding(),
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
  cabins: [{ cabinId: 1, arrival: '2027-07-01', departure: '2027-07-03' }],
};

const groupCheckout: GroupCheckoutRequest = {
  guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
  adults: 2,
  cabins: [
    { cabinId: 1, arrival: '2027-07-01', departure: '2027-07-03' },
    { cabinId: 2, arrival: '2027-07-05', departure: '2027-07-07' },
  ],
};

async function postCheckout(env: BookingWorkerEnv, body: GroupCheckoutRequest) {
  const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
  const request = new Request('http://localhost:4200/api/checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:4200',
      'CF-Connecting-IP': '203.0.113.50',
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

async function getProducts(env: BookingWorkerEnv, clientIp = '203.0.113.50') {
  const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
  const request = new Request('http://localhost:4200/api/products', {
    method: 'GET',
    headers: { Origin: 'http://localhost:4200', 'CF-Connecting-IP': clientIp },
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
    it('returns 410 for the retired legacy worker cart checkout route', async () => {
      const { response, assetsFetch, payload } = await postCheckout(writeReadyEnv('true'), singleCheckout);

      expect(response.status).toBe(410);
      expect(payload.error).toMatch(/retired/i);
      expect(providerClient.cartCheckout).not.toHaveBeenCalled();
      expect(assetsFetch).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/channel/checkout', () => {
    async function postChannelCheckout(
      env: BookingWorkerEnv,
      body: Record<string, unknown>,
      clientIp = '203.0.113.88',
    ) {
      const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
      const request = new Request('http://localhost:4200/api/channel/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:4200',
          'CF-Connecting-IP': clientIp,
        },
        body: JSON.stringify(body),
      });
      const response = await worker.fetch(request, {
        ...env,
        ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
      });
      return {
        response,
        assetsFetch,
        payload: (await response.json()) as { error?: string; booking_id?: string },
      };
    }

    it('returns 403 without CF-Connecting-IP', async () => {
      const assetsFetch = vi.fn();
      const request = new Request('http://localhost:4200/api/channel/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:4200' },
        body: JSON.stringify({}),
      });
      const response = await worker.fetch(request, {
        ...writeReadyEnv('true'),
        ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
      });
      const payload = (await response.json()) as { error?: string };
      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/trusted client ip/i);
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    it('returns 503 when booking writes are disabled without calling siteverify', async () => {
      const { response, payload } = await postChannelCheckout(writeReadyEnv('false'), {
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
        items: [],
        turnstileToken: 'ok-token',
      });
      expect(response.status).toBe(503);
      expect(payload.error).toMatch(/disabled/i);
      expect(verifyTurnstileToken).not.toHaveBeenCalled();
      expect(createChannelBookingCheckout).not.toHaveBeenCalled();
    });

    it('returns 400 for JSON null body without calling siteverify', async () => {
      const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
      const request = new Request('http://localhost:4200/api/channel/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:4200',
          'CF-Connecting-IP': '203.0.113.88',
        },
        body: 'null',
      });
      const response = await worker.fetch(request, {
        ...writeReadyEnv('true'),
        ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
      });
      const payload = (await response.json()) as { error?: string };
      expect(response.status).toBe(400);
      expect(payload.error).toBe('Invalid JSON request body.');
      expect(verifyTurnstileToken).not.toHaveBeenCalled();
    });

    it('returns a generic 400 for malformed JSON without leaking parser details', async () => {
      const assetsFetch = vi.fn(async () => new Response('asset-fallback', { status: 200 }));
      const request = new Request('http://localhost:4200/api/channel/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:4200',
          'CF-Connecting-IP': '203.0.113.88',
        },
        body: 'not json',
      });
      const response = await worker.fetch(request, {
        ...writeReadyEnv('true'),
        ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
      });
      const payload = (await response.json()) as { error?: string };
      expect(response.status).toBe(400);
      expect(payload.error).toBe('Invalid JSON request body.');
      expect(payload.error).not.toMatch(/Unexpected token/i);
      expect(verifyTurnstileToken).not.toHaveBeenCalled();
      expect(createChannelBookingCheckout).not.toHaveBeenCalled();
    });

    it('returns 403 when Turnstile verification fails', async () => {
      vi.mocked(verifyTurnstileToken).mockResolvedValueOnce({
        ok: false,
        status: 403,
        userMessage: 'Security check failed.',
      });
      const { response, payload } = await postChannelCheckout(writeReadyEnv('true'), {
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
        items: [],
        turnstileToken: 'bad',
      });
      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/security check/i);
      expect(createChannelBookingCheckout).not.toHaveBeenCalled();
    });

    it('creates channel checkout when Turnstile passes', async () => {
      const env = writeReadyEnv('true');
      const { response, payload } = await postChannelCheckout(env, {
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
        items: [
          {
            product_id: PRODUCT,
            interval: { start: '2027-07-01', end: '2027-07-03' },
          },
        ],
        turnstileToken: 'ok-token',
      });
      expect(response.status).toBe(200);
      expect(payload.booking_id).toBe('channel-booking-1');
      expect((payload as { statusToken?: string }).statusToken).toBeTruthy();
      expect(createChannelBookingCheckout).toHaveBeenCalled();
    });

    it('returns 429 with Retry-After when channel checkout rate limit exceeded', async () => {
      const checkoutLimit = mockRateLimitBinding();
      vi.mocked(checkoutLimit.limit)
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false });
      const env: BookingWorkerEnv = {
        ...writeReadyEnv('true'),
        BOOKING_CHECKOUT_RATE_LIMIT: checkoutLimit,
      };
      const body = {
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
        items: [],
        turnstileToken: 'ok-token',
      };
      const first = await postChannelCheckout(env, body);
      expect(first.response.status).toBe(200);

      const second = await postChannelCheckout(env, body);
      expect(second.response.status).toBe(429);
      expect(second.response.headers.get('Retry-After')).toBeTruthy();
      expect(second.payload.error).toMatch(/too many checkout/i);
    });
  });

  describe('POST /api/availability', () => {
    it('returns bookingEnabled false and unavailable cabins when mapping missing (no asset fallback)', async () => {
      const assetsFetch = vi.fn();
      const env: BookingWorkerEnv = {
        ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
        BOOKINGMOOD_API_KEY: 'test-key',
        BOOKINGMOOD_BOOKING_ENABLED: 'false',
        BOOKING_API_RATE_LIMIT: mockRateLimitBinding(),
      };

      const { response, payload } = await postAvailability(env, {
        arrival: '2027-07-01',
        departure: '2027-07-03',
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
        arrival: '2027-07-01',
        departure: '2027-07-03',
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
        arrival: '2027-07-01',
        departure: '2027-07-03',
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
          intervals: [{ start: '2027-07-01', end: '2027-07-05', status: 'available' }],
        },
      ]);
      providerClient.search.mockResolvedValue([]);

      const apiLimit = mockRateLimitBinding();
      vi.mocked(apiLimit.limit)
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false });
      const env: BookingWorkerEnv = {
        ...writeReadyEnv('false'),
        BOOKING_API_RATE_LIMIT: apiLimit,
      };

      const first = await postAvailability(env, {
        arrival: '2027-07-01',
        departure: '2027-07-03',
        adults: 2,
      });
      expect(first.response.status).toBe(200);

      const second = await postAvailability(env, {
        arrival: '2027-07-01',
        departure: '2027-07-03',
        adults: 2,
      });
      expect(second.response.status).toBe(429);
      expect(second.response.headers.get('Retry-After')).toBeTruthy();
      expect(second.payload.error).toMatch(/too many requests/i);
    });
  });
});
