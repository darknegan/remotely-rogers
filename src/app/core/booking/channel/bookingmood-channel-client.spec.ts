import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BookingmoodChannelClient,
  BookingmoodChannelError,
  isOutcomeUnknownError,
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
  it('POSTs channel checkout through the booking Worker with Turnstile token', async () => {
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

      await client.cartCheckout(DEV_BOOKINGMOOD_CHANNEL_ID, items, 'test-turnstile-token');

      const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
      expect(url).toMatch(/\/api\/channel\/checkout$/);
      expect(JSON.parse(String(init.body))).toEqual({
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
        items,
        turnstileToken: 'test-turnstile-token',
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
      client.cartCheckout(
        DEV_BOOKINGMOOD_CHANNEL_ID,
        [
          {
            id: 'item-1',
            product_id: '936c1ff7-2900-410b-9ced-cc2cf6ec3b65',
            interval: { start: '2026-12-07', end: '2026-12-08' },
            occupancy: { 'f8558449-6548-4559-8f5d-31448942969d': 1 },
            form_values: {},
          },
        ],
        'test-turnstile-token',
      ),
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

describe('request timeouts and dropped connections', () => {
  afterEach(async () => {
    vi.useRealTimers();
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = false;
  });

  /** A fetch that never answers but honors its AbortSignal like the real one. */
  function hangingFetch() {
    return vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
  }

  it('aborts a hanging read and reports a status-0 timeout error', async () => {
    vi.useFakeTimers();
    const fetch = hangingFetch();
    const client = new BookingmoodChannelClient(fetch, { readMs: 5_000 });

    const pending = client.validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, []);
    const assertion = expect(pending).rejects.toMatchObject({ status: 0, code: 'request_timeout' });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(init.signal?.aborted).toBe(true);
  });

  it('gives booking writes their own (longer) deadline', async () => {
    vi.useFakeTimers();
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = true;
    const client = new BookingmoodChannelClient(hangingFetch(), { readMs: 1_000, writeMs: 10_000 });

    const pending = client.cartCheckout(DEV_BOOKINGMOOD_CHANNEL_ID, [], 'test-turnstile-token');
    let settled = false;
    pending.catch(() => (settled = true));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(settled).toBe(false);
    const assertion = expect(pending).rejects.toMatchObject({ status: 0, code: 'request_timeout' });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
  });

  it('times out pay, cancel and booking lookups too', async () => {
    vi.useFakeTimers();
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = true;
    const client = new BookingmoodChannelClient(hangingFetch(), { readMs: 1_000, writeMs: 2_000 });

    const results = [
      expect(client.payBooking('b', 's')).rejects.toMatchObject({ code: 'request_timeout' }),
      expect(client.cancelBooking('b', 's')).rejects.toMatchObject({ code: 'request_timeout' }),
      expect(client.getBooking('b', 's')).rejects.toMatchObject({ code: 'request_timeout' }),
    ];
    await vi.advanceTimersByTimeAsync(2_000);
    await Promise.all(results);
  });

  it('maps a dropped connection to a status-0 network error without leaking the cause', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch https://x/?secret=abc'));
    const err = await new BookingmoodChannelClient(fetch)
      .validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, [])
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BookingmoodChannelError);
    expect(err).toMatchObject({ status: 0, code: 'network_error' });
    expect(String((err as Error).message)).not.toContain('secret=abc');
  });

  it('clears the timer after a normal response', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValue(jsonResponse(RECORDED_VALIDATE_SUCCESS_BODY));
    await new BookingmoodChannelClient(fetch).validateCart(DEV_BOOKINGMOOD_CHANNEL_ID, []);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('classifies which failures leave a booking outcome unknown', () => {
    expect(isOutcomeUnknownError(new BookingmoodChannelError(0, 'request_timeout', ''))).toBe(true);
    expect(isOutcomeUnknownError(new BookingmoodChannelError(502, 'http_502', ''))).toBe(true);
    expect(isOutcomeUnknownError(new BookingmoodChannelError(400, 'checkout_failed', ''))).toBe(false);
    expect(isOutcomeUnknownError(new BookingmoodChannelError(429, 'rate_limited', ''))).toBe(false);
    expect(isOutcomeUnknownError(new Error('x'))).toBe(false);
  });
});

describe('booking routes', () => {
  it('cancel sends the secret as bearer and accepts an empty 204', async () => {
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = true;
    try {
      const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
      await new BookingmoodChannelClient(fetch).cancelBooking('b-1', 'secret-1');
      const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
      expect(url).toMatch(/\/bookings\/b-1\/cancel$/);
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer secret-1');
    } finally {
      environment.bookingmoodChannelBookingEnabled = false;
    }
  });

  it('maps 409 booking_not_pending from /pay', async () => {
    const { environment } = await import('../../../../environments/environment');
    environment.bookingmoodChannelBookingEnabled = true;
    try {
      const fetch = vi
        .fn()
        .mockResolvedValue(jsonResponse({ code: 'booking_not_pending', message: 'x' }, 409));
      await expect(new BookingmoodChannelClient(fetch).payBooking('b-1', 's')).rejects.toMatchObject({
        status: 409,
        code: 'booking_not_pending',
      });
    } finally {
      environment.bookingmoodChannelBookingEnabled = false;
    }
  });
});
