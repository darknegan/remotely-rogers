import { HttpError } from './bookingmood-client';

/** Bookingmood references observed in fixtures and production (alphanumeric, dash, dot). */
export const BOOKING_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const STATUS_TOKEN_BYTES = 32;
const STATUS_TOKEN_TTL_SEC = 60 * 60 * 24 * 30;

function kvKey(reference: string): string {
  return `bst:${reference.trim()}`;
}

export function assertValidBookingReference(reference: string): string {
  const trimmed = reference.trim();
  if (!trimmed || !BOOKING_REFERENCE_PATTERN.test(trimmed)) {
    throw new HttpError(400, 'Invalid booking reference.');
  }
  return trimmed;
}

export async function issueBookingStatusToken(
  env: { BOOKING_STATE?: KVNamespace },
  reference: string,
): Promise<string> {
  const ref = assertValidBookingReference(reference);
  if (!env.BOOKING_STATE) {
    throw new HttpError(503, 'Booking service is temporarily unavailable.');
  }

  const tokenBytes = crypto.getRandomValues(new Uint8Array(STATUS_TOKEN_BYTES));
  const token = bufferToBase64Url(tokenBytes);
  const digest = await sha256Hex(token);

  await env.BOOKING_STATE.put(kvKey(ref), digest, { expirationTtl: STATUS_TOKEN_TTL_SEC });
  return token;
}

export async function verifyBookingStatusToken(
  env: { BOOKING_STATE?: KVNamespace },
  reference: string,
  token: string,
): Promise<boolean> {
  const ref = assertValidBookingReference(reference);
  if (!env.BOOKING_STATE) {
    throw new HttpError(503, 'Booking service is temporarily unavailable.');
  }

  const trimmedToken = token.trim();
  if (!trimmedToken || trimmedToken.length > 512) {
    return false;
  }

  const expected = await env.BOOKING_STATE.get(kvKey(ref));
  if (!expected) {
    return false;
  }

  const actual = await sha256Hex(trimmedToken);
  return timingSafeEqualHex(expected, actual);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bufferToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}