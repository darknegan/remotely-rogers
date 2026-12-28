/**
 * Tab-scoped worker status tokens for webhook-backed GET /api/booking/status.
 * Keyed by booking reference — never put these tokens in URLs or guest-visible text.
 */

const KEY_PREFIX = 'rr_booking_status_token:';

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function saveBookingStatusToken(reference: string, token: string): void {
  const ref = reference.trim();
  const value = token.trim();
  if (!ref || !value) {
    return;
  }
  try {
    storage()?.setItem(`${KEY_PREFIX}${ref}`, value);
  } catch {
    // Storage blocked or full; status polling may fail on return from payment.
  }
}

export function loadBookingStatusToken(reference: string): string | null {
  const ref = reference.trim();
  if (!ref) {
    return null;
  }
  try {
    const value = storage()?.getItem(`${KEY_PREFIX}${ref}`)?.trim();
    return value || null;
  } catch {
    return null;
  }
}

export function clearBookingStatusToken(reference: string): void {
  const ref = reference.trim();
  if (!ref) {
    return;
  }
  try {
    storage()?.removeItem(`${KEY_PREFIX}${ref}`);
  } catch {
    // ignore
  }
}