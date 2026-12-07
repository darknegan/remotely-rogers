import { eachNight, parseDateKey } from '../../../src/app/core/utils/date-utils';
import { BookingWorkerEnv } from './booking-config';
import { BookingmoodClient, HttpError } from './bookingmood-client';
import {
  BOOKINGMOOD_MIN_STAY_FLOOR,
  loadProductPriceCalendarEntries,
  lookupProductMinStayAtCheckIn,
  minNightsFromCalendarEntries,
  quoteMinStayForProducts,
} from './product-min-stay';
import { productIdForCabin } from './booking-config';

export function nightsBetween(arrivalKey: string, departureKey: string): number {
  const arrival = parseDateKey(arrivalKey);
  const departure = parseDateKey(departureKey);
  return eachNight(arrival, departure).length;
}

export function assertMinimumStay(
  arrivalKey: string,
  departureKey: string,
  minNights: number,
  label?: string,
): void {
  const nights = nightsBetween(arrivalKey, departureKey);
  if (nights < minNights) {
    const prefix = label ? `${label}: ` : '';
    throw new HttpError(400, `${prefix}Minimum stay is ${minNights} nights.`);
  }
}

/** Enforce Bookingmood minimum stay when every product row was loaded; no-op when unverified (availability degrade). */
export async function enforceMinimumStayForQuoteWhenVerified(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  arrivalKey: string,
  departureKey: string,
  productIds: string[],
): Promise<{ minNights: number; minStayVerified: boolean }> {
  const quote = await quoteMinStayForProducts(client, env, productIds, arrivalKey);
  if (quote.verified) {
    assertMinimumStay(arrivalKey, departureKey, quote.minNights);
  }
  return { minNights: quote.minNights, minStayVerified: quote.verified };
}

export async function assertMinimumStayForCabinLine(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  cabinId: number,
  arrivalKey: string,
  departureKey: string,
  label?: string,
): Promise<void> {
  const productId = productIdForCabin(env, cabinId);
  if (!productId) {
    throw new HttpError(400, `${label ?? 'Cabin'} is not mapped to a Bookingmood product.`);
  }
  const lookup = await lookupProductMinStayAtCheckIn(client, productId, arrivalKey);
  if (lookup.verified) {
    assertMinimumStay(arrivalKey, departureKey, lookup.minNights, label);
  }
}

export async function minNightsForCabinAtCheckIn(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  cabinId: number,
  arrivalKey: string,
): Promise<{ minNights: number; verified: boolean }> {
  const productId = productIdForCabin(env, cabinId);
  if (!productId) {
    return { minNights: BOOKINGMOOD_MIN_STAY_FLOOR, verified: false };
  }
  return lookupProductMinStayAtCheckIn(client, productId, arrivalKey);
}

/**
 * Minimum nights for a check-in on each of the given dates (`YYYY-MM-DD`). A stay that starts on a
 * later date than the quote's first arrival can fall in another price-calendar season, so each
 * date gets the rule for its own arrival. Dates fall back to `fallbackMinNights` when the product
 * calendar cannot be read (the same degrade as {@link minNightsForCabinAtCheckIn}).
 */
export async function minNightsByArrivalForCabin(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  cabinId: number,
  arrivalKeys: string[],
  fallbackMinNights: number,
): Promise<Map<string, number>> {
  const byArrival = new Map<string, number>();
  const productId = productIdForCabin(env, cabinId);
  let entries: Awaited<ReturnType<typeof loadProductPriceCalendarEntries>> = [];
  if (productId) {
    try {
      entries = await loadProductPriceCalendarEntries(client, productId);
    } catch {
      entries = [];
    }
  }
  for (const key of arrivalKeys) {
    byArrival.set(
      key,
      entries.length > 0
        ? minNightsFromCalendarEntries(entries, key, BOOKINGMOOD_MIN_STAY_FLOOR)
        : fallbackMinNights,
    );
  }
  return byArrival;
}

/** @deprecated Use enforceMinimumStayForQuoteWhenVerified */
export async function assertMinimumStayForQuote(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  arrivalKey: string,
  departureKey: string,
  productIds: string[],
): Promise<number> {
  const result = await enforceMinimumStayForQuoteWhenVerified(
    client,
    env,
    arrivalKey,
    departureKey,
    productIds,
  );
  return result.minNights;
}