/** Result of parsing a group-booking status URL path. */
export type BookingStatusRoute =
  | { kind: 'not-status' }
  | { kind: 'invalid' }
  | { kind: 'booking'; bookingId: string };

const STATUS_PREFIX = '/group-booking/status/';

export function parseGroupBookingStatusRoute(pathname: string): BookingStatusRoute {
  const path = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  if (path === '/group-booking/status') {
    return { kind: 'invalid' };
  }
  if (!path.startsWith(STATUS_PREFIX)) {
    return { kind: 'not-status' };
  }
  const remainder = path.slice(STATUS_PREFIX.length);
  if (!remainder || remainder.includes('/')) {
    return { kind: 'invalid' };
  }
  let bookingId: string;
  try {
    bookingId = decodeURIComponent(remainder);
  } catch {
    return { kind: 'invalid' };
  }
  if (!bookingId.trim()) {
    return { kind: 'invalid' };
  }
  return { kind: 'booking', bookingId };
}

export function workersDevNoindexHeader(hostname: string): Record<string, string> {
  return hostname.endsWith('.workers.dev') ? { 'X-Robots-Tag': 'noindex, nofollow' } : {};
}