import { describe, expect, it } from 'vitest';

import { nightCount } from '../../core/utils/date-utils';
import {
  EMPTY_RANGE,
  RangeCalendarDays,
  applyDayPick,
  buildMonth,
  checkoutVerdict,
  isUsablePrice,
  stayTotal,
  windowHasPrices,
} from './range-calendar.model';

const d = (day: number, month = 11, year = 2026) => new Date(year, month, day);
const TODAY = d(6);

/** Dec 11–12 reserved (nights), Fri/Sat check-ins need 2 nights, $132 every open night in Dec. */
function decemberDays(withPrices = true): RangeCalendarDays {
  const days: Record<string, { status?: 'unavailable'; price?: number; minNights?: number }> = {};
  for (let day = 1; day <= 31; day++) {
    const key = `2026-12-${String(day).padStart(2, '0')}`;
    const weekday = d(day).getDay();
    days[key] = {
      ...(withPrices ? { price: 132 } : {}),
      ...(weekday === 5 || weekday === 6 ? { minNights: 2 } : {}),
    };
  }
  days['2026-12-11'] = { status: 'unavailable' };
  days['2026-12-12'] = { status: 'unavailable' };
  return days;
}

describe('range calendar selection rules', () => {
  it('treats the second pick as the exclusive check-out (4 days picked = 3 nights)', () => {
    const days = decemberDays();
    const first = applyDayPick(EMPTY_RANGE, d(14), days, TODAY, 1);
    expect(first).toEqual({ kind: 'range', selection: { checkIn: d(14), checkOut: null } });
    const second = applyDayPick(
      first.kind === 'range' ? first.selection : EMPTY_RANGE,
      d(17),
      days,
      TODAY,
      1,
    );
    expect(second.kind).toBe('range');
    if (second.kind === 'range') {
      expect(second.selection).toEqual({ checkIn: d(14), checkOut: d(17) });
      expect(nightCount(second.selection.checkIn!, second.selection.checkOut!)).toBe(3);
      expect(stayTotal(days, second.selection)).toBe(396);
    }
  });

  it('restarts check-in when an earlier open day is picked before a check-out', () => {
    const result = applyDayPick({ checkIn: d(14), checkOut: null }, d(9), decemberDays(), TODAY, 1);
    expect(result).toEqual({ kind: 'range', selection: { checkIn: d(9), checkOut: null } });
  });

  it('starts a new stay after a finished range', () => {
    const result = applyDayPick({ checkIn: d(14), checkOut: d(17) }, d(20), decemberDays(), TODAY, 1);
    expect(result).toEqual({ kind: 'range', selection: { checkIn: d(20), checkOut: null } });
  });

  it('lets the first booked day after an open run be the check-out', () => {
    // Dec 9, 10 open; Dec 11 night is reserved, but checking out on Dec 11 is fine.
    expect(checkoutVerdict(decemberDays(), d(9), d(11), 1)).toBe('ok');
  });

  it('rejects a range across reserved nights and resets with a conflict', () => {
    const result = applyDayPick({ checkIn: d(9), checkOut: null }, d(14), decemberDays(), TODAY, 1);
    expect(result).toEqual({ kind: 'conflict', selection: EMPTY_RANGE });
  });

  it('keeps the range open when the pick is under the minimum stay', () => {
    const result = applyDayPick({ checkIn: d(18), checkOut: null }, d(19), decemberDays(), TODAY, 1);
    expect(result.kind).toBe('min-stay');
    if (result.kind === 'min-stay') {
      expect(result.minNights).toBe(2);
      expect(result.selection).toEqual({ checkIn: d(18), checkOut: null });
    }
    expect(applyDayPick({ checkIn: d(18), checkOut: null }, d(20), decemberDays(), TODAY, 1).kind).toBe('range');
  });

  it('ignores a click on the chosen check-out day instead of restarting check-in', () => {
    expect(applyDayPick({ checkIn: d(14), checkOut: d(17) }, d(17), decemberDays(), TODAY, 1)).toEqual({
      kind: 'ignored',
    });
    // Any other open day still starts a new range.
    expect(applyDayPick({ checkIn: d(14), checkOut: d(17) }, d(20), decemberDays(), TODAY, 1)).toEqual({
      kind: 'range',
      selection: { checkIn: d(20), checkOut: null },
    });
  });

  it('ignores past days and unavailable check-ins', () => {
    expect(applyDayPick(EMPTY_RANGE, d(3), decemberDays(), TODAY, 1)).toEqual({ kind: 'ignored' });
    expect(applyDayPick(EMPTY_RANGE, d(11), decemberDays(), TODAY, 1)).toEqual({ kind: 'ignored' });
  });
});

