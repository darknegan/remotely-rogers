import { addDays, nightCount, startOfDay, toDateKey } from '../../core/utils/date-utils';

/**
 * Reusable date-range calendar model (DES-5).
 *
 * The calendar is presentational: hosts pass availability, optional per-night prices and
 * min-stay, and get `RangeSelection` changes back. Selection rules match the multi-cabin grid
 * after #58/#59: the first click is check-in, the second click is the (exclusive) check-out day,
 * so picking Dec 10 then Dec 13 is 3 nights (Dec 10, 11, 12).
 */

/** Night status for a single date (the night that starts on that day). */
export type RangeCalendarNightStatus = 'available' | 'unavailable';

export interface RangeCalendarDayData {
  /** Missing = available. `unavailable` covers reserved, closed and blocked nights. */
  status?: RangeCalendarNightStatus;
  /** Price for the night starting on this day. Prices only render when every visible bookable day has one. */
  price?: number;
  /** Minimum nights for a stay that checks in on this day. */
  minNights?: number;
}

export type RangeCalendarDays = Readonly<Record<string, RangeCalendarDayData>>;

export type RangeCalendarState = 'ready' | 'loading' | 'error';

export interface RangeSelection {
  checkIn: Date | null;
  checkOut: Date | null;
}

export const EMPTY_RANGE: RangeSelection = { checkIn: null, checkOut: null };

/** Same copy as `RESERVED_STAY_RANGE_NOTICE` in booking-channel-calendar.ts. */
export const RANGE_CONFLICT_NOTICE =
  'Those dates include reserved or unavailable nights. Pick a different check-in and check-out.';

export type RangeDayKind =
  | 'past'
  | 'unavailable'
  | 'available'
  | 'check-in'
  | 'check-out'
  | 'in-stay'
  | 'min-stay'
  | 'conflict';

export interface RangeCalendarCell {
  date: Date;
  key: string;
  day: number;
  kind: RangeDayKind;
  today: boolean;
  /** Clicking/Enter does something useful (pick, re-pick). */
  selectable: boolean;
  price: number | null;
  minNights: number;
  /** Hover preview of the nights between check-in and the hovered check-out. */
  preview: 'none' | 'night' | 'end';
  /** Paint the 1px hairline to the right so ranges and blocked runs read as one band. */
  joinRight: boolean;
  /** The user just tried this day as a check-out below the minimum stay. */
  invalid: boolean;
  /** Short label under the numeral: "In", "Out", "min 2", or a price. */
  sub: string | null;
  ariaLabel: string;
}

export interface RangeCalendarMonth {
  key: string;
  label: string;
  first: Date;
  /** 6 rows × 7 columns; `null` for days outside the month. */
  weeks: (RangeCalendarCell | null)[][];
}

export interface RangeCalendarContext {
  days: RangeCalendarDays;
  selection: RangeSelection;
  minDate: Date;
  today: Date;
  /** Floor for min-stay (e.g. product minimum). Per-day `minNights` can raise it. */
  minNights: number;
  showPrices: boolean;
  readOnly: boolean;
  hoverKey: string | null;
  /** Day the user just tried as check-out below min-stay (outlined in rust). */
  invalidKey: string | null;
  currency: string;
}

const MONTH_LABEL = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const ARIA_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});
const SHORT_DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const SHORT_WEEKDAY_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

export function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

export function sameDay(a: Date | null, b: Date | null): boolean {
  return !!a && !!b && toDateKey(a) === toDateKey(b);
}

export function formatRangeShort(date: Date): string {
  return SHORT_DATE.format(date);
}

export function formatRangeWeekday(date: Date): string {
  return SHORT_WEEKDAY_DATE.format(date);
}

/** A usable nightly price: finite and above zero (the worker returns 0 when it cannot price). */
export function isUsablePrice(price: number | null | undefined): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0;
}

export function nightsLabel(nights: number): string {
  return nights === 1 ? '1 night' : `${nights} nights`;
}

