import { parseDateKey, toDateKey } from '../../../src/app/core/utils/date-utils';
import { HttpError } from './bookingmood-client';

export const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_STAY_NIGHTS = 60;
export const MAX_BOOKING_HORIZON_DAYS = 730;

const MS_PER_DAY = 86_400_000;

/** Calendar "today" for Remotely Rogers properties (America/Chicago). */
export function todayDateKeyInChicago(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) {
    return toDateKey(new Date());
  }
  return `${year}-${month}-${day}`;
}

export function parseStrictDateKey(key: string): Date | null {
  const trimmed = key.trim();
  if (!DATE_KEY_PATTERN.test(trimmed)) {
    return null;
  }

  const parsed = parseDateKey(trimmed);
  if (toDateKey(parsed) !== trimmed) {
    return null;
  }

  return parsed;
}

export function calendarDaysBetween(fromKey: string, toKey: string): number {
  const from = parseStrictDateKey(fromKey);
  const to = parseStrictDateKey(toKey);
  if (!from || !to) {
    return Number.NaN;
  }
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

export function assertValidStayDateRange(arrivalKey: string, departureKey: string): void {
  const trimmedArrival = arrivalKey.trim();
  const trimmedDeparture = departureKey.trim();

  const arrival = parseStrictDateKey(trimmedArrival);
  const departure = parseStrictDateKey(trimmedDeparture);

  if (!arrival || !departure) {
    throw new HttpError(400, 'Arrival and departure must be valid YYYY-MM-DD dates.');
  }

  if (departure <= arrival) {
    throw new HttpError(400, 'Departure must be after arrival.');
  }

  const todayKey = todayDateKeyInChicago();
  if (trimmedArrival < todayKey) {
    throw new HttpError(400, 'Arrival cannot be in the past.');
  }

  const horizonEnd = addDaysToDateKey(todayKey, MAX_BOOKING_HORIZON_DAYS);
  if (trimmedDeparture > horizonEnd) {
    throw new HttpError(400, 'Selected dates are outside the booking window.');
  }

  const nights = calendarDaysBetween(trimmedArrival, trimmedDeparture);
  if (!Number.isFinite(nights) || nights <= 0) {
    throw new HttpError(400, 'Departure must be after arrival.');
  }
  if (nights > MAX_STAY_NIGHTS) {
    throw new HttpError(400, `Stays cannot exceed ${MAX_STAY_NIGHTS} nights.`);
  }
}

function addDaysToDateKey(key: string, days: number): string {
  const base = parseStrictDateKey(key);
  if (!base) {
    return key;
  }
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return toDateKey(next);
}