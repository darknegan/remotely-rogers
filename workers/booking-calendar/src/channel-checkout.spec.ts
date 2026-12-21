import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../src/app/core/booking/channel/bookingmood-channel-allowlist';
import { createChannelBookingCheckout } from './channel-checkout';
import type { BookingWorkerEnv } from './booking-config';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CAPACITY = '22222222-2222-4222-8222-222222222222';
const SERVICE = '33333333-3333-4333-8333-333333333333';

function readyEnv(flag: string): BookingWorkerEnv {
  return {
    BOOKINGMOOD_API_KEY: 'test-key',
    BOOKING_STATE: {} as KVNamespace,
    BOOKING_COORDINATOR: {} as DurableObjectNamespace,
    BOOKINGMOOD_PRODUCT_MAP: JSON.stringify({ 1: PRODUCT }),
    BOOKINGMOOD_CAPACITY_GROUP_ID: CAPACITY,
    BOOKINGMOOD_FORM_SERVICES: JSON.stringify({
      firstName: SERVICE,
      lastName: SERVICE,
      email: SERVICE,
    }),
    BOOKINGMOOD_BOOKING_ENABLED: flag,
  };
}

describe('createChannelBookingCheckout', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 503 when booking writes are disabled', async () => {
    await expect(
      createChannelBookingCheckout(
        { channelId: DEV_BOOKINGMOOD_CHANNEL_ID, items: [] },
        readyEnv('false'),
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('proxies to Bookingmood public channel checkout when enabled', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({ booking_id: 'b-1', payment_url: 'https://www.bookingmood.com/pay/1' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const result = await createChannelBookingCheckout(
      {
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
        items: [
          {
            product_id: PRODUCT,
            arrival: '2026-07-01',
            departure: '2026-07-03',
            occupancy: { [CAPACITY]: 2 },
            form_values: {},
          },
        ],
      },
      readyEnv('true'),
      fetchImpl,
    );

    expect(result.booking_id).toBe('b-1');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(`/channels/${DEV_BOOKINGMOOD_CHANNEL_ID}/cart/checkout`);
    expect(init.method).toBe('POST');
  });
});