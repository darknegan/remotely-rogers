import { BookingWorkerEnv } from './booking-config';
import { TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION } from '../../../src/app/core/booking/channel/turnstile.constants';

export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Cloudflare always-passes test secret — vitest / local wrangler `.dev.vars` only; never commit on Workers. */
export const TURNSTILE_ALWAYS_PASS_SECRET = '1x0000000000000000000000000000000AA';

export interface TurnstileVerifyResult {
  ok: boolean;
  status: number;
  userMessage: string;
}

interface SiteverifyResponse {
  success?: boolean;
  action?: string;
  hostname?: string;
  'error-codes'?: string[];
}

export type TurnstileSiteverifyFetch = (
  input: string,
  init: RequestInit,
) => Promise<Response>;

/** Exact production / test hosts allowed in Turnstile siteverify responses (no wildcards). */
export const BUILTIN_TURNSTILE_HOSTNAMES = [
  'remotelyrogers.com',
  'www.remotelyrogers.com',
  'remotely-rogers-booking.drakedavisdev.workers.dev',
  'remotely-rogers-booking-test.drakedavisdev.workers.dev',
] as const;

const LOCAL_REQUEST_HOSTNAMES = new Set(['localhost', '127.0.0.1']);

export function resolveTurnstileSecret(env: BookingWorkerEnv): string | null {
  const configured = env.TURNSTILE_SECRET_KEY?.trim();
  if (configured) {
    return configured;
  }
  return null;
}

export function allowedTurnstileHostnames(
  env: BookingWorkerEnv,
  requestHostname: string,
): Set<string> {
  const allowed = new Set<string>(BUILTIN_TURNSTILE_HOSTNAMES);

  for (const part of (env.TURNSTILE_ALLOWED_HOSTNAMES ?? '').split(',')) {
    const host = part.trim().toLowerCase();
    if (host) {
      allowed.add(host);
    }
  }

  const requestHost = requestHostname.trim().toLowerCase();
  if (LOCAL_REQUEST_HOSTNAMES.has(requestHost)) {
    allowed.add('localhost');
    allowed.add('127.0.0.1');
  }

  return allowed;
}

export function isTurnstileHostnameAllowed(hostname: string, allowed: Set<string>): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return allowed.has(normalized);
}

export async function verifyTurnstileToken(
  env: BookingWorkerEnv,
  token: string | undefined,
  remoteIp: string,
  requestHostname: string,
  fetchImpl: TurnstileSiteverifyFetch = globalThis.fetch.bind(globalThis),
): Promise<TurnstileVerifyResult> {
  const invalid = (userMessage: string, status = 403): TurnstileVerifyResult => ({
    ok: false,
    status,
    userMessage,
  });

  if (typeof token !== 'string' || !token.trim()) {
    return invalid('Complete the security check and try again.', 400);
  }
  if (token.length > 2048) {
    return invalid('Security check failed. Please refresh and try again.');
  }

  const secret = resolveTurnstileSecret(env);
  if (!secret) {
    return invalid('Checkout is temporarily unavailable. Please try again later.', 503);
  }

  let payload: SiteverifyResponse;
  try {
    const response = await fetchImpl(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret,
        response: token.trim(),
        remoteip: remoteIp,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return invalid('Security verification failed. Please try again.');
    }
    payload = (await response.json()) as SiteverifyResponse;
  } catch {
    return invalid('Security verification failed. Please try again.');
  }

  if (!payload.success) {
    return invalid('Security check failed or expired. Please try again.', 403);
  }

  if (payload.action !== TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION) {
    return invalid('Security check failed. Please refresh and try again.');
  }

  const hostname = payload.hostname?.trim().toLowerCase() ?? '';
  const allowedHosts = allowedTurnstileHostnames(env, requestHostname);
  if (!hostname || !isTurnstileHostnameAllowed(hostname, allowedHosts)) {
    return invalid('Security check failed. Please refresh and try again.');
  }

  return { ok: true, status: 200, userMessage: '' };
}