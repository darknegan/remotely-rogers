import { BookingWorkerEnv } from './booking-config';

/** Drake can tune these via wrangler vars without code changes. */
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 60;
export const DEFAULT_CHECKOUT_RATE_LIMIT_MAX_REQUESTS = 5;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

export async function enforceRateLimit(
  env: BookingWorkerEnv,
  clientKey: string,
  route: string,
  options?: { maxRequests?: number },
): Promise<RateLimitResult> {
  if (!env.BOOKING_STATE) {
    return { allowed: true };
  }

  const windowMs = readPositiveInt(env.BOOKING_RATE_LIMIT_WINDOW_MS, DEFAULT_RATE_LIMIT_WINDOW_MS);
  const maxRequests =
    options?.maxRequests ??
    readPositiveInt(env.BOOKING_RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT_MAX_REQUESTS);
  const bucket = Math.floor(Date.now() / windowMs);
  const key = `rate:${route}:${clientKey}:${bucket}`;

  const current = Number((await env.BOOKING_STATE.get(key)) ?? '0');
  if (current >= maxRequests) {
    const elapsedInBucket = Date.now() % windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - elapsedInBucket) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  await env.BOOKING_STATE.put(key, String(current + 1), {
    expirationTtl: Math.ceil((windowMs * 2) / 1000),
  });

  return { allowed: true };
}

export function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

/** Checkout abuse controls must key only on Cloudflare's connecting IP (never X-Forwarded-For). */
export function strictRateLimitClientIp(request: Request): string | null {
  const ip = request.headers.get('CF-Connecting-IP')?.trim();
  return ip || null;
}

export async function enforceCheckoutRateLimit(
  env: BookingWorkerEnv,
  clientKey: string,
  route: string,
): Promise<RateLimitResult> {
  const checkoutMax = readPositiveInt(
    env.BOOKING_RATE_LIMIT_CHECKOUT_MAX,
    DEFAULT_CHECKOUT_RATE_LIMIT_MAX_REQUESTS,
  );
  return enforceRateLimit(env, clientKey, route, { maxRequests: checkoutMax });
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.floor(value);
}