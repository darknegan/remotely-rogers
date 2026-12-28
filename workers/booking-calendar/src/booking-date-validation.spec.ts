import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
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
});