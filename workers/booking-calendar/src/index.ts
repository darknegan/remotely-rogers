import { BookingmoodCartItemRequest } from '../../../src/app/core/booking/channel/bookingmood-channel.types';
import { PublicBookingStatus } from '../../../src/app/core/models/booking.models';
import { BookingWorkerEnv, isBookingWriteEnabled } from './booking-config';
import { buildAvailabilityResponse, listPublicProducts } from './availability';
import { handleBookingmoodWebhook } from './bookingmood-webhook';
import {
  getPublicBookingStatusFromCoordinator,
  seedPublicBookingStatus,
} from './booking-status-coordinator';
import {
  assertValidBookingReference,
  issueBookingStatusToken,
  verifyBookingStatusToken,
} from './booking-status-token';
import { BookingmoodClient, HttpError, requireBookingmoodClient } from './bookingmood-client';
import { createChannelBookingCheckout } from './channel-checkout';
import { sendInquiry } from './inquiry';
import { readJsonObjectBody } from './read-json-body';
import { responseErrorForClient, GENERIC_SERVICE_UNAVAILABLE } from './safe-client-error';
import {
  assertTrustedClientIp,
  enforceApiRateLimit,
  enforceCheckoutRateLimit,
  strictRateLimitClientIp,
} from './rate-limit';
import { verifyTurnstileToken } from './turnstile';

export { BookingCoordinator } from './booking-coordinator';

/** Must match enforcing Content-Security-Policy in public/_headers (see tools/security-headers.constants.mjs). */
const FRAME_ANCESTORS =
  "frame-ancestors 'self' https://remotelyrogers.com https://www.remotelyrogers.com";

const SITE_WORKER_ORIGIN = 'https://remotely-rogers-web.drakedavisdev.workers.dev';
const PRODUCTS_CACHE_MAX_AGE_SEC = 120;

const STATUS_TOKEN_HEADER = 'X-Booking-Status-Token';

async function matchDefaultCache(request: Request): Promise<Response | undefined> {
  try {
    return (await caches.default.match(request)) ?? undefined;
  } catch {
    return undefined;
  }
}

async function putDefaultCache(request: Request, response: Response): Promise<void> {
  try {
    await caches.default.put(request, response);
  } catch {
    // Cache API is optional in local tests.
  }
}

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
    'Access-Control-Allow-Headers': `Content-Type, Idempotency-Key, ${STATUS_TOKEN_HEADER}`,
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

function rateLimitDeniedResponse(
  request: Request,
  result: { retryAfterSeconds?: number; serviceUnavailable?: boolean },
): Response {
  if (result.serviceUnavailable) {
    return json(request, { error: GENERIC_SERVICE_UNAVAILABLE }, 503);
  }

  return json(
    request,
    { error: 'Too many requests.' },
    429,
    result.retryAfterSeconds ? { 'Retry-After': String(result.retryAfterSeconds) } : undefined,
  );
}

