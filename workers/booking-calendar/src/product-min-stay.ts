import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { parseDateKey } from '../../../src/app/core/utils/date-utils';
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

/** Switch to `'strictest'` to use max `min_duration` across all entries when check-in is in a gap. */
export type MinStayGapFallbackMode = 'nearest' | 'strictest';

export const MIN_STAY_GAP_FALLBACK_MODE: MinStayGapFallbackMode = 'nearest';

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
 * When no `intervals` range contains the arrival, {@link MIN_STAY_GAP_FALLBACK_MODE} chooses the
 * pool. **`nearest`** takes the max `min_duration` among calendar entries whose interval is
 * closest to check-in (ties included). That is **looser** than the old max-across-all-entries
 * rule when check-in falls between seasons and a farther season has a higher minimum (e.g. 2 vs 7
 * in `product-min-stay.spec.ts`). Result never goes below `absoluteFloor` (`CABIN_CONFIG.minNights`).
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