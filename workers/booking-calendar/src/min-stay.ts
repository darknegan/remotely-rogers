import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { eachNight, parseDateKey } from '../../../src/app/core/utils/date-utils';
import { BookingWorkerEnv } from './booking-config';
import { HttpError } from './bookingmood-client';

export function minNightsForCabin(env: BookingWorkerEnv, cabinId: number): number {
  const override = parseMinNightsOverrides(env.BOOKINGMOOD_PRODUCT_MIN_NIGHTS)[cabinId];
  return override ?? CABIN_CONFIG.minNights;
}

function parseMinNightsOverrides(raw: string | undefined): Record<number, number> {
  if (!raw?.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, number>;
    const map: Record<number, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const id = Number(key);
      if (Number.isFinite(id) && Number.isFinite(value) && value > 0) {
        map[id] = Math.floor(value);
      }
    }
    return map;
  } catch {
    return {};
  }
}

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