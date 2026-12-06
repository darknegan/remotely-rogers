import { describe, expect, it, vi } from 'vitest';

import {
  BookingmoodChannelClient,
  BookingmoodChannelError,
  mapChannelErrorResponse,
} from './bookingmood-channel-client';
import {
  assertBookingmoodChannelAllowed,
  DEV_BOOKINGMOOD_CHANNEL_ID,
  PRODUCTION_EMBED_CHANNEL_ID,
} from './bookingmood-channel-allowlist';
import {
  RECORDED_BM400_MISSING_COUPON_CODES_BODY,
  RECORDED_VALIDATE_SUCCESS_BODY,
} from './bookingmood-cart-validate-fixtures';
import {
  BOOKINGMOOD_CHANNEL_CHECKOUT_ENABLED,
  ChannelCheckoutDisabledError,
} from './bookingmood-channel-checkout-gate';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('bookingmood channel allowlist', () => {
  it('accepts only the dev custom widget channel', () => {
    expect(() => assertBookingmoodChannelAllowed(DEV_BOOKINGMOOD_CHANNEL_ID)).not.toThrow();
  });

  it('rejects the production embed channel and unknown ids', () => {
    expect(() => assertBookingmoodChannelAllowed(PRODUCTION_EMBED_CHANNEL_ID)).toThrow();
    expect(() => assertBookingmoodChannelAllowed('00000000-0000-0000-0000-000000000000')).toThrow();
  });
});

describe('cart checkout request body', () => {
  it('wraps the cart as { cart, currency, language } (validate takes the bare cart)', async () => {
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = true;
    try {
      const fetch = vi
        .fn()
        .mockResolvedValue(jsonResponse({ booking_id: 'b-1', payment_url: null, reference: 'R', secret: 's' }, 201));
      const client = new BookingmoodChannelClient(fetch);
      const items = [
        {
          id: 'item-1',
          product_id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65',
          interval: { start: '2026-12-07', end: '2026-12-08' },
          occupancy: { 'f8558449-6548-4559-8f5d-31448942969d': 1 },
          form_values: {},
        },
      ];

      await client.cartCheckout(DEV_BOOKINGMOOD_CHANNEL_ID, items);

      const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
      expect(url).toMatch(/\/cart\/checkout$/);
      expect(JSON.parse(String(init.body))).toEqual({
        cart: { coupon_codes: [], items },
        currency: null,
        language: 'en-US',
      });
    } finally {
      environment.bookingmoodChannelBookingEnabled = false;
    }
  });

  it('keeps validate on the bare cart body', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse(RECORDED_VALIDATE_SUCCESS_BODY));
    const client = new BookingmoodChannelClient(fetch);
    await client.validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, []);
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ coupon_codes: [], items: [] });
  });
});

describe('pay booking request', () => {
  it('sends a JSON body with the language and the booking secret as bearer', async () => {
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = true;
    try {
      const fetch = vi.fn().mockResolvedValue(jsonResponse({ payment_url: 'https://checkout.stripe.com/c/pay/x' }));
      const client = new BookingmoodChannelClient(fetch);
      await client.payBooking('b-1', 'secret-1');
      const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
      expect(url).toMatch(/\/bookings\/b-1\/pay$/);
      expect(JSON.parse(String(init.body))).toEqual({ language: 'en-US' });
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer secret-1');
    } finally {
      environment.bookingmoodChannelBookingEnabled = false;
    }
  });
});

describe('mapChannelErrorResponse', () => {
  it('maps recorded BM400 missing coupon_codes', () => {
    const err = mapChannelErrorResponse(400, RECORDED_BM400_MISSING_COUPON_CODES_BODY);
    expect(err.code).toBe('BM400');
    expect(err.message).toMatch(/schema/i);
  });

  it('maps 403 channel_not_bookable', () => {
    const err = mapChannelErrorResponse(403, {
      code: 'channel_not_bookable',
      message: "This channel doesn't accept bookings",
    });
    expect(err).toBeInstanceOf(BookingmoodChannelError);
    expect(err.code).toBe('channel_not_bookable');
    expect(err.status).toBe(403);
  });

  it('maps 429 rate limit', () => {
    const err = mapChannelErrorResponse(429, { code: 'rate_limited' });
    expect(err.status).toBe(429);
  });
});

describe('BookingmoodChannelClient', () => {
  it('builds validate requests with cart items and coupon_codes', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse(RECORDED_VALIDATE_SUCCESS_BODY));
    const client = new BookingmoodChannelClient(fetch);

    await client.validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, [
      {
        id: 'item-1',
        product_id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65',
        interval: { start: '2026-12-07', end: '2026-12-08' },
        occupancy: { 'f8558449-6548-4559-8f5d-31448942969d': 1 },
        form_values: {},
      },
    ]);

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(`/channels/${DEV_BOOKINGMOOD_CHANNEL_ID}/cart/validate`);
    const body = JSON.parse(String(init.body));
    expect(body.coupon_codes).toEqual([]);
    expect(body.items[0].interval.start).toBe('2026-12-07');
    expect(body.items[0].occupancy).toEqual({ 'f8558449-6548-4559-8f5d-31448942969d': 1 });
  });

  it('parses recorded success validate envelope', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse(RECORDED_VALIDATE_SUCCESS_BODY));
    const client = new BookingmoodChannelClient(fetch);

    const result = await client.validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, [
      {
        id: 'item-1',
        product_id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65',
        interval: { start: '2026-12-07', end: '2026-12-08' },
        occupancy: { 'f8558449-6548-4559-8f5d-31448942969d': 1 },
        form_values: {},
      },
    ]);

    expect(result.cartValid).toBe(true);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.price?.lines?.[0]?.name?.default).toBe('Rent');
  });

  it('surfaces recorded BM400 as a channel error', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse(RECORDED_BM400_MISSING_COUPON_CODES_BODY, 400));
    const client = new BookingmoodChannelClient(fetch);

    await expect(
      client.validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, [
        {
          id: 'item-1',
          product_id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65',
          interval: { start: '2026-12-07', end: '2026-12-08' },
          occupancy: { 'f8558449-6548-4559-8f5d-31448942969d': 1 },
          form_values: {},
        },
      ]),
    ).rejects.toMatchObject({ code: 'BM400' });
  });

  it('never calls checkout network when booking gate is off', async () => {
    expect(BOOKINGMOOD_CHANNEL_CHECKOUT_ENABLED).toBe(false);
    const fetch = vi.fn();
    const client = new BookingmoodChannelClient(fetch);

    expect(() =>
      client.cartCheckout(DEV_BOOKINGMOOD_CHANNEL_ID, [
        {
          id: 'item-1',
          product_id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65',
          interval: { start: '2026-12-07', end: '2026-12-08' },
          occupancy: { 'f8558449-6548-4559-8f5d-31448942969d': 1 },
          form_values: {},
        },
      ]),
    ).toThrow(ChannelCheckoutDisabledError);

    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses disallowed channel ids before fetch', async () => {
    const fetch = vi.fn();
    const client = new BookingmoodChannelClient(fetch);
    await expect(client.getChannel(PRODUCTION_EMBED_CHANNEL_ID)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});