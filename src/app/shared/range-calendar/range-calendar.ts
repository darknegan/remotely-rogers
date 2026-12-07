import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';

import { addDays, startOfDay, toDateKey } from '../../core/utils/date-utils';
import {
  EMPTY_RANGE,
  RANGE_CONFLICT_NOTICE,
  RangeCalendarCell,
  RangeCalendarDays,
  RangeCalendarMonth,
  RangeCalendarState,
  RangeSelection,
  addMonths,
  applyDayPick,
  buildMonth,
  canCheckIn,
  formatRangeWeekday,
  monthStart,
  windowHasPrices,
} from './range-calendar.model';

let nextId = 0;

const WEEKDAYS = [
  { short: 'Su', long: 'Sunday' },
  { short: 'Mo', long: 'Monday' },
  { short: 'Tu', long: 'Tuesday' },
  { short: 'We', long: 'Wednesday' },
  { short: 'Th', long: 'Thursday' },
  { short: 'Fr', long: 'Friday' },
  { short: 'Sa', long: 'Saturday' },
] as const;

/**
 * Presentational date-range calendar (DES-5). One or two months, day cells are buttons in a
 * `role="grid"` with roving tabindex and arrow / Home / End / PageUp / PageDown navigation.
 *
 * It never writes booking state: it emits `rangeChange` and the host decides what to do
 * (the cabins page updates `SearchState`; the cabin booking card will call the channel state
 * service). The second pick is the exclusive check-out day.
 */
@Component({
  selector: 'app-range-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './range-calendar.html',
  host: { class: 'rr-rcal-host' },
})
export class RangeCalendar {
  /** Current check-in (controlled by the host). */
  readonly checkIn = input<Date | null>(null);
  /** Current exclusive check-out (controlled by the host). */
  readonly checkOut = input<Date | null>(null);
  /** First visible month. Two-way bindable so hosts can load data for the window. */
  readonly month = model<Date>(monthStart(new Date()));
  /** 2 on desktop popovers, 1 in the mobile sheet or narrow cards. */
  readonly months = input<1 | 2>(2);
  /** Night availability, prices and per-check-in min-stay keyed by `yyyy-mm-dd`. */
  readonly days = input<RangeCalendarDays>({});
  /** Earliest selectable day (usually today). Earlier days render as past. */
  readonly minDate = input<Date>(startOfDay(new Date()));
  /** Today marker; injectable for specs. */
  readonly today = input<Date>(startOfDay(new Date()));
  /** Minimum nights floor (per-day `minNights` can raise it). */
  readonly minNights = input(1);
  readonly state = input<RangeCalendarState>('ready');
  readonly readOnly = input(false);
  readonly readOnlyMessage = input(
    'Reservations are turned off right now. Dates are shown for browsing only.',
  );
  /** Host-owned notice (e.g. the channel service's conflict error). Shown as an alert. */
  readonly notice = input<string | null>(null);
  readonly currency = input('USD');
  /** `auto` shows nightly prices only when every bookable visible day has one. */
  readonly prices = input<'auto' | 'hidden'>('auto');

  readonly rangeChange = output<RangeSelection>();
  readonly retry = output<void>();
  readonly escape = output<void>();

  protected readonly weekdays = WEEKDAYS;
  protected readonly uid = `rr-rcal-${++nextId}`;
  protected readonly hoverKey = signal<string | null>(null);
  private readonly focusedKey = signal<string | null>(null);
  private readonly invalidKey = signal<string | null>(null);
  private readonly ownNotice = signal<string | null>(null);

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  readonly selection = computed<RangeSelection>(() => ({
    checkIn: this.checkIn() ? startOfDay(this.checkIn()!) : null,
    checkOut: this.checkOut() ? startOfDay(this.checkOut()!) : null,
  }));

  readonly showPrices = computed(
    () =>
      this.prices() === 'auto' &&
      windowHasPrices(this.days(), this.month(), this.months(), this.minDate()),
  );

  readonly activeNotice = computed(() => this.notice() ?? this.ownNotice());

  readonly canGoPrev = computed(
    () => monthStart(this.month()) > monthStart(this.minDate()) && this.state() === 'ready',
  );

  readonly hasMinStayMarkers = computed(() =>
    this.monthViews().some((month) =>
      month.weeks.some((week) => week.some((cell) => !!cell && cell.minNights > 1)),
    ),
  );

  readonly monthViews = computed<RangeCalendarMonth[]>(() => {
    const ctx = {
      days: this.days(),
      selection: this.selection(),
      minDate: startOfDay(this.minDate()),
      today: startOfDay(this.today()),
      minNights: this.minNights(),
      showPrices: this.showPrices(),
      readOnly: this.readOnly(),
      hoverKey: this.hoverKey(),
      invalidKey: this.invalidKey(),
      currency: this.currency(),
    };
    const first = monthStart(this.month());
    return Array.from({ length: this.months() }, (_, index) => buildMonth(addMonths(first, index), ctx));
  });

  /** The day that owns tabindex=0 in the grid. */
  readonly tabStopKey = computed(() => {
    const visible = this.visibleCells();
    const focused = this.focusedKey();
    if (focused && visible.some((cell) => cell.key === focused && this.isFocusable(cell))) {
      return focused;
    }
    const { checkIn } = this.selection();
    const preferred = [checkIn ? toDateKey(checkIn) : null, toDateKey(this.today())];
    for (const key of preferred) {
      const match = visible.find((cell) => cell.key === key && this.isFocusable(cell));
      if (match) {
        return match.key;
      }
    }
    return visible.find((cell) => cell.selectable)?.key ?? visible.find((c) => this.isFocusable(c))?.key ?? null;
  });