export default {
  async fetch(
    request: Request,
    env: BookingWorkerEnv,
    ctx?: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      if (url.pathname === '/api/availability' && request.method === 'POST') {
        const clientKey = assertTrustedClientIp(request);
        const rate = await enforceApiRateLimit(env, clientKey, 'availability');
        if (!rate.allowed) {
          return rateLimitDeniedResponse(request, rate);
        }

        const body = await readJsonObjectBody(request);
        const arrival = String(body['arrival'] ?? '');
        const departure = String(body['departure'] ?? '');
        const adultsRaw = body['adults'];
        if (typeof adultsRaw !== 'number' || !Number.isInteger(adultsRaw)) {
          throw new HttpError(400, 'Guest count must be a whole number.');
        }
        const adults = adultsRaw;

        const client = env.BOOKINGMOOD_API_KEY?.trim()
          ? requireBookingmoodClient(env.BOOKINGMOOD_API_KEY)
          : new BookingmoodClient('offline');
        const result = await buildAvailabilityResponse(
          { arrival, departure, adults },
          client,
          env,
          requestOrigin(request),
        );
        return json(request, result);
      }

      if (url.pathname === '/api/products' && request.method === 'GET') {
        const clientKey = assertTrustedClientIp(request);
        const rate = await enforceApiRateLimit(env, clientKey, 'products');
        if (!rate.allowed) {
          return rateLimitDeniedResponse(request, rate);
        }

        const cacheKey = new Request(`${url.origin}${url.pathname}`, { method: 'GET' });
        const cached = await matchDefaultCache(cacheKey);
        if (cached) {
          const headers = new Headers(cached.headers);
          for (const [key, value] of Object.entries(corsHeaders(request))) {
            headers.set(key, value);
          }
          return new Response(cached.body, { status: cached.status, headers });
        }

        const client = requireBookingmoodClient(env.BOOKINGMOOD_API_KEY);
        const products = await listPublicProducts(client, env);
        const response = json(request, { products }, 200, {
          'Cache-Control': `public, max-age=${PRODUCTS_CACHE_MAX_AGE_SEC}`,
        });
        const cacheWrite = putDefaultCache(cacheKey, response.clone());
        if (ctx) {
          ctx.waitUntil(cacheWrite);
        } else {
          void cacheWrite;
        }
        return response;
      }

      if (url.pathname === '/api/booking/public-config' && request.method === 'GET') {
        return json(request, {
          turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() ?? '',
        });
      }

      if (url.pathname === '/api/booking/status' && request.method === 'GET') {
        const clientKey = assertTrustedClientIp(request);
        const rate = await enforceApiRateLimit(env, clientKey, 'booking-status');
        if (!rate.allowed) {
          return rateLimitDeniedResponse(request, rate);
        }

        const referenceParam = url.searchParams.get('reference') ?? '';
        const reference = referenceParam.trim()
          ? assertValidBookingReference(referenceParam)
          : null;
        if (!reference) {
          throw new HttpError(400, 'reference query parameter is required.');
        }

        const statusToken = request.headers.get(STATUS_TOKEN_HEADER)?.trim() ?? '';
        if (!statusToken) {
          throw new HttpError(401, 'Booking status token is required.');
        }

        const tokenValid = await verifyBookingStatusToken(env, reference, statusToken);
        if (!tokenValid) {
          throw new HttpError(403, 'Invalid booking status token.');
        }

        if (!env.BOOKING_COORDINATOR) {
          console.error('booking_worker_missing_booking_coordinator');
          throw new HttpError(503, 'Booking service is temporarily unavailable.');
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
          if (rate.serviceUnavailable) {
            return json(request, { error: GENERIC_SERVICE_UNAVAILABLE }, 503);
          }
          return json(
            request,
            { error: 'Too many checkout attempts. Please wait and try again.' },
            429,
            rate.retryAfterSeconds
              ? { 'Retry-After': String(rate.retryAfterSeconds) }
              : undefined,
          );
        }

        const body = await readJsonObjectBody(request);
        const turnstileToken =
          typeof body['turnstileToken'] === 'string' ? body['turnstileToken'] : undefined;

        const turnstile = await verifyTurnstileToken(
          env,
          turnstileToken,
          clientKey,
          url.hostname,
        );
        if (!turnstile.ok) {
          return json(request, { error: turnstile.userMessage }, turnstile.status);
        }

        const result = await createChannelBookingCheckout(
          {
            channelId: String(body['channelId'] ?? ''),
            items: body['items'] as BookingmoodCartItemRequest[],
          },
          env,
        );

        let statusToken: string | undefined;
        const reference = result.reference?.trim();
        if (reference) {
          try {
            await seedPublicBookingStatus(env, reference);
            statusToken = await issueBookingStatusToken(env, reference);
          } catch (error) {
            console.error('booking_status_token_issue_failed', {
              reference,
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }

        return json(request, {
          ...result,
          ...(statusToken ? { statusToken } : {}),
        });
      }

      if (url.pathname === '/api/inquiry' && request.method === 'POST') {
        const origin = request.headers.get('Origin') ?? '';
        if (origin !== url.origin && !isAllowedBrowserOrigin(origin)) {
          throw new HttpError(403, 'Inquiries must be sent from the Remotely Rogers website.');
        }

        const clientKey = assertTrustedClientIp(request);
        const rate = await enforceCheckoutRateLimit(env, clientKey, 'inquiry');
        if (!rate.allowed) {
          return rateLimitDeniedResponse(request, rate);
        }

        await sendInquiry(await readJsonObjectBody(request), env);
        return json(request, { sent: true });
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
      const { status, message } = responseErrorForClient(error);
      return json(request, { error: message }, status);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withEmbedHeaders(assetResponse, request);
  },
} satisfies ExportedHandler<BookingWorkerEnv>;