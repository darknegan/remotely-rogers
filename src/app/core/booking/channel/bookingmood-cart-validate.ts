import { BookingmoodCartValidateItem } from './bookingmood-channel.types';

export interface BookingmoodCartValidateResult {
  items: BookingmoodCartValidateItem[];
  /** Top-level `valid` from an envelope response; `null` when the API returned a bare array. */
  cartValid: boolean | null;
}

export function parseCartValidateResponse(raw: unknown): BookingmoodCartValidateResult {
  if (Array.isArray(raw)) {
    return { items: raw as BookingmoodCartValidateItem[], cartValid: null };
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    const cartValid = typeof record['valid'] === 'boolean' ? record['valid'] : null;
    for (const key of ['data', 'results', 'items'] as const) {
      const nested = record[key];
      if (Array.isArray(nested)) {
        return { items: nested as BookingmoodCartValidateItem[], cartValid };
      }
    }
  }

  return { items: [], cartValid: null };
}

export function isCartValidatePricingOk(result: BookingmoodCartValidateResult): boolean {
  if (result.cartValid === false) {
    return false;
  }
  if (result.items.length === 0) {
    return false;
  }
  return result.items.every(
    (row) => row.valid && row.occupancyMatch && row.availabilityMatch,
  );
}

/** @deprecated Use {@link parseCartValidateResponse}. */
export function coerceCartValidateRows(raw: unknown): unknown[] {
  return parseCartValidateResponse(raw).items;
}