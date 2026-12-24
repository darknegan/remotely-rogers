import { BookingmoodCartItemRequest } from '../../../src/app/core/booking/channel/bookingmood-channel.types';
import { PublicBookingStatus } from '../../../src/app/core/models/booking.models';
import { BookingWorkerEnv, isBookingWriteEnabled } from './booking-config';
import { buildAvailabilityResponse, listPublicProducts } from './availability';
import { handleBookingmoodWebhook } from './bookingmood-webhook';
import { getPublicBookingStatusFromCoordinator } from './booking-status-coordinator';
import { BookingmoodClient, HttpError, requireBookingmoodClient } from './bookingmood-client';
import { createChannelBookingCheckout } from './channel-checkout';
import {
  clientIp,
  enforceCheckoutRateLimit,
  enforceRateLimit,
  strictRateLimitClientIp,
} from './rate-limit';
import { verifyTurnstileToken } from './turnstile';

export { BookingCoordinator } from './booking-coordinator';

/** Must match enforcing Content-Security-Policy in public/_headers (see tools/security-headers.constants.mjs). */
const FRAME_ANCESTORS =
  "frame-ancestors 'self' https://remotelyrogers.com https://www.remotelyrogers.com";

const SITE_WORKER_ORIGIN = 'https://remotely-rogers-web.drakedavisdev.workers.dev';

function isAllowedBrowserOrigin(origin: string): boolean {
  return (
    origin === 'https://remotelyrogers.com' ||
    origin === 'https://www.remotelyrogers.com' ||
    origin === SITE_WORKER_ORIGIN ||
    /^http:\/\/localhost:\d+$/.test(origin)
  );
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = isAllowedBrowserOrigin(origin);

  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'https://remotelyrogers.com',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key',
  };
}

function withEmbedHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', FRAME_ANCESTORS);
  headers.delete('X-Frame-Options');
  if (new URL(request.url).hostname.endsWith('.workers.dev')) {
    headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function json(
  request: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(body, {
    status,
    headers: {
      ...corsHeaders(request),
      'Cache-Control': 'no-store',
      ...(extraHeaders ?? {}),
    },
  });
}

function requestOrigin(request: Request): string {
  const origin = request.headers.get('Origin');
  if (origin && isAllowedBrowserOrigin(origin)) {
    return origin;
  }

  return new URL(request.url).origin;
}

export default {
  async fetch(request: Request, env: BookingWorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      if (url.pathname === '/api/availability' && request.method === 'POST') {
        const rate = await enforceRateLimit(env, clientIp(request), 'availability');
        if (!rate.allowed) {
          return json(
            request,
            { error: 'Too many requests.' },
            429,
            rate.retryAfterSeconds
              ? { 'Retry-After': String(rate.retryAfterSeconds) }
              : undefined,
          );
        }

        const body = (await request.json()) as {
          arrival: string;
          departure: string;
          adults: number;
        };

        const client = env.BOOKINGMOOD_API_KEY?.trim()
          ? requireBookingmoodClient(env.BOOKINGMOOD_API_KEY)
          : new BookingmoodClient('offline');
        const result = await buildAvailabilityResponse(body, client, env, requestOrigin(request));
        return json(request, result);
      }

      if (url.pathname === '/api/products' && request.method === 'GET') {
        const client = requireBookingmoodClient(env.BOOKINGMOOD_API_KEY);
        const products = await listPublicProducts(client, env);
        return json(request, { products });
      }

      if (url.pathname === '/api/booking/public-config' && request.method === 'GET') {
        return json(request, {
          turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() ?? '',
        });
      }

      if (url.pathname === '/api/booking/status' && request.method === 'GET') {
        const reference = url.searchParams.get('reference')?.trim() ?? '';
        if (!reference) {
          throw new HttpError(400, 'reference query parameter is required.');
        }

        if (!env.BOOKING_COORDINATOR) {
          throw new HttpError(
            503,
            'Booking status lookup requires BOOKING_COORDINATOR durable object binding.',
          );
        }

        const status = await getPublicBookingStatusFromCoordinator(env, reference);
        const payload: PublicBookingStatus = status ?? {
          reference,
          paymentRecorded: false,
          bookingConfirmed: false,
          cancelled: false,
          updatedAt: new Date(0).toISOString(),
          verified: false,
        };

        return json(request, {
          ...payload,
          verified: !!status,
        });
      }

      if (url.pathname === '/api/checkout' && request.method === 'POST') {
        throw new HttpError(
          410,
          'Legacy group-cart checkout is retired. Use the channel checkout flow on /group-booking/checkout.',
        );
      }

      if (url.pathname === '/api/channel/checkout' && request.method === 'POST') {
        const clientKey = strictRateLimitClientIp(request);
        if (!clientKey) {
          throw new HttpError(403, 'Checkout requests must include a trusted client IP.');
        }

        if (!isBookingWriteEnabled(env)) {
          throw new HttpError(503, 'Live booking checkout is disabled on this worker.');
        }

        const rate = await enforceCheckoutRateLimit(env, clientKey, 'channel-checkout');
        if (!rate.allowed) {
          return json(
            request,
            { error: 'Too many checkout attempts. Please wait and try again.' },
            429,
            rate.retryAfterSeconds
              ? { 'Retry-After': String(rate.retryAfterSeconds) }
              : undefined,
          );
        }

        let body: {
          channelId?: string;
          items?: unknown;
          turnstileToken?: string;
        };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          throw new HttpError(400, 'Invalid JSON request body.');
        }
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          throw new HttpError(400, 'Invalid JSON request body.');
        }

        const turnstile = await verifyTurnstileToken(
          env,
          body.turnstileToken,
          clientKey,
          url.hostname,
        );
        if (!turnstile.ok) {
          return json(request, { error: turnstile.userMessage }, turnstile.status);
        }

        const result = await createChannelBookingCheckout(
          {
            channelId: body.channelId ?? '',
            items: (body.items ?? []) as BookingmoodCartItemRequest[],
          },
          env,
        );

        return json(request, result);
      }

      if (url.pathname === '/api/bookingmood/webhook' && request.method === 'POST') {
        const result = await handleBookingmoodWebhook(
          request,
          env.BOOKINGMOOD_WEBHOOK_SIGNING_SECRET,
          env,
        );
        return json(request, result);
      }

      if (url.pathname === '/api/stripe/webhook' && request.method === 'POST') {
        throw new HttpError(410, 'Legacy payment webhook route is retired.');
      }

      if (url.pathname === '/api/checkout/session' && request.method === 'GET') {
        throw new HttpError(410, 'Legacy checkout session route is retired.');
      }
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message =
        error instanceof Error ? error.message : 'Unable to process the booking request.';
      return json(request, { error: message }, status);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withEmbedHeaders(assetResponse, request);
  },
} satisfies ExportedHandler<BookingWorkerEnv>;
