import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { addDays, nightCount, startOfDay, toDateKey } from '../../../core/utils/date-utils';
import { CalendarDayKind } from '../../../core/booking/channel/bookingmood-channel.types';

@Component({
  selector: 'app-booking-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './booking-calendar.html',
  styleUrl: './booking-calendar.scss',
})
export class BookingCalendar {
  readonly disabled = input(false);
  readonly daySelected = output<Date>();

  protected readonly state = inject(BookingChannelStateService);

  readonly monthLabel = computed(() =>
    new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
      this.state.calendarMonth(),
    ),
  );

  readonly weeks = computed(() => {
    void this.state.checkIn();
    void this.state.checkOut();
    void this.state.rangeConflictError();
    const monthStart = this.state.calendarMonth();
    const first = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1);
    const gridStart = addDays(first, -first.getDay());
    const cells: Array<{ date: Date; inMonth: boolean; kind: CalendarDayKind }> = [];

    for (let i = 0; i < 42; i++) {
      const date = addDays(gridStart, i);
      const key = toDateKey(date);
      cells.push({
        date,
        inMonth: date.getMonth() === monthStart.getMonth(),
        kind: this.state.calendarDayMap()[key] ?? 'available',
      });
    }

    const weeks: (typeof cells)[] = [];
    for (let index = 0; index < cells.length; index += 7) {
      weeks.push(cells.slice(index, index + 7));
    }
    return weeks;
  });

  /** Past / reserved / closed nights cannot start a new stay (mock check-in rules). */
  private blockedForNewCheckIn(kind: CalendarDayKind, date: Date): boolean {
    if (kind === 'past') {
      return true;
    }
    const blockKind =
      this.state.calendarBlockDayMap()[toDateKey(startOfDay(date))] ??
      (kind === 'reserved' || kind === 'closed' ? kind : 'available');
    return blockKind === 'reserved' || blockKind === 'closed';
  }

  dayIsDisabled(kind: CalendarDayKind, date: Date): boolean {
    if (this.disabled() || kind === 'past') {
      return true;
    }

    const normalized = startOfDay(date);
    const blocked = this.blockedForNewCheckIn(kind, date);

    const checkIn = this.state.checkIn();
    const checkOut = this.state.checkOut();
    if (!checkIn || checkOut) {
      return blocked;
    }

    if (normalized <= checkIn) {
      if (this.state.rangeConflictError()) {
        return this.blockedForNewCheckIn(kind, date);
      }
      return true;
    }

    if (!blocked) {
      return false;
    }

    const firstBlocked = this.firstBlockedDayAfterCheckIn();
    return !firstBlocked || firstBlocked.getTime() !== normalized.getTime();
  }

  private firstBlockedDayAfterCheckIn(): Date | null {
    const checkIn = this.state.checkIn();
    if (!checkIn) {
      return null;
    }

    const blocks = this.state.calendarBlockDayMap();
    let cursor = addDays(checkIn, 1);
    for (let step = 0; step < 400; step++) {
      const kind = blocks[toDateKey(cursor)];
      if (kind === 'reserved' || kind === 'closed') {
        return startOfDay(cursor);
      }
      if (kind === 'past') {
        return null;
      }
      cursor = addDays(cursor, 1);
    }
    return null;
  }

  pickDay(date: Date): void {
    if (this.disabled()) {
      return;
    }

    const normalized = startOfDay(date);
    const key = toDateKey(normalized);
    const displayKind = this.state.calendarDayMap()[key] ?? 'available';

    const checkIn = this.state.checkIn();
    const checkOut = this.state.checkOut();

    if (!checkIn) {
      if (this.blockedForNewCheckIn(displayKind, date)) {
        return;
      }
      this.state.beginDateSelection(normalized);
      return;
    }

    if (checkOut != null) {
      const anchorOut = startOfDay(checkOut);
      if (normalized.getTime() === anchorOut.getTime()) {
        return;
      }
      if (this.blockedForNewCheckIn(displayKind, date)) {
        return;
      }
      this.state.beginDateSelection(normalized);
      return;
    }

    if (this.dayIsDisabled(displayKind, date)) {
      return;
    }

    if (normalized <= checkIn) {
      if (this.state.rangeConflictError() || normalized < checkIn) {
        this.state.beginDateSelection(normalized);
        return;
      }
      if (this.state.stayRangeAllowed(checkIn, addDays(checkIn, 1))) {
        this.state.setDates(normalized, addDays(checkIn, 1));
      } else {
        this.state.beginDateSelection(normalized);
      }
      return;
    }

    const minNights = this.state.effectiveMinNights();
    if (minNights > 1 && nightCount(checkIn, normalized) < minNights) {
      this.state.completeStayRange(normalized);
      return;
    }
    const completed = this.state.completeStayRange(normalized);
    if (completed) {
      this.daySelected.emit(normalized);
    } else if (this.state.rangeConflictError()) {
      // Refused check-out (e.g. reserved nights in range) — surfaced via rangeConflictError.
    }
  }

  classFor(kind: CalendarDayKind, inMonth: boolean): string {
    if (!inMonth) {
      return 'rr-cal-day rr-cal-day--muted';
    }
    return `rr-cal-day rr-cal-day--${kind}`;
  }
}