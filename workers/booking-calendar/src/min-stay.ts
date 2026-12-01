import { eachNight, parseDateKey } from '../../../src/app/core/utils/date-utils';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { BookingWorkerEnv } from './booking-config';
import { BookingmoodClient, HttpError } from './bookingmood-client';
import { minNightsForProductAtCheckIn, strictestMinNightsForProducts } from './product-min-stay';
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

export async function assertMinimumStayForQuote(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  arrivalKey: string,
  departureKey: string,
  productIds: string[],
): Promise<number> {
  const minNights = await strictestMinNightsForProducts(client, env, productIds, arrivalKey);
  assertMinimumStay(arrivalKey, departureKey, minNights);
  return minNights;
}

export async function assertMinimumStayForCabinLine(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  cabinId: number,
  arrivalKey: string,
  departureKey: string,
  label?: string,
): Promise<number> {
  const productId = productIdForCabin(env, cabinId);
  if (!productId) {
    throw new HttpError(400, `${label ?? 'Cabin'} is not mapped to a Bookingmood product.`);
  }
  const minNights = await minNightsForProductAtCheckIn(client, env, productId, arrivalKey);
  assertMinimumStay(arrivalKey, departureKey, minNights, label);
  return minNights;
}

export async function minNightsForCabinAtCheckIn(
  client: BookingmoodClient,
  env: BookingWorkerEnv,
  cabinId: number,
  arrivalKey: string,
): Promise<number> {
  const productId = productIdForCabin(env, cabinId);
  if (!productId) {
    return CABIN_CONFIG.minNights;
  }
  return minNightsForProductAtCheckIn(client, env, productId, arrivalKey);
}