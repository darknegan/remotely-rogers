import { environment } from '../../../../environments/environment';
import {
  assertBookingmoodChannelAllowed,
  BookingmoodChannelAllowlistError,
} from './bookingmood-channel-allowlist';
import {
  assertChannelCheckoutEnabled,
  ChannelCheckoutDisabledError,
} from './bookingmood-channel-checkout-gate';
import {
  BookingmoodCartValidateResult,
  parseCartValidateResponse,
} from './bookingmood-cart-validate';
import {
  BookingmoodBookingRecord,
  BookingmoodCartItemRequest,
  BookingmoodCartValidateItem,
  BookingmoodChannelErrorBody,
  BookingmoodChannelPayload,
  BookingmoodCheckoutResult,
  BookingmoodProductAvailability,
} from './bookingmood-channel.types';

export const BOOKINGMOOD_PUBLIC_API_BASE = 'https://www.bookingmood.com/api/public/v1';

export type BookingmoodPublicFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export class BookingmoodChannelError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'BookingmoodChannelError';
  }
}

/** Status used for failures that never produced an HTTP response (timeout, offline, DNS, CORS). */
export const BOOKINGMOOD_NO_RESPONSE_STATUS = 0;
export const BOOKINGMOOD_TIMEOUT_CODE = 'request_timeout';
export const BOOKINGMOOD_NETWORK_ERROR_CODE = 'network_error';

/** Reads, validation and booking lookups. */
export const BOOKINGMOOD_DEFAULT_TIMEOUT_MS = 15_000;
/** Booking writes (checkout, pay, cancel) get longer: Bookingmood creates the Stripe session inline. */
export const BOOKINGMOOD_WRITE_TIMEOUT_MS = 30_000;

/**
 * True when a write may or may not have reached Bookingmood: no HTTP response at all (timeout / dropped
 * network) or a 5xx. Such a failure must not be treated as "no booking was created".
 */
export function isOutcomeUnknownError(err: unknown): boolean {
  return (
    err instanceof BookingmoodChannelError &&
    (err.status === BOOKINGMOOD_NO_RESPONSE_STATUS || err.status >= 500)
  );
}

export function mapChannelErrorResponse(status: number, body: unknown): BookingmoodChannelError {
  const record = (body ?? {}) as BookingmoodChannelErrorBody;
  const code = typeof record.code === 'string' ? record.code : `http_${status}`;
  const message =
    typeof record.message === 'string' ? record.message : `Bookingmood channel request failed (${status}).`;
  return new BookingmoodChannelError(status, code, message);
}

function parseBody(text: string): unknown {
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function defaultFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return globalThis.fetch(input, init);
}

/**
 * Single module for the pre-release Bookingmood **public channel** API (browser / publishable key only).
 */
export class BookingmoodChannelClient {
  constructor(
    private readonly fetchImpl: BookingmoodPublicFetch = defaultFetch,
    private readonly timeouts: { readMs?: number; writeMs?: number } = {},
  ) {}

