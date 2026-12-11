import { describe, expect, it } from 'vitest';

import {
  RESERVED_STAY_RANGE_NOTICE,
  buildDayKinds,
  mergeScopedCalendarDayKinds,
  mergeWorkerBlockedDays,
  overlayWorkerDayStatuses,
  stayRangeIsBookable,
  stayRangeIsWorkerAvailable,
} from './booking-channel-calendar';
import { useFrozenClock } from '../../../testing/frozen-clock';

// These specs use fixed December 2026 dates, and booking code treats days before "today" as past:
// freeze the clock before them so the specs do not expire (see testing/frozen-clock.ts).
useFrozenClock();

describe('booking-channel-calendar', () => {
  const events = [
    { type: 'booking' as const, start_date: '2026-12-24', end_date: '2026-12-26', status: 'confirmed' },
  ];
  const checkIn = new Date(2026, 11, 23);
  const checkOut = new Date(2026, 11, 26);
  const month = new Date(2026, 11, 1);
  const visibleEnd = new Date(2027, 0, 1);

  it('does not paint in-stay over reserved nights', () => {
    const kinds = buildDayKinds(events, [], { checkIn, checkOut }, month, visibleEnd);
    expect(kinds['2026-12-24']).toBe('reserved');
    expect(kinds['2026-12-25']).toBe('reserved');
    expect(kinds['2026-12-23']).toBe('selected-endpoint');
  });

  it('paints only the check-in day when the guest has not chosen check-out yet', () => {
    const onlyCheckIn = new Date(2026, 11, 10);
    const kinds = buildDayKinds([], [], { checkIn: onlyCheckIn, checkOut: onlyCheckIn }, month, visibleEnd);
    expect(kinds['2026-12-10']).toBe('selected-endpoint');
    expect(kinds['2026-12-11']).not.toBe('selected-endpoint');
    expect(kinds['2026-12-11']).not.toBe('in-stay');
  });

  it('paints check-in and check-out days as endpoints with in-stay between', () => {
    const clearCheckIn = new Date(2026, 11, 23);
    const clearCheckOut = new Date(2026, 11, 26);
    const kinds = buildDayKinds([], [], { checkIn: clearCheckIn, checkOut: clearCheckOut }, month, visibleEnd);
    expect(kinds['2026-12-23']).toBe('selected-endpoint');
    expect(kinds['2026-12-24']).toBe('in-stay');
    expect(kinds['2026-12-25']).toBe('in-stay');
    expect(kinds['2026-12-26']).toBe('selected-endpoint');
  });

  it('paints check-out on a reserved morning as a selected endpoint', () => {
    const checkInOnly = new Date(2026, 11, 10);
    const checkOutMorning = new Date(2026, 11, 24);
    const kinds = buildDayKinds(
      [{ type: 'booking' as const, start_date: '2026-12-24', end_date: '2026-12-26', status: 'confirmed' }],
      [],
      { checkIn: checkInOnly, checkOut: checkOutMorning },
      month,
      visibleEnd,
    );
    expect(kinds['2026-12-24']).toBe('selected-endpoint');
  });

  it('merges worker days as booked only when every cabin is blocked', () => {
    expect(
      mergeWorkerBlockedDays([
        { '2026-12-24': 'booked' },
        { '2026-12-24': 'available' },
      ])?.['2026-12-24'],
    ).toBe('available');
    expect(
      mergeWorkerBlockedDays([
        { '2026-12-24': 'booked' },
        { '2026-12-24': 'booked' },
      ])?.['2026-12-24'],
    ).toBe('booked');
  });

  it('merges channel day kinds as blocked only when every product blocks the night', () => {
    const reserved = buildDayKinds(
      [{ type: 'booking' as const, start_date: '2026-12-24', end_date: '2026-12-26', status: 'confirmed' }],
      [],
      null,
      month,
      visibleEnd,
    );
    const open = buildDayKinds([], [], null, month, visibleEnd);
    const merged = mergeScopedCalendarDayKinds([reserved, open]);
    expect(merged['2026-12-24']).toBe('available');
    const allReserved = mergeScopedCalendarDayKinds([reserved, reserved]);
    expect(allReserved['2026-12-24']).toBe('reserved');
  });

  it('flags booked Worker dayStatuses as reserved on the calendar', () => {
    const kinds = buildDayKinds([], [], null, month, visibleEnd);
    const overlaid = overlayWorkerDayStatuses(kinds, {
      '2026-12-24': 'booked',
      '2026-12-25': 'booked',
    });
    expect(overlaid['2026-12-24']).toBe('reserved');
    expect(overlaid['2026-12-25']).toBe('reserved');
  });

  it('rejects ranges that overlap booked Worker nights', () => {
    expect(
      stayRangeIsWorkerAvailable(checkIn, checkOut, {
        '2026-12-23': 'available',
        '2026-12-24': 'booked',
        '2026-12-25': 'booked',
        '2026-12-26': 'booked',
      }),
    ).toBe(false);
  });

  it('allows check-out on the first reserved night when occupied nights are free', () => {
    const days: Record<string, 'available' | 'booked'> = { '2026-12-24': 'booked' };
    for (let day = 10; day <= 23; day++) {
      days[`2026-12-${String(day).padStart(2, '0')}`] = 'available';
    }
    expect(stayRangeIsWorkerAvailable(new Date(2026, 11, 10), new Date(2026, 11, 24), days)).toBe(
      true,
    );
  });

  it('rejects stays that cross reserved nights', () => {
    expect(stayRangeIsBookable(checkIn, checkOut, events, [])).toBe(false);
    expect(RESERVED_STAY_RANGE_NOTICE).toMatch(/reserved/i);
  });
});