export function formatMoney(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function nightIsUnavailable(days: RangeCalendarDays, date: Date): boolean {
  return days[toDateKey(date)]?.status === 'unavailable';
}

/** Min nights for a stay that checks in on `checkIn`. */
export function minNightsFor(days: RangeCalendarDays, checkIn: Date, floor: number): number {
  const perDay = days[toDateKey(checkIn)]?.minNights ?? 1;
  return Math.max(1, floor, perDay);
}

/** True when `date` (on or after `minDate`) can start a stay. */
export function canCheckIn(days: RangeCalendarDays, date: Date, minDate: Date): boolean {
  const day = startOfDay(date);
  return day >= startOfDay(minDate) && !nightIsUnavailable(days, day);
}

export type CheckoutVerdict = 'ok' | 'not-after' | 'conflict' | 'min-stay';

/**
 * Whether `checkOut` is a valid exclusive check-out for `checkIn`.
 * Every night from check-in up to (not including) check-out must be open; the check-out
 * day itself may be booked by the next guest.
 */
export function checkoutVerdict(
  days: RangeCalendarDays,
  checkIn: Date,
  checkOut: Date,
  minNightsFloor: number,
): CheckoutVerdict {
  const start = startOfDay(checkIn);
  const end = startOfDay(checkOut);
  if (end <= start) {
    return 'not-after';
  }
  for (let cursor = start; cursor < end; cursor = addDays(cursor, 1)) {
    if (nightIsUnavailable(days, cursor)) {
      return 'conflict';
    }
  }
  if (nightCount(start, end) < minNightsFor(days, start, minNightsFloor)) {
    return 'min-stay';
  }
  return 'ok';
}

export type PickResult =
  | { kind: 'range'; selection: RangeSelection }
  | { kind: 'min-stay'; selection: RangeSelection; minNights: number; attempted: Date }
  | { kind: 'conflict'; selection: RangeSelection }
  | { kind: 'ignored' };

/**
 * Applies one click (or Enter/Space) to the current selection.
 * - No check-in, or a finished range: an open day becomes the new check-in.
 * - Check-in set: a later day is the exclusive check-out; an earlier open day restarts.
 */
export function applyDayPick(
  selection: RangeSelection,
  date: Date,
  days: RangeCalendarDays,
  minDate: Date,
  minNightsFloor: number,
): PickResult {
  const day = startOfDay(date);
  if (day < startOfDay(minDate)) {
    return { kind: 'ignored' };
  }
  const { checkIn, checkOut } = selection;

  // The chosen check-out day is rendered aria-disabled; a click on it must not restart check-in.
  if (checkIn && checkOut && sameDay(day, startOfDay(checkOut))) {
    return { kind: 'ignored' };
  }

  if (!checkIn || checkOut) {
    if (!canCheckIn(days, day, minDate)) {
      return { kind: 'ignored' };
    }
    return { kind: 'range', selection: { checkIn: day, checkOut: null } };
  }

  if (day <= startOfDay(checkIn)) {
    if (!canCheckIn(days, day, minDate)) {
      return { kind: 'ignored' };
    }
    return { kind: 'range', selection: { checkIn: day, checkOut: null } };
  }

  const verdict = checkoutVerdict(days, checkIn, day, minNightsFloor);
  if (verdict === 'ok') {
    return { kind: 'range', selection: { checkIn, checkOut: day } };
  }
  if (verdict === 'min-stay') {
    return {
      kind: 'min-stay',
      selection: { checkIn, checkOut: null },
      minNights: minNightsFor(days, checkIn, minNightsFloor),
      attempted: day,
    };
  }
  return { kind: 'conflict', selection: EMPTY_RANGE };
}

/** True when every bookable (non-past, open) day in the window has a price. */
export function windowHasPrices(
  days: RangeCalendarDays,
  firstMonth: Date,
  monthCount: number,
  minDate: Date,
): boolean {
  const start = monthStart(firstMonth);
  const end = addMonths(start, monthCount);
  const floor = startOfDay(minDate);
  let priced = 0;
  for (let cursor = start; cursor < end; cursor = addDays(cursor, 1)) {
    if (cursor < floor) {
      continue;
    }
    const data = days[toDateKey(cursor)];
    if (data?.status === 'unavailable') {
      continue;
    }
    if (!isUsablePrice(data?.price)) {
      return false;
    }
    priced++;
  }
  return priced > 0;
}

/** Sum of nightly prices for the stay, or null when any night lacks a price. */
export function stayTotal(days: RangeCalendarDays, selection: RangeSelection): number | null {
  const { checkIn, checkOut } = selection;
  if (!checkIn || !checkOut) {
    return null;
  }
  let total = 0;
  for (let cursor = startOfDay(checkIn); cursor < startOfDay(checkOut); cursor = addDays(cursor, 1)) {
    const price = days[toDateKey(cursor)]?.price;
    if (!isUsablePrice(price)) {
      return null;
    }
    total += price;
  }
  return total;
}

function kindFor(date: Date, ctx: RangeCalendarContext): RangeDayKind {
  const { selection, days } = ctx;
  if (date < startOfDay(ctx.minDate)) {
    return 'past';
  }
  const checkIn = selection.checkIn ? startOfDay(selection.checkIn) : null;
  const checkOut = selection.checkOut ? startOfDay(selection.checkOut) : null;
  if (checkIn && sameDay(date, checkIn)) {
    return 'check-in';
  }
  if (checkOut && sameDay(date, checkOut)) {
    return 'check-out';
  }
  if (checkIn && checkOut && date > checkIn && date < checkOut) {
    return 'in-stay';
  }
  if (checkIn && !checkOut && !ctx.readOnly && date > checkIn) {
    const verdict = checkoutVerdict(days, checkIn, date, ctx.minNights);
    if (verdict === 'min-stay') {
      return 'min-stay';
    }
    if (verdict === 'ok') {
      // The first booked day after an open run is still a valid check-out.
      return 'available';
    }
    return nightIsUnavailable(days, date) ? 'unavailable' : 'conflict';
  }
  return nightIsUnavailable(days, date) ? 'unavailable' : 'available';
}

function selectableFor(kind: RangeDayKind, date: Date, ctx: RangeCalendarContext): boolean {
  if (ctx.readOnly) {
    return false;
  }
  switch (kind) {
    case 'past':
    case 'unavailable':
    case 'min-stay':
      return false;
    case 'conflict':
      // Picking past a blocked night resets the range with a notice; keep it operable.
      return true;
    case 'check-out':
      return false;
    default:
      return kind !== 'in-stay' || canCheckIn(ctx.days, date, ctx.minDate);
  }
}

function previewFor(date: Date, ctx: RangeCalendarContext): RangeCalendarCell['preview'] {
  const { checkIn, checkOut } = ctx.selection;
  if (!checkIn || checkOut || !ctx.hoverKey || ctx.readOnly) {
    return 'none';
  }
  const [y, m, d] = ctx.hoverKey.split('-').map(Number);
  const hover = new Date(y, m - 1, d);
  if (checkoutVerdict(ctx.days, checkIn, hover, ctx.minNights) !== 'ok') {
    return 'none';
  }
  if (sameDay(date, hover)) {
    return 'end';
  }
  return date > startOfDay(checkIn) && date < hover ? 'night' : 'none';
}

function subFor(kind: RangeDayKind, price: number | null, minNights: number, ctx: RangeCalendarContext): string | null {
  if (kind === 'check-in') {
    return 'In';
  }
  if (kind === 'check-out') {
    return 'Out';
  }
  if (kind === 'min-stay') {
    const checkIn = ctx.selection.checkIn;
    const required = checkIn ? minNightsFor(ctx.days, checkIn, ctx.minNights) : minNights;
    return `min ${required}`;
  }
  if (kind === 'past' || kind === 'unavailable') {
    return null;
  }
  return price != null ? formatMoney(price, ctx.currency) : null;
}

function ariaFor(cell: Omit<RangeCalendarCell, 'ariaLabel'>, ctx: RangeCalendarContext): string {
  const parts = [ARIA_DATE.format(cell.date)];
  if (cell.today) {
    parts.push('today');
  }
  switch (cell.kind) {
    case 'past':
      parts.push('past date');
      break;
    case 'unavailable':
      parts.push('unavailable');
      break;
    case 'check-in':
      parts.push('check-in, selected');
      break;
    case 'check-out':
      parts.push('check-out, selected');
      break;
    case 'in-stay':
      parts.push('in your stay');
      break;
    case 'min-stay': {
      const checkIn = ctx.selection.checkIn;
      const required = checkIn ? minNightsFor(ctx.days, checkIn, ctx.minNights) : cell.minNights;
      parts.push(`not available for check-out, ${required}-night minimum`);
      break;
    }
    case 'conflict':
      parts.push('not available for check-out, includes unavailable nights');
      break;
    default:
      parts.push('available');
  }
  if (cell.price != null && cell.kind !== 'past' && cell.kind !== 'unavailable') {
    parts.push(`${formatMoney(cell.price, ctx.currency)} per night`);
  }
  if (cell.minNights > 1 && (cell.kind === 'available' || cell.kind === 'in-stay')) {
    parts.push(`${cell.minNights}-night minimum`);
  }
  if (ctx.readOnly && cell.kind !== 'past') {
    parts.push('browsing only');
  }
  return parts.join(', ');
}

export function buildMonth(first: Date, ctx: RangeCalendarContext): RangeCalendarMonth {
  const start = monthStart(first);
  const offset = start.getDay();
  const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const todayKey = toDateKey(ctx.today);
  const flat: (RangeCalendarCell | null)[] = [];

  for (let index = 0; index < 42; index++) {
    const dayNumber = index - offset + 1;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      flat.push(null);
      continue;
    }
    const date = new Date(start.getFullYear(), start.getMonth(), dayNumber);
    const key = toDateKey(date);
    const data = ctx.days[key];
    const kind = kindFor(date, ctx);
    const price = ctx.showPrices && isUsablePrice(data?.price) ? data.price : null;
    const minNights = Math.max(1, data?.minNights ?? 1);
    const resolvedKind = kind;
    const base = {
      date,
      key,
      day: dayNumber,
      kind: resolvedKind,
      today: key === todayKey,
      selectable: selectableFor(resolvedKind, date, ctx),
      price,
      minNights,
      preview: previewFor(date, ctx),
      joinRight: false,
      invalid: ctx.invalidKey === key && resolvedKind === 'min-stay',
      sub: subFor(resolvedKind, price, minNights, ctx),
    };
    flat.push({ ...base, ariaLabel: ariaFor(base, ctx) });
  }

  // Join neighbours in the same row so a stay or a blocked run reads as one band.
  for (let index = 0; index < flat.length; index++) {
    const cell = flat[index];
    const next = index % 7 === 6 ? null : flat[index + 1];
    if (!cell || !next) {
      continue;
    }
    const inBand = (c: RangeCalendarCell) => c.kind === 'check-in' || c.kind === 'in-stay' || c.kind === 'check-out';
    const bandJoin =
      (cell.kind === 'check-in' || cell.kind === 'in-stay') && inBand(next);
    const blockedJoin = cell.kind === 'unavailable' && next.kind === 'unavailable';
    const previewJoin = cell.preview !== 'none' && next.preview !== 'none';
    cell.joinRight = bandJoin || blockedJoin || previewJoin;
  }

  const weeks: (RangeCalendarCell | null)[][] = [];
  for (let row = 0; row < 6; row++) {
    weeks.push(flat.slice(row * 7, row * 7 + 7));
  }
  return { key: toDateKey(start), label: MONTH_LABEL.format(start), first: start, weeks };
}
