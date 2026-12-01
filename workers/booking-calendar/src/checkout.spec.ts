import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { createBookingCheckout } from './checkout';
import { BookingmoodClient, HttpError } from './bookingmood-client';
import { resetProductMinStayCacheForTests } from './product-min-stay';
import { listProductsMinStayMock } from './test-min-stay-mocks';

vi.mock('./booking-coordinator', () => ({
  claimCheckoutIdempotency: vi.fn(),
  completeCheckoutIdempotency: vi.fn(),
  releaseCheckoutIdempotency: vi.fn(),
  indeterminateCheckoutIdempotency: vi.fn(),
}));

vi.mock('./booking-status-coordinator', () => ({
  seedPublicBookingStatus: vi.fn(),
}));

vi.mock('./booking-reference-map', () => ({
  seedBookingIdReferenceMapping: vi.fn(),
}));

import {
  claimCheckoutIdempotency,
  completeCheckoutIdempotency,
  indeterminateCheckoutIdempotency,
  releaseCheckoutIdempotency,
} from './booking-coordinator';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CAPACITY = '22222222-2222-4222-8222-222222222222';
const SERVICE = '33333333-3333-4333-8333-333333333333';

const checkoutRequest = {
  guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
  adults: 2,
  cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
};

const openAvailability = {
  product_id: PRODUCT,
  intervals: [{ start: '2026-07-01T00:00', end: '2026-07-05T00:00', status: 'available' }],
};

const validCartRow = {
  id: 'cabin-1',
  valid: true,
  availabilityMatch: true,
  occupancyMatch: true,
  price: { currency: 'USD', subtotal: 10000, tax: 0, total: 10000, deposit: 0 },
};

function memoryKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  } as unknown as KVNamespace;
}

const env = {
  ASSETS: {} as Fetcher,
  BOOKING_STATE: memoryKv(),
  BOOKING_COORDINATOR: {} as DurableObjectNamespace,
  BOOKINGMOOD_API_KEY: 'test',
  BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
  BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
  BOOKINGMOOD_FORM_SERVICES: JSON.stringify({
    firstName: SERVICE,
    lastName: SERVICE,
    email: SERVICE,
  }),
  BOOKINGMOOD_BOOKING_ENABLED: 'true',
};

const minStay = listProductsMinStayMock(PRODUCT, CABIN_CONFIG.minNights);

