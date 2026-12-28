import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MAX_BOOKING_HORIZON_DAYS,
  MAX_STAY_NIGHTS,
  assertValidStayDateRange,
  todayDateKeyInChicago,
} from './booking-date-validation';
import { HttpError } from './bookingmood-client';

describe('assertValidStayDateRange', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-07-01T18:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects invalid calendar dates', () => {
    expect(() => assertValidStayDateRange('2026-02-31', '2026-03-01')).toThrow(HttpError);
  });

  it('rejects departure on or before arrival', () => {
    expect(() => assertValidStayDateRange('2027-07-10', '2027-07-10')).toThrow(HttpError);
    expect(() => assertValidStayDateRange('2027-07-12', '2027-07-10')).toThrow(HttpError);
  });

  it('rejects arrivals before Chicago today', () => {
    const today = todayDateKeyInChicago();
    expect(today).toBe('2027-07-01');
    expect(() => assertValidStayDateRange('2027-06-30', '2027-07-02')).toThrow(HttpError);
  });

  it('accepts a stay within the horizon', () => {
    expect(() => assertValidStayDateRange('2027-07-10', '2027-07-12')).not.toThrow();
  });

  it('rejects absurdly wide ranges without building night arrays', () => {
    expect(() => assertValidStayDateRange('0001-01-01', '9999-12-31')).toThrow(HttpError);
  });

  it('rejects stays longer than the maximum night cap', () => {
    const today = todayDateKeyInChicago();
    const arrival = today;
    const tooManyNights = new Date(parseStrictArrival(arrival));
    tooManyNights.setDate(tooManyNights.getDate() + MAX_STAY_NIGHTS + 1);
    const departure = formatKey(tooManyNights);
    expect(() => assertValidStayDateRange(arrival, departure)).toThrow(/cannot exceed/i);
  });

  it('rejects departure beyond the booking horizon', () => {
    const today = todayDateKeyInChicago();
    const pastHorizon = new Date(parseStrictArrival(today));
    pastHorizon.setDate(pastHorizon.getDate() + MAX_BOOKING_HORIZON_DAYS + 1);
    const departure = formatKey(pastHorizon);
    expect(() => assertValidStayDateRange(today, departure)).toThrow(/booking window/i);
  });

  it('trims whitespace before comparing to today and horizon', () => {
    expect(() => assertValidStayDateRange(' 2027-07-10 ', ' 2027-07-12 ')).not.toThrow();
    expect(() => assertValidStayDateRange(' 2027-06-30 ', ' 2027-07-02 ')).toThrow(HttpError);
  });
});

function parseStrictArrival(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}