import { BookingWorkerEnv } from './booking-config';

const KV_PREFIX = 'checkout-indeterminate-fp:';

export const DEFAULT_INDETERMINATE_BLOCK_SEC = 120;

export function indeterminateBlockSeconds(env: BookingWorkerEnv): number {
  const raw = Number(env.BOOKING_INDETERMINATE_BLOCK_SEC);
  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_INDETERMINATE_BLOCK_SEC;
  }
  return Math.floor(raw);
}

export async function blockCheckoutFingerprint(
  env: BookingWorkerEnv,
  fingerprint: string,
): Promise<void> {
  if (!env.BOOKING_STATE?.put) {
    return;
  }
  await env.BOOKING_STATE.put(`${KV_PREFIX}${fingerprint}`, String(Date.now()), {
    expirationTtl: indeterminateBlockSeconds(env),
  });
}

export async function checkoutFingerprintBlocked(
  env: BookingWorkerEnv,
  fingerprint: string,
): Promise<boolean> {
  if (!env.BOOKING_STATE?.get) {
    return false;
  }
  const value = await env.BOOKING_STATE.get(`${KV_PREFIX}${fingerprint}`);
  return value != null;
}