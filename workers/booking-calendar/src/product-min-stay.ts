import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { BookingWorkerEnv } from './booking-config';
import { BookingmoodClient, HttpError } from './bookingmood-client';

/** GET /products — `price_calendar_entries.min_duration` is Bookingmood's per-product minimum stay (nights). */
export const PRODUCT_MIN_STAY_SELECT = 'id,price_calendar_entries';

const CACHE_MS = 5 * 60_000;

export interface ProductPriceCalendarEntry {
  min_duration?: number;
  intervals?: string;
}

interface CachedProductMinStay {
  fetchedAt: number;
  entries: ProductPriceCalendarEntry[];
}

const cache = new Map<string, CachedProductMinStay>();

export function resetProductMinStayCacheForTests(): void {
  cache.clear();
}

function entryCoversArrival(entry: ProductPriceCalendarEntry, arrivalKey: string): boolean {
  const raw = entry.intervals;
  if (!raw || typeof raw !== 'string') {
    return true;
  }
  const match = raw.match(/\{\[([^,]+),([^)\]]+)\)\}/);
  if (!match) {
    return true;
  }
  const start = match[1].trim().slice(0, 10);
  const end = match[2].trim().slice(0, 10);
  return arrivalKey >= start && arrivalKey < end;
}

export function minNightsFromCalendarEntries(
  entries: ProductPriceCalendarEntry[],
  arrivalKey: string,
  absoluteFloor: number,
): number {
  const applicable = entries.filter((entry) => entryCoversArrival(entry, arrivalKey));
  const pool = applicable.length > 0 ? applicable : entries;
  let maxMin = absoluteFloor;
  for (const entry of pool) {
    if (typeof entry.min_duration === 'number' && entry.min_duration > 0) {
      maxMin = Math.max(maxMin, Math.floor(entry.min_duration));
    }
  }
  return maxMin;
}

function parseProductMinStayRows(rows: unknown[], productId: string): ProductPriceCalendarEntry[] {
  const row = rows.find(
    (item) =>
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>)['id'] === productId,
  ) as Record<string, unknown> | undefined;
  const entries = row?.['price_calendar_entries'];
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries as ProductPriceCalendarEntry[];
}

export async function loadProductPriceCalendarEntries(
  client: BookingmoodClient,
  productId: string,
): Promise<ProductPriceCalendarEntry[]> {
  const cached = cache.get(productId);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) {
    return cached.entries;
  }

  const rows = await client.listProducts(PRODUCT_MIN_STAY_SELECT, [productId]);
  const entries = parseProductMinStayRows(rows, productId);
  cache.set(productId, { fetchedAt: Date.now(), entries });
  return entries;
}

/** Fail-closed: 503 when Bookingmood product min-stay cannot be loaded (no checkout/quote guess). */
export async function minNightsForProductAtCheckIn(
  client: BookingmoodClient,
  _env: BookingWorkerEnv,
  productId: string,
  arrivalKey: string,
): Promise<number> {
  try {
    const entries = await loadProductPriceCalendarEntries(client, productId);
    if (entries.length === 0) {
      throw new HttpError(
        503,
        'Unable to verify minimum stay for this cabin. Try again in a few minutes or contact the host.',
      );
    }
    return minNightsFromCalendarEntries(entries, arrivalKey, CABIN_CONFIG.minNights);
  } catch (error) {
    if (error instanceof HttpError && error.status === 503) {
      throw error;
    }
    throw new HttpError(
      503,
      'Unable to verify minimum stay for this cabin. Try again in a few minutes or contact the host.',
    );
  }
}

export async function strictestMinNightsForProducts(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  productIds: string[],
  arrivalKey: string,
): Promise<number> {
  if (productIds.length === 0) {
    return CABIN_CONFIG.minNights;
  }
  let maxMin = CABIN_CONFIG.minNights;
  for (const productId of productIds) {
    const min = await minNightsForProductAtCheckIn(client, env, productId, arrivalKey);
    maxMin = Math.max(maxMin, min);
  }
  return maxMin;
}