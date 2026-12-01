import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import {
  allowlistedProductIds,
  BookingWorkerEnv,
  hasBookingmoodApiKey,
} from './booking-config';
import { normalizeEnvUuid } from './bookingmood-capacity-env';
import { BookingmoodClient, HttpError } from './bookingmood-client';

/** Site-wide ceiling when Bookingmood capacity cannot be read. */
export const MAX_GUESTS = CABIN_CONFIG.maxGuestsPerCabin;

export const PRODUCT_GUEST_CAPACITY_SELECT = 'id,capacity';

const CACHE_MS = 5 * 60_000;

interface CachedCapacityMax {
  fetchedAt: number;
  maxAdults: number;
}

const cache = new Map<string, CachedCapacityMax>();

export function resetGuestCapacityCacheForTests(): void {
  cache.clear();
}

function capacityMaxForProduct(
  row: unknown,
  productId: string,
  groupId: string,
): number | null {
  if (!row || typeof row !== 'object') {
    return null;
  }
  const record = row as Record<string, unknown>;
  if (record['id'] !== productId) {
    return null;
  }
  const capacity = record['capacity'];
  if (!capacity || typeof capacity !== 'object') {
    return null;
  }
  const group = (capacity as Record<string, unknown>)[groupId];
  if (!group || typeof group !== 'object') {
    return null;
  }
  const max = (group as Record<string, unknown>)['max'];
  if (typeof max !== 'number' || !Number.isFinite(max) || max < 1) {
    return null;
  }
  return Math.floor(max);
}

async function loadCapacityMaxAcrossProducts(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  groupId: string,
): Promise<number | null> {
  const productIds = allowlistedProductIds(env);
  if (productIds.length === 0) {
    return null;
  }

  const cacheKey = `${groupId}:${productIds.sort().join(',')}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) {
    return cached.maxAdults;
  }

  const rows = await client.listProducts(PRODUCT_GUEST_CAPACITY_SELECT, productIds);
  const maxes: number[] = [];
  for (const productId of productIds) {
    const row = rows.find(
      (item) => item && typeof item === 'object' && (item as Record<string, unknown>)['id'] === productId,
    );
    const max = capacityMaxForProduct(row, productId, groupId);
    if (max != null) {
      maxes.push(max);
    }
  }

  if (maxes.length === 0) {
    return null;
  }

  const maxAdults = Math.min(MAX_GUESTS, Math.min(...maxes));
  cache.set(cacheKey, { fetchedAt: Date.now(), maxAdults });
  return maxAdults;
}

/**
 * Resolve the allowed adult count from Bookingmood product `capacity` for the Worker capacity group,
 * or fall back to {@link MAX_GUESTS} when unconfigured or lookup fails (fail-open to site config).
 */
export async function resolveMaxAdults(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
): Promise<number> {
  const groupId = normalizeEnvUuid(env.BOOKINGMOOD_CAPACITY_GROUP_ID);
  if (!groupId || !hasBookingmoodApiKey(env) || allowlistedProductIds(env).length === 0) {
    return MAX_GUESTS;
  }

  try {
    const fromBookingmood = await loadCapacityMaxAcrossProducts(client, env, groupId);
    if (fromBookingmood == null) {
      return MAX_GUESTS;
    }
    return Math.max(1, fromBookingmood);
  } catch {
    return MAX_GUESTS;
  }
}

export function assertAdultsCount(adults: unknown, maxAdults: number): void {
  if (typeof adults !== 'number' || !Number.isInteger(adults)) {
    throw new HttpError(400, `Guest count must be a whole number from 1 to ${maxAdults}.`);
  }
  if (adults < 1 || adults > maxAdults) {
    throw new HttpError(400, `Guest count must be a whole number from 1 to ${maxAdults}.`);
  }
}

export async function assertAdultsAllowed(
  adults: unknown,
  client: BookingmoodClient,
  env: BookingWorkerEnv,
): Promise<number> {
  if (typeof adults !== 'number' || !Number.isInteger(adults) || adults < 1 || adults > MAX_GUESTS) {
    throw new HttpError(400, `Guest count must be a whole number from 1 to ${MAX_GUESTS}.`);
  }

  const maxAdults = await resolveMaxAdults(client, env);
  if (adults > maxAdults) {
    throw new HttpError(400, `Guest count must be a whole number from 1 to ${maxAdults}.`);
  }
  return adults;
}