import { BookingWorkerEnv } from './booking-config';
import { HttpError } from './bookingmood-client';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
  /** When true, callers should respond with 503 (missing rate-limit binding). */
  serviceUnavailable?: boolean;
}

export async function enforceApiRateLimit(
  env: BookingWorkerEnv,
  clientKey: string,
  route: string,
): Promise<RateLimitResult> {
  return enforceNamedRateLimit(env.BOOKING_API_RATE_LIMIT, clientKey, route);
}

export async function enforceCheckoutRateLimit(
  env: BookingWorkerEnv,
  clientKey: string,
  route: string,
): Promise<RateLimitResult> {
  return enforceNamedRateLimit(env.BOOKING_CHECKOUT_RATE_LIMIT, clientKey, route);
}

async function enforceNamedRateLimit(
  binding: RateLimit | undefined,
  clientKey: string,
  route: string,
): Promise<RateLimitResult> {
  if (!binding) {
    return { allowed: false, serviceUnavailable: true };
  }

  const outcome = await binding.limit({ key: `${route}:${clientKey}` });
  if (outcome.success) {
    return { allowed: true };
  }

  return { allowed: false, retryAfterSeconds: 60 };
}

/** Prefer Cloudflare connecting IP only (never X-Forwarded-For). */
export function strictRateLimitClientIp(request: Request): string | null {
  const ip = request.headers.get('CF-Connecting-IP')?.trim();
  return ip || null;
}

export function assertTrustedClientIp(request: Request): string {
  const ip = strictRateLimitClientIp(request);
  if (!ip) {
    throw new HttpError(403, 'Requests must include a trusted client IP.');
  }
  return ip;
}