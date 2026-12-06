import { BookingmoodCartItemRequest } from './bookingmood-channel.types';

function stable(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stable);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, inner]) => [key, stable(inner)]),
    );
  }
  return typeof value === 'string' ? value.trim() : value;
}

/** Non-cryptographic 53-bit string hash (cyrb53). Only used to compare contact details, never for security. */
function hashString(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Fingerprint of everything a booking is created from: product, dates and occupancy per item, plus
 * the guest's form values (name, email, phone, ...). The contact part is hashed so the key can be
 * persisted in sessionStorage without keeping guest details there.
 */
export function buildCartKey(items: BookingmoodCartItemRequest[]): string {
  const stay = JSON.stringify(
    items.map((item) => stable([item.product_id, item.interval, item.occupancy])),
  );
  const contact = hashString(JSON.stringify(items.map((item) => stable(item.form_values ?? {}))));
  return `${stay}#${contact}`;
}