  /**
   * One fetch with an AbortController deadline that also covers reading the body. A timeout or a
   * dropped connection surfaces as a status-0 {@link BookingmoodChannelError} (never a raw TypeError).
   */
  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<{ response: Response; body: unknown }> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const response = await this.fetchImpl(url, { ...init, signal: controller.signal });
      const body = parseBody(await response.text());
      return { response, body };
    } catch (err) {
      if (err instanceof BookingmoodChannelError) {
        throw err;
      }
      if (timedOut) {
        throw new BookingmoodChannelError(
          BOOKINGMOOD_NO_RESPONSE_STATUS,
          BOOKINGMOOD_TIMEOUT_CODE,
          'Bookingmood request timed out.',
        );
      }
      throw new BookingmoodChannelError(
        BOOKINGMOOD_NO_RESPONSE_STATUS,
        BOOKINGMOOD_NETWORK_ERROR_CODE,
        'Bookingmood request failed before a response arrived.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private readTimeoutMs(): number {
    return this.timeouts.readMs ?? BOOKINGMOOD_DEFAULT_TIMEOUT_MS;
  }

  private writeTimeoutMs(): number {
    return this.timeouts.writeMs ?? BOOKINGMOOD_WRITE_TIMEOUT_MS;
  }

  private async requestJson<T>(
    channelId: string,
    path: string,
    init: RequestInit = {},
    timeoutMs: number = this.readTimeoutMs(),
  ): Promise<T> {
    assertBookingmoodChannelAllowed(channelId);

    const { response, body } = await this.fetchWithTimeout(
      `${BOOKINGMOOD_PUBLIC_API_BASE}${path}`,
      {
        ...init,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(init.headers ?? {}),
        },
      },
      timeoutMs,
    );

    if (response.status === 429) {
      throw mapChannelErrorResponse(429, body ?? { code: 'rate_limited', message: 'Too many requests.' });
    }

    if (!response.ok) {
      throw mapChannelErrorResponse(response.status, body);
    }

    return body as T;
  }

  /** `/bookings/:id/*` routes: the booking secret is the bearer token. */
  private async bookingRequest<T>(
    path: string,
    secret: string,
    init: { method: 'GET' | 'POST'; body?: string },
    timeoutMs: number,
  ): Promise<T> {
    const { response, body } = await this.fetchWithTimeout(
      `${BOOKINGMOOD_PUBLIC_API_BASE}${path}`,
      {
        method: init.method,
        headers: {
          Accept: 'application/json',
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          Authorization: `Bearer ${secret}`,
        },
        ...(init.body !== undefined ? { body: init.body } : {}),
      },
      timeoutMs,
    );
    if (response.status === 429) {
      throw mapChannelErrorResponse(429, body ?? { code: 'rate_limited', message: 'Too many requests.' });
    }
    if (!response.ok) {
      throw mapChannelErrorResponse(response.status, body);
    }
    return body as T;
  }

  getChannel(channelId: string): Promise<BookingmoodChannelPayload> {
    return this.requestJson<BookingmoodChannelPayload>(channelId, `/channels/${channelId}`, {
      method: 'GET',
    });
  }

  getAvailability(channelId: string, productIds: string[]): Promise<BookingmoodProductAvailability[]> {
    const params = new URLSearchParams();
    for (const id of productIds) {
      params.append('product_ids', id);
    }
    return this.requestJson<BookingmoodProductAvailability[]>(
      channelId,
      `/channels/${channelId}/availability?${params.toString()}`,
      { method: 'GET' },
    );
  }

  validateCart(
    channelId: string,
    items: BookingmoodCartItemRequest[],
  ): Promise<BookingmoodCartValidateResult> {
    return this.requestJson<unknown>(channelId, `/channels/${channelId}/cart/validate`, {
      method: 'POST',
      body: JSON.stringify({ coupon_codes: [], items }),
    }).then((body) => parseCartValidateResponse(body));
  }

  /**
   * Creates a real booking. Gated by {@link BOOKINGMOOD_CHANNEL_CHECKOUT_ENABLED}; throws before any network I/O when off.
   */
  cartCheckout(
    channelId: string,
    items: BookingmoodCartItemRequest[],
    turnstileToken: string,
  ): Promise<BookingmoodCheckoutResult> {
    assertChannelCheckoutEnabled();
    assertBookingmoodChannelAllowed(channelId);
    return this.checkoutViaWorker(channelId, items, turnstileToken);
  }

  private async checkoutViaWorker(
    channelId: string,
    items: BookingmoodCartItemRequest[],
    turnstileToken: string,
  ): Promise<BookingmoodCheckoutResult> {
    const base = environment.apiBaseUrl?.replace(/\/$/, '') ?? '';
    const path = '/api/channel/checkout';
    const url = base ? `${base}${path}` : path;

    const { response, body } = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ channelId, items, turnstileToken }),
      },
      this.writeTimeoutMs(),
    );

    if (response.status === 429) {
      throw mapChannelErrorResponse(429, body ?? { code: 'rate_limited', message: 'Too many requests.' });
    }
    if (!response.ok) {
      throw mapChannelErrorResponse(response.status, body);
    }

    return body as BookingmoodCheckoutResult;
  }

  getBooking(bookingId: string, secret: string): Promise<BookingmoodBookingRecord> {
    return this.bookingRequest<BookingmoodBookingRecord>(
      `/bookings/${bookingId}`,
      secret,
      { method: 'GET' },
      this.readTimeoutMs(),
    );
  }

  payBooking(bookingId: string, secret: string): Promise<{ payment_url?: string | null }> {
    assertChannelCheckoutEnabled();
    return this.bookingRequest<{ payment_url?: string | null }>(
      `/bookings/${bookingId}/pay`,
      secret,
      { method: 'POST', body: JSON.stringify({ language: 'en-US' }) },
      this.writeTimeoutMs(),
    );
  }

  /** Cancels a booking that is still waiting for payment (`409 booking_not_pending` otherwise). */
  cancelBooking(bookingId: string, secret: string): Promise<void> {
    assertChannelCheckoutEnabled();
    return this.bookingRequest<unknown>(
      `/bookings/${bookingId}/cancel`,
      secret,
      { method: 'POST' },
      this.writeTimeoutMs(),
    ).then(() => undefined);
  }
}

export {
  assertBookingmoodChannelAllowed,
  BookingmoodChannelAllowlistError,
  assertChannelCheckoutEnabled,
  ChannelCheckoutDisabledError,
};