  private readonly visibleCells = computed(() =>
    this.monthViews().flatMap((month) => month.weeks.flat().filter((cell): cell is RangeCalendarCell => !!cell)),
  );

  protected isFocusable(cell: RangeCalendarCell): boolean {
    return !this.readOnly() && cell.kind !== 'past';
  }

  protected dayClass(cell: RangeCalendarCell): string {
    const classes = ['rr-rcal__d', `rr-rcal__d--${cell.kind}`];
    if (cell.today) classes.push('rr-rcal__d--today');
    if (cell.joinRight) classes.push('rr-rcal__d--join');
    if (cell.preview === 'night') classes.push('rr-rcal__d--preview');
    if (cell.preview === 'end') classes.push('rr-rcal__d--preview-end');
    if (cell.invalid) classes.push('rr-rcal__d--invalid');
    return classes.join(' ');
  }

  protected isSelectedCell(cell: RangeCalendarCell): boolean {
    return cell.kind === 'check-in' || cell.kind === 'check-out' || cell.kind === 'in-stay';
  }

  shift(delta: number): void {
    const next = addMonths(this.month(), delta);
    if (delta < 0 && next < monthStart(this.minDate())) {
      return;
    }
    this.month.set(next);
  }

  clearNotices(): void {
    this.ownNotice.set(null);
    this.invalidKey.set(null);
  }

  /** Move keyboard focus into the grid (check-in, today, or first open day). */
  focusGrid(): void {
    const key = this.tabStopKey();
    if (key) {
      this.focusKey(key);
    }
  }

  pick(cell: RangeCalendarCell): void {
    if (this.readOnly() || this.state() !== 'ready' || cell.kind === 'past') {
      return;
    }
    this.focusedKey.set(cell.key);
    const result = applyDayPick(this.selection(), cell.date, this.days(), this.minDate(), this.minNights());
    switch (result.kind) {
      case 'ignored':
        return;
      case 'range':
        this.clearNotices();
        this.hoverKey.set(null);
        this.rangeChange.emit(result.selection);
        return;
      case 'min-stay': {
        this.invalidKey.set(cell.key);
        const checkIn = result.selection.checkIn!;
        const earliest = addDays(checkIn, result.minNights);
        this.ownNotice.set(
          `Minimum stay is ${result.minNights} nights. Check-in on ${formatRangeWeekday(checkIn)} needs a check-out on ${formatRangeWeekday(earliest)} or later.`,
        );
        return;
      }
      case 'conflict':
        this.invalidKey.set(null);
        this.hoverKey.set(null);
        this.ownNotice.set(RANGE_CONFLICT_NOTICE);
        this.rangeChange.emit(EMPTY_RANGE);
        return;
    }
  }

  onHover(cell: RangeCalendarCell | null): void {
    if (!cell || this.readOnly()) {
      this.hoverKey.set(null);
      return;
    }
    this.hoverKey.set(cell.key);
  }

  onFocus(cell: RangeCalendarCell): void {
    this.focusedKey.set(cell.key);
    if (this.selection().checkIn && !this.selection().checkOut) {
      this.hoverKey.set(cell.key);
    }
  }

  onKeydown(event: KeyboardEvent, cell: RangeCalendarCell): void {
    let target: Date | null = null;
    const date = cell.date;
    switch (event.key) {
      case 'ArrowLeft':
        target = addDays(date, -1);
        break;
      case 'ArrowRight':
        target = addDays(date, 1);
        break;
      case 'ArrowUp':
        target = addDays(date, -7);
        break;
      case 'ArrowDown':
        target = addDays(date, 7);
        break;
      case 'Home':
        target = addDays(date, -date.getDay());
        break;
      case 'End':
        target = addDays(date, 6 - date.getDay());
        break;
      case 'PageUp':
        target = shiftMonthKeepingDay(date, event.shiftKey ? -12 : -1);
        break;
      case 'PageDown':
        target = shiftMonthKeepingDay(date, event.shiftKey ? 12 : 1);
        break;
      case 'Escape':
        event.preventDefault();
        this.escape.emit();
        return;
      default:
        return;
    }
    event.preventDefault();
    const floor = startOfDay(this.minDate());
    if (target < floor) {
      target = floor;
    }
    this.moveFocusTo(target);
  }

  private moveFocusTo(date: Date): void {
    const first = monthStart(this.month());
    const last = addMonths(first, this.months() - 1);
    const targetMonth = monthStart(date);
    if (targetMonth < first) {
      this.month.set(targetMonth);
    } else if (targetMonth > last) {
      this.month.set(addMonths(targetMonth, -(this.months() - 1)));
    }
    this.focusKey(toDateKey(date));
  }

  private focusKey(key: string): void {
    this.focusedKey.set(key);
    if (this.selection().checkIn && !this.selection().checkOut) {
      this.hoverKey.set(key);
    }
    const tryFocus = () => {
      const button = this.host.nativeElement.querySelector(
        `button[data-date="${key}"]`,
      ) as HTMLButtonElement | null;
      button?.focus();
      return !!button;
    };
    if (!tryFocus() || this.host.nativeElement.ownerDocument.activeElement?.getAttribute('data-date') !== key) {
      afterNextRender(() => void tryFocus(), { injector: this.injector });
    }
  }

  /** Whether a date could begin a stay (used by hosts for summaries). */
  canStartOn(date: Date): boolean {
    return canCheckIn(this.days(), date, this.minDate());
  }
}

function shiftMonthKeepingDay(date: Date, delta: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + delta, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return startOfDay(target);
}
