/**
 * Tab-scoped (sessionStorage) memory of the in-progress channel booking, so a reload, a trip to
 * Stripe and back, or a visit to another route cannot make a second booking for the same cart.
 *
 * The booking `secret` is a bearer credential for that one booking. It is stored only while the
 * booking is in progress and must be cleared as soon as it is paid, expired, cancelled or unknown.
 * Never log a record from this module and never put its fields into guest-facing text.
 */

export const PENDING_BOOKING_STORAGE_KEY = 'rr.channelCheckout.pendingBooking.v1';
export const UNCONFIRMED_ATTEMPT_STORAGE_KEY = 'rr.channelCheckout.unconfirmedAttempt.v1';

/** Clock skew allowance before the local clock may declare a booking expired. */
export const PENDING_BOOKING_EXPIRY_GRACE_MS = 5 * 60 * 1000;
/** Upper bound when Bookingmood sent no expiry. */
export const PENDING_BOOKING_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** After a checkout whose outcome is unknown, do not POST again for the same cart for this long. */
export const UNCONFIRMED_ATTEMPT_COOLDOWN_MS = 60 * 1000;

export interface PendingChannelBooking {
  channelId: string;
  bookingId: string;
  reference: string | null;
  /** Epoch milliseconds, or null when Bookingmood sent none. */
  expiresAt: number | null;
  /** Fingerprint of the cart (stay + contact details hash) that created this booking. */
  cartKey: string;
  /** Booking bearer secret. Treat like a password. */
  secret: string | null;
  createdAt: number;
}

export interface UnconfirmedCheckoutAttempt {
  channelId: string;
  cartKey: string;
  at: number;
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    // Access can throw (blocked storage, sandboxed frames).
    return null;
  }
}

function readJson(key: string): Record<string, unknown> | null {
  const store = storage();
  if (!store) {
    return null;
  }
  try {
    const raw = store.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the in-memory guard still applies for this page view.
  }
}

function removeKey(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // ignore
  }
}

/** Bookingmood sends `payment_expiry_timestamp` as a number; accept seconds or milliseconds. */
export function normalizeExpiryMs(timestamp: number | null | undefined): number | null {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return null;
  }
  return timestamp < 100_000_000_000 ? timestamp * 1000 : timestamp;
}

export function isPendingBookingExpired(record: PendingChannelBooking, now: number): boolean {
  if (record.expiresAt !== null) {
    return now > record.expiresAt + PENDING_BOOKING_EXPIRY_GRACE_MS;
  }
  return now - record.createdAt > PENDING_BOOKING_MAX_AGE_MS;
}

export function savePendingBooking(record: PendingChannelBooking): void {
  writeJson(PENDING_BOOKING_STORAGE_KEY, record);
}

/** Returns the stored in-progress booking, or null. Drops (and wipes the secret of) stale records. */
export function loadPendingBooking(channelId: string, now: number): PendingChannelBooking | null {
  const raw = readJson(PENDING_BOOKING_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  const record: PendingChannelBooking | null =
    typeof raw['bookingId'] === 'string' &&
    raw['bookingId'] &&
    typeof raw['cartKey'] === 'string' &&
    typeof raw['channelId'] === 'string' &&
    typeof raw['createdAt'] === 'number'
      ? {
          channelId: raw['channelId'],
          bookingId: raw['bookingId'],
          reference: typeof raw['reference'] === 'string' ? raw['reference'] : null,
          expiresAt: typeof raw['expiresAt'] === 'number' ? raw['expiresAt'] : null,
          cartKey: raw['cartKey'],
          secret: typeof raw['secret'] === 'string' && raw['secret'] ? raw['secret'] : null,
          createdAt: raw['createdAt'],
        }
      : null;
  if (!record || record.channelId !== channelId || isPendingBookingExpired(record, now)) {
    clearPendingBooking();
    return null;
  }
  return record;
}

export function clearPendingBooking(): void {
  removeKey(PENDING_BOOKING_STORAGE_KEY);
}

export function saveUnconfirmedAttempt(attempt: UnconfirmedCheckoutAttempt): void {
  writeJson(UNCONFIRMED_ATTEMPT_STORAGE_KEY, attempt);
}

/** The recent checkout whose outcome is unknown for this exact cart, if still inside the cooldown. */
export function loadUnconfirmedAttempt(
  channelId: string,
  cartKey: string,
  now: number,
): UnconfirmedCheckoutAttempt | null {
  const raw = readJson(UNCONFIRMED_ATTEMPT_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  const at = raw['at'];
  if (typeof at !== 'number' || now - at >= UNCONFIRMED_ATTEMPT_COOLDOWN_MS || now < at - 1000) {
    clearUnconfirmedAttempt();
    return null;
  }
  if (raw['channelId'] !== channelId || raw['cartKey'] !== cartKey) {
    return null;
  }
  return { channelId, cartKey, at };
}

export function clearUnconfirmedAttempt(): void {
  removeKey(UNCONFIRMED_ATTEMPT_STORAGE_KEY);
}