describe('range calendar prices', () => {
  it('shows prices only when every bookable visible day has one', () => {
    expect(windowHasPrices(decemberDays(), d(1), 1, TODAY)).toBe(true);
    // January has no data → hidden for a two-month window.
    expect(windowHasPrices(decemberDays(), d(1), 2, TODAY)).toBe(false);
    const gap = { ...decemberDays(), '2026-12-20': {} };
    expect(windowHasPrices(gap, d(1), 1, TODAY)).toBe(false);
    expect(windowHasPrices({}, d(1), 1, TODAY)).toBe(false);
  });

  it('treats 0, NaN and negative prices as unpriced', () => {
    const zero = { ...decemberDays(), '2026-12-20': { price: 0 } };
    expect(windowHasPrices(zero, d(1), 1, TODAY)).toBe(false);
    expect(stayTotal(zero, { checkIn: d(19), checkOut: d(21) })).toBeNull();
    const nan = { ...decemberDays(), '2026-12-15': { price: Number.NaN } };
    expect(stayTotal(nan, { checkIn: d(14), checkOut: d(17) })).toBeNull();
    expect(stayTotal({ '2026-12-14': { price: -5 } }, { checkIn: d(14), checkOut: d(15) })).toBeNull();
    expect(isUsablePrice(0)).toBe(false);
    expect(isUsablePrice(null)).toBe(false);
    expect(isUsablePrice(132)).toBe(true);
  });

  it('never renders a $0 cell', () => {
    const month = buildMonth(d(1), {
      days: { ...decemberDays(), '2026-12-20': { price: 0 } },
      selection: EMPTY_RANGE,
      minDate: TODAY,
      today: TODAY,
      minNights: 1,
      showPrices: true,
      readOnly: false,
      hoverKey: null,
      invalidKey: null,
      currency: 'USD',
    });
    const cell = month.weeks.flat().find((c) => c?.day === 20)!;
    expect(cell.price).toBeNull();
    expect(cell.sub).toBeNull();
  });

  it('returns no stay total when a night has no price', () => {
    expect(stayTotal(decemberDays(false), { checkIn: d(14), checkOut: d(17) })).toBeNull();
  });
});

describe('buildMonth', () => {
  const base = {
    days: decemberDays(),
    minDate: TODAY,
    today: TODAY,
    minNights: 1,
    showPrices: true,
    readOnly: false,
    hoverKey: null,
    invalidKey: null,
    currency: 'USD',
  };

  it('marks In / Out endpoints, the stay band, and joins the band across the row', () => {
    const month = buildMonth(d(1), { ...base, selection: { checkIn: d(14), checkOut: d(17) } });
    const cells = month.weeks.flat().filter((cell) => !!cell);
    const byDay = (day: number) => cells.find((cell) => cell!.day === day)!;
    expect(byDay(14).kind).toBe('check-in');
    expect(byDay(14).sub).toBe('In');
    expect(byDay(17).kind).toBe('check-out');
    expect(byDay(17).sub).toBe('Out');
    expect(byDay(15).kind).toBe('in-stay');
    expect(byDay(14).joinRight).toBe(true);
    expect(byDay(16).joinRight).toBe(true);
    expect(byDay(17).joinRight).toBe(false);
    expect(byDay(14).ariaLabel).toContain('check-in, selected');
  });

  it('labels past, today, unavailable and min-stay days without relying on colour', () => {
    const month = buildMonth(d(1), { ...base, selection: { checkIn: d(18), checkOut: null } });
    const cells = month.weeks.flat().filter((cell) => !!cell);
    const byDay = (day: number) => cells.find((cell) => cell!.day === day)!;
    expect(byDay(3).kind).toBe('past');
    expect(byDay(3).ariaLabel).toContain('past date');
    expect(byDay(6).today).toBe(true);
    expect(byDay(6).ariaLabel).toContain('today');
    expect(byDay(11).kind).toBe('unavailable');
    expect(byDay(11).ariaLabel).toContain('unavailable');
    expect(byDay(11).joinRight).toBe(true);
    expect(byDay(19).kind).toBe('min-stay');
    expect(byDay(19).sub).toBe('min 2');
    expect(byDay(19).selectable).toBe(false);
    expect(byDay(20).kind).toBe('available');
    expect(byDay(20).sub).toBe('$132');
  });

  it('starts weeks on Sunday with 6 rows', () => {
    const month = buildMonth(d(1), { ...base, selection: EMPTY_RANGE });
    expect(month.label).toBe('December 2026');
    expect(month.weeks).toHaveLength(6);
    // Dec 1 2026 is a Tuesday.
    expect(month.weeks[0][2]?.day).toBe(1);
    expect(month.weeks[0][1]).toBeNull();
  });
});