describe('createBookingCheckout', () => {
  beforeEach(() => {
    resetProductMinStayCacheForTests();
    env.BOOKING_STATE = memoryKv();
    vi.clearAllMocks();
    vi.mocked(claimCheckoutIdempotency).mockResolvedValue({ status: 'claimed', fingerprint: 'fp' });
    vi.mocked(completeCheckoutIdempotency).mockResolvedValue(true);
    vi.mocked(releaseCheckoutIdempotency).mockResolvedValue(true);
    vi.mocked(indeterminateCheckoutIdempotency).mockResolvedValue(true);
  });

  it('rejects before validate when booking writes are disabled', async () => {
    const client = {
      cartValidate: vi.fn(),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: 2,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
        },
        client,
        { ...env, BOOKINGMOOD_BOOKING_ENABLED: 'false' },
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 503 });

    expect(client.cartValidate).not.toHaveBeenCalled();
    expect(client.cartCheckout).not.toHaveBeenCalled();
  });

  it('rejects invalid cart after validate', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-07-01T00:00', end: '2026-07-05T00:00', status: 'available' },
          ],
        },
      ]),
      cartValidate: vi.fn().mockResolvedValue([
        {
          id: 'cabin-1',
          valid: false,
          availabilityMatch: false,
          occupancyMatch: true,
        },
      ]),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: 2,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
        },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(releaseCheckoutIdempotency).toHaveBeenCalled();
  });

  it.each([
    ['zero guests', 0],
    ['too many guests', 5],
    ['non-integer guests', 1.5],
  ] as const)('rejects checkout when adults is %s before claim', async (_label, adults) => {
    const client = {
      listProducts: minStay,
      cartValidate: vi.fn(),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
        },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
    expect(client.cartValidate).not.toHaveBeenCalled();
    expect(client.listProducts).not.toHaveBeenCalled();
  });

  it('rejects string adults and missing adults without upstream calls', async () => {
    const client = {
      listProducts: minStay,
      cartValidate: vi.fn(),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: '3' as unknown as number,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
        },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: undefined as unknown as number,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
        },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(client.cartValidate).not.toHaveBeenCalled();
    expect(client.listProducts).not.toHaveBeenCalled();
  });

  it('allows a 1-night checkout when Bookingmood min_duration is 1', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, 1),
      getAvailability: vi.fn().mockResolvedValue([openAvailability]),
      cartValidate: vi.fn().mockResolvedValue([validCartRow]),
      cartCheckout: vi.fn().mockResolvedValue({
        booking_id: 'booking-1',
        reference: 'REF1N',
        payment_url: 'https://www.bookingmood.com/pay/abc',
      }),
    } as unknown as BookingmoodClient;

    const result = await createBookingCheckout(
      {
        guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
        adults: 2,
        cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-02' }],
      },
      client,
      env,
      'https://example.com',
    );

    expect(result.reference).toBe('REF1N');
    expect(client.cartCheckout).toHaveBeenCalled();
  });

  it('rejects checkout below Bookingmood minimum stay before claim', async () => {
    const client = {
      listProducts: listProductsMinStayMock(PRODUCT, 2),
      cartValidate: vi.fn(),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: 2,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-02' }],
        },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
    expect(client.cartValidate).not.toHaveBeenCalled();
  });

  it('returns allowlisted https payment url from cart-checkout', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [
            { start: '2026-07-01T00:00', end: '2026-07-05T00:00', status: 'available' },
          ],
        },
      ]),
      cartValidate: vi.fn().mockResolvedValue([
        {
          id: 'cabin-1',
          valid: true,
          availabilityMatch: true,
          occupancyMatch: true,
          price: { currency: 'USD', subtotal: 10000, tax: 0, total: 10000, deposit: 0 },
        },
      ]),
      cartCheckout: vi.fn().mockResolvedValue({
        booking_id: 'booking-1',
        reference: 'REF123',
        payment_url: 'https://www.bookingmood.com/pay/abc',
      }),
    } as unknown as BookingmoodClient;

    const result = await createBookingCheckout(
      {
        guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
        adults: 2,
        cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
      },
      client,
      env,
      'https://example.com',
    );

    expect(result.paymentUrl).toBe('https://www.bookingmood.com/pay/abc');
    expect(result.reference).toBe('REF123');
  });

  it('uses performSync on checkout range check and returns 409 when sync fails before claim', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockRejectedValue(new Error('ical sync failed')),
      cartValidate: vi.fn(),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: 2,
          cabins: [{ cabinId: 1, arrival: '2026-07-01', departure: '2026-07-03' }],
        },
        client,
        env,
        'https://example.com',
      ),
    ).rejects.toMatchObject({ status: 409 });

    expect(client.getAvailability).toHaveBeenCalledWith({
      productIds: [PRODUCT],
      performSync: true,
    });
    expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
    expect(releaseCheckoutIdempotency).not.toHaveBeenCalled();
    expect(client.cartValidate).not.toHaveBeenCalled();
    expect(client.cartCheckout).not.toHaveBeenCalled();
  });

  it('marks checkout indeterminate after cart-checkout timeout and blocks duplicate upstream checkout', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockResolvedValue([openAvailability]),
      cartValidate: vi.fn().mockResolvedValue([validCartRow]),
      cartCheckout: vi.fn(
        () =>
          new Promise((_resolve, reject) => {
            setTimeout(() => reject(new Error('Bookingmood cart-checkout timed out.')), 15);
          }),
      ),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'timeout-key'),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining('couple of minutes'),
    });
    expect(indeterminateCheckoutIdempotency).toHaveBeenCalled();
    expect(releaseCheckoutIdempotency).not.toHaveBeenCalled();
    expect(client.cartCheckout).toHaveBeenCalledTimes(1);

    vi.mocked(claimCheckoutIdempotency).mockResolvedValue({
      status: 'indeterminate',
      fingerprint: 'fp',
    });

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'timeout-key'),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining('couple of minutes'),
    });
    expect(client.cartCheckout).toHaveBeenCalledTimes(1);
  });

  it('blocks the same cart fingerprint with a new idempotency key after indeterminate checkout', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockResolvedValue([openAvailability]),
      cartValidate: vi.fn().mockResolvedValue([validCartRow]),
      cartCheckout: vi.fn().mockRejectedValue(new HttpError(502, 'Bookingmood checkout failed.')),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'indeterminate-key-1'),
    ).rejects.toMatchObject({ status: 503 });

    expect(client.cartCheckout).toHaveBeenCalledTimes(1);

    vi.mocked(claimCheckoutIdempotency).mockResolvedValue({
      status: 'claimed',
      fingerprint: 'fp',
    });

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'indeterminate-key-2'),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining('couple of minutes'),
    });

    expect(client.cartCheckout).toHaveBeenCalledTimes(1);
    expect(claimCheckoutIdempotency).toHaveBeenCalledTimes(1);
  });

  it('marks checkout indeterminate after cart-checkout 5xx and blocks duplicate upstream checkout', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockResolvedValue([openAvailability]),
      cartValidate: vi.fn().mockResolvedValue([validCartRow]),
      cartCheckout: vi.fn().mockRejectedValue(new HttpError(502, 'Bookingmood checkout failed.')),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'five-xx-key'),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining('couple of minutes'),
    });
    expect(indeterminateCheckoutIdempotency).toHaveBeenCalled();
    expect(releaseCheckoutIdempotency).not.toHaveBeenCalled();
    expect(client.cartCheckout).toHaveBeenCalledTimes(1);

    vi.mocked(claimCheckoutIdempotency).mockResolvedValue({
      status: 'indeterminate',
      fingerprint: 'fp',
    });

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'five-xx-key'),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining('couple of minutes'),
    });
    expect(client.cartCheckout).toHaveBeenCalledTimes(1);
  });

  it('releases idempotency on cart validate failure and allows a successful retry', async () => {
    const client = {
      listProducts: minStay,
      getAvailability: vi.fn().mockResolvedValue([openAvailability]),
      cartValidate: vi
        .fn()
        .mockResolvedValueOnce([
          {
            id: 'cabin-1',
            valid: false,
            availabilityMatch: false,
            occupancyMatch: true,
          },
        ])
        .mockResolvedValueOnce([validCartRow]),
      cartCheckout: vi.fn().mockResolvedValue({
        booking_id: 'booking-1',
        reference: 'REF123',
        payment_url: 'https://www.bookingmood.com/pay/abc',
      }),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(checkoutRequest, client, env, 'https://example.com', 'retry-key'),
    ).rejects.toMatchObject({ status: 409 });
    expect(releaseCheckoutIdempotency).toHaveBeenCalledTimes(1);
    expect(indeterminateCheckoutIdempotency).not.toHaveBeenCalled();
    expect(client.cartCheckout).not.toHaveBeenCalled();

    const result = await createBookingCheckout(
      checkoutRequest,
      client,
      env,
      'https://example.com',
      'retry-key',
    );
    expect(result.reference).toBe('REF123');
    expect(client.cartCheckout).toHaveBeenCalledTimes(1);
  });
});
