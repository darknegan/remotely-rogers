import { parseDateKey } from '../../../src/app/core/utils/date-utils';
import { BookingWorkerEnv, allowlistedProductIds } from './booking-config';
import { BookingmoodClient } from './bookingmood-client';

/** GET /products — `price_calendar_entries.min_duration` is Bookingmood's per-product minimum stay (nights). */
export const PRODUCT_MIN_STAY_SELECT = 'id,price_calendar_entries';

/** Minimum nights when Bookingmood has no rule (or lookup failed). The site does not impose its own minimum. */
export const BOOKINGMOOD_MIN_STAY_FLOOR = 1;

const CACHE_MS = 5 * 60_000;

export interface ProductPriceCalendarEntry {
  min_duration?: number;
  intervals?: string;
}

export interface ProductMinStayResult {
  minNights: number;
  verified: boolean;
}

interface CachedProductMinStay {
  fetchedAt: number;
  entries: ProductPriceCalendarEntry[];
}

const cache = new Map<string, CachedProductMinStay>();

export function resetProductMinStayCacheForTests(): void {
  cache.clear();
}

function parseIntervalBounds(raw?: string): { start: string; end: string } | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }
  const match = raw.match(/\{\[([^,]+),([^)\]]+)\)\}/);
  if (!match) {
    return null;
  }
  return {
    start: match[1].trim().slice(0, 10),
    end: match[2].trim().slice(0, 10),
  };
}

function dayDiff(earlierKey: string, laterKey: string): number {
  const ms = parseDateKey(laterKey).getTime() - parseDateKey(earlierKey).getTime();
  return Math.round(ms / (24 * 60 * 60 * 1000));
}

function intervalDistanceToArrival(start: string, end: string, arrivalKey: string): number {
  if (arrivalKey >= start && arrivalKey < end) {
    return 0;
  }
  if (arrivalKey < start) {
    return dayDiff(arrivalKey, start);
  }
  return dayDiff(end, arrivalKey);
}

function maxMinDuration(entries: ProductPriceCalendarEntry[], absoluteFloor: number): number {
  let maxMin = absoluteFloor;
  for (const entry of entries) {
    if (typeof entry.min_duration === 'number' && entry.min_duration > 0) {
      maxMin = Math.max(maxMin, Math.floor(entry.min_duration));
    }
  }
  return maxMin;
}

/** Switch to `'nearest'` for the alternate gap pool. Compile-time constant. */
export type MinStayGapFallbackMode = 'nearest' | 'strictest';

export const MIN_STAY_GAP_FALLBACK_MODE: MinStayGapFallbackMode = 'strictest';

function entriesForGapFallback(
  universal: ProductPriceCalendarEntry[],
  bounded: Array<{ entry: ProductPriceCalendarEntry; start: string; end: string }>,
  arrivalKey: string,
  mode: MinStayGapFallbackMode,
): ProductPriceCalendarEntry[] {
  if (mode === 'strictest') {
    return [...universal, ...bounded.map((row) => row.entry)];
  }

  let nearestDist = Infinity;
  const nearest: ProductPriceCalendarEntry[] = [];
  for (const row of bounded) {
    const dist = intervalDistanceToArrival(row.start, row.end, arrivalKey);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest.length = 0;
      nearest.push(row.entry);
    } else if (dist === nearestDist) {
      nearest.push(row.entry);
    }
  }
  return nearest;
}

/**
 * Resolve minimum nights for check-in from Bookingmood calendar rows.
 *
 * When no `intervals` range contains the arrival, {@link MIN_STAY_GAP_FALLBACK_MODE} is a
 * compile-time constant. With **`strictest`**, the gap pool is every bounded entry plus universal
 * rows — the max `min_duration` across that product's seasons. In-season check-ins are unchanged.
 * Never below {@link BOOKINGMOOD_MIN_STAY_FLOOR} (1 night).
 */
export function minNightsFromCalendarEntries(
  entries: ProductPriceCalendarEntry[],
  arrivalKey: string,
  absoluteFloor: number,
): number {
  const universal: ProductPriceCalendarEntry[] = [];
  const bounded: Array<{ entry: ProductPriceCalendarEntry; start: string; end: string }> = [];

  for (const entry of entries) {
    const bounds = parseIntervalBounds(entry.intervals);
    if (!bounds) {
      universal.push(entry);
    } else {
      bounded.push({ entry, start: bounds.start, end: bounds.end });
    }
  }

  const covering = [
    ...universal,
    ...bounded
      .filter((row) => arrivalKey >= row.start && arrivalKey < row.end)
      .map((row) => row.entry),
  ];
  if (covering.length > 0) {
    return maxMinDuration(covering, absoluteFloor);
  }

  if (bounded.length === 0) {
    return maxMinDuration(universal, absoluteFloor);
  }

  const gapPool = entriesForGapFallback(universal, bounded, arrivalKey, MIN_STAY_GAP_FALLBACK_MODE);
  return maxMinDuration(gapPool, absoluteFloor);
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
  if (cached && cached.entries.length > 0 && Date.now() - cached.fetchedAt < CACHE_MS) {
    return cached.entries;
  }

  const rows = await client.listProducts(PRODUCT_MIN_STAY_SELECT, [productId]);
  const entries = parseProductMinStayRows(rows, productId);
  if (entries.length > 0) {
    cache.set(productId, { fetchedAt: Date.now(), entries });
  }
  return entries;
}

export async function lookupProductMinStayAtCheckIn(
  client: BookingmoodClient,
  productId: string,
  arrivalKey: string,
): Promise<ProductMinStayResult> {
  try {
    const entries = await loadProductPriceCalendarEntries(client, productId);
    if (entries.length === 0) {
      return { minNights: BOOKINGMOOD_MIN_STAY_FLOOR, verified: false };
    }
    return {
      minNights: minNightsFromCalendarEntries(entries, arrivalKey, BOOKINGMOOD_MIN_STAY_FLOOR),
      verified: true,
    };
  } catch (error) {
    console.error('bookingmood_min_stay_lookup_failed', {
      productId,
      message: error instanceof Error ? error.message : String(error),
    });
    return { minNights: BOOKINGMOOD_MIN_STAY_FLOOR, verified: false };
  }
}

/** @deprecated Use lookupProductMinStayAtCheckIn — checkout/availability paths differ on unverified. */
export async function minNightsForProductAtCheckIn(
  client: BookingmoodClient,
  _env: BookingWorkerEnv,
  productId: string,
  arrivalKey: string,
): Promise<number> {
  const result = await lookupProductMinStayAtCheckIn(client, productId, arrivalKey);
  return result.minNights;
}

export async function quoteMinStayForProducts(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  productIds: string[],
  arrivalKey: string,
): Promise<{ minNights: number; verified: boolean }> {
  if (productIds.length === 0) {
    return { minNights: BOOKINGMOOD_MIN_STAY_FLOOR, verified: false };
  }

  let maxMin = BOOKINGMOOD_MIN_STAY_FLOOR;
  let allVerified = true;
  for (const productId of productIds) {
    const result = await lookupProductMinStayAtCheckIn(client, productId, arrivalKey);
    maxMin = Math.max(maxMin, result.minNights);
    if (!result.verified) {
      allVerified = false;
    }
  }
  return { minNights: maxMin, verified: allVerified };
}

export async function strictestMinNightsForProducts(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  productIds: string[],
  arrivalKey: string,
): Promise<number> {
  const quote = await quoteMinStayForProducts(client, env, productIds, arrivalKey);
  return quote.minNights;
}