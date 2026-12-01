import { describe, expect, it, vi } from 'vitest';

import { createBookingCheckout } from './checkout';
import { buildAvailabilityResponse } from './availability';
import type { BookingWorkerEnv } from './booking-config';
import type { BookingmoodClient } from './bookingmood-client';

vi.mock('./booking-coordinator', () => ({
  claimCheckoutIdempotency: vi.fn(),
  completeCheckoutIdempotency: vi.fn(),
  indeterminateCheckoutIdempotency: vi.fn(),
  releaseCheckoutIdempotency: vi.fn(),
}));

import {
  claimCheckoutIdempotency,
  releaseCheckoutIdempotency,
} from './booking-coordinator';

const PRODUCT = '11111111-1111-4111-8111-111111111111';

function env(overrides: Record<string, unknown> = {}): BookingWorkerEnv {
  return {
    ASSETS: {} as Fetcher,
    BOOKINGMOOD_API_KEY: 'test',
    BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
    BOOKINGMOOD_CAPACITY_GROUP_ID: '22222222-2222-4222-8222-222222222222',
    BOOKINGMOOD_FORM_SERVICES: JSON.stringify({
      firstName: '33333333-3333-4333-8333-333333333333',
      lastName: '33333333-3333-4333-8333-333333333333',
      email: '33333333-3333-4333-8333-333333333333',
    }),
    BOOKING_STATE: {} as KVNamespace,
    BOOKING_COORDINATOR: {} as DurableObjectNamespace,
    BOOKINGMOOD_BOOKING_ENABLED: 'true',
    ...overrides,
  } as BookingWorkerEnv;
}

/** Interval shape Bookingmood returns after Airbnb iCal import. */
const blackGumBookedNov2026 = {
  product_id: PRODUCT,
  intervals: [
    { start: '2026-11-12T00:00', end: '2026-11-13T00:00', status: 'available' as const },
    { start: '2026-11-13T00:00', end: '2026-11-16T00:00', status: 'booked' as const },
    { start: '2026-11-16T00:00', end: '2026-11-18T00:00', status: 'available' as const },
  ],
};

describe('iCal import safety (no Airbnb overlay)', () => {
  it('quotes and checkout refuse a stay overlapping imported booked nights', async () => {
    vi.mocked(claimCheckoutIdempotency).mockResolvedValue({ status: 'claimed', fingerprint: 'fp' });
    vi.mocked(releaseCheckoutIdempotency).mockResolvedValue(true);

    const quoteClient = {
      getAvailability: vi.fn().mockResolvedValue([blackGumBookedNov2026]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const quote = await buildAvailabilityResponse(
      { arrival: '2026-11-13', departure: '2026-11-16', adults: 2 },
      quoteClient,
      env(),
      'https://example.com',
    );

    expect(quote.cabins.find((c) => c.cabinId === 1)?.available).toBe(false);

    const checkoutClient = {
      getAvailability: vi.fn().mockResolvedValue([blackGumBookedNov2026]),
      cartValidate: vi.fn(),
      cartCheckout: vi.fn(),
    } as unknown as BookingmoodClient;

    await expect(
      createBookingCheckout(
        {
          guest: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
          adults: 2,
          cabins: [{ cabinId: 1, arrival: '2026-11-13', departure: '2026-11-16' }],
        },
        checkoutClient,
        env(),
        'https://example.com',
        'ical-refuse-key',
      ),
    ).rejects.toMatchObject({ status: 409 });

    expect(checkoutClient.getAvailability).toHaveBeenCalledWith({
      productIds: [PRODUCT],
      performSync: true,
    });
    expect(claimCheckoutIdempotency).not.toHaveBeenCalled();
    expect(releaseCheckoutIdempotency).not.toHaveBeenCalled();
    expect(checkoutClient.cartValidate).not.toHaveBeenCalled();
    expect(checkoutClient.cartCheckout).not.toHaveBeenCalled();
  });

  it('does not disable checkout when a stale AIRBNB_PREVIEW_ENABLED secret remains set', async () => {
    const client = {
      getAvailability: vi.fn().mockResolvedValue([
        {
          product_id: PRODUCT,
          intervals: [{ start: '2026-11-09T00:00', end: '2026-11-12T00:00', status: 'available' }],
        },
      ]),
      search: vi.fn().mockResolvedValue([]),
      listCapacityGroups: vi.fn(),
      cartValidate: vi.fn(),
    } as unknown as BookingmoodClient;

    const result = await buildAvailabilityResponse(
      { arrival: '2026-11-09', departure: '2026-11-12', adults: 2 },
      client,
      env({ AIRBNB_PREVIEW_ENABLED: 'true', AIRBNB_WEB_API_KEY: 'stale' }),
      'https://example.com',
    );

    expect(result.bookingEnabled).toBe(true);
  });
});