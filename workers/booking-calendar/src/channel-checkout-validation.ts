import { BookingmoodCartItemRequest } from '../../../src/app/core/booking/channel/bookingmood-channel.types';
import { assertValidStayDateRange } from './booking-date-validation';
import { HttpError } from './bookingmood-client';

const UUID =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function assertValidChannelCheckoutItems(items: unknown): BookingmoodCartItemRequest[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Cart items are required.');
  }
  if (items.length > 6) {
    throw new HttpError(400, 'Too many cabins in one checkout request.');
  }

  const seenProducts = new Set<string>();
  const normalized: BookingmoodCartItemRequest[] = [];

  for (const raw of items) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new HttpError(400, 'Each cart item must be an object.');
    }

    const row = raw as Record<string, unknown>;
    const productId = String(row['product_id'] ?? '').trim();
    if (!UUID.test(productId)) {
      throw new HttpError(400, 'Each cart item must include a valid product_id.');
    }
    const productKey = productId.toLowerCase();
    if (seenProducts.has(productKey)) {
      throw new HttpError(400, 'Duplicate cabin product in checkout cart.');
    }
    seenProducts.add(productKey);

    const interval = row['interval'];
    if (!interval || typeof interval !== 'object' || Array.isArray(interval)) {
      throw new HttpError(400, 'Each cart item must include a stay interval.');
    }
    const start = String((interval as { start?: unknown }).start ?? '').trim();
    const end = String((interval as { end?: unknown }).end ?? '').trim();
    assertValidStayDateRange(start, end);

    normalized.push({
      ...(raw as BookingmoodCartItemRequest),
      product_id: productId,
      interval: { start, end },
    });
  }

  return normalized;
}