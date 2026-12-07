import { DOCUMENT, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { nightCount, startOfDay } from '../../core/utils/date-utils';
import { RangeCalendar } from './range-calendar';
import {
  EMPTY_RANGE,
  RangeCalendarDays,
  RangeCalendarState,
  RangeSelection,
  formatMoney,
  formatRangeShort,
  formatRangeWeekday,
  minNightsFor,
  monthStart,
  nightsLabel,
  stayTotal,
} from './range-calendar.model';

export type RangeCalendarPlacement = 'below-start' | 'below-end' | 'left';
export type RangeCalendarField = 'check-in' | 'check-out';

/** Below this width the picker is a one-month bottom sheet instead of a two-month popover. */
export const RANGE_CALENDAR_SHEET_QUERY = '(max-width: 820px)';

const FOCUSABLE =
  'button:not([disabled]):not([tabindex="-1"]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Desktop popover (two months) / mobile bottom sheet (one month) around `app-range-calendar`.
 *
 * Keeps a draft range while open; `apply` emits it and closes. `draftChange` fires on every pick
 * for hosts that want live quotes. The popover is absolutely positioned against its parent
 * element (the host's field group), and pointer-downs inside that parent don't close it.
 */
@Component({
  selector: 'app-range-calendar-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RangeCalendar, NgTemplateOutlet],
  templateUrl: './range-calendar-overlay.html',
  host: {
    class: 'rr-rcal-overlay-host',
    '(keydown)': 'onKeydown($event)',
  },
})
export class RangeCalendarOverlay {
  readonly open = model(false);
  /** Committed check-in / check-out; the draft starts from these each time the picker opens. */
  readonly checkIn = input<Date | null>(null);
  readonly checkOut = input<Date | null>(null);
  /** Which field opened the picker. `check-out` keeps the check-in and asks for a new check-out. */
  readonly field = input<RangeCalendarField>('check-in');
  readonly days = input<RangeCalendarDays>({});
  readonly minDate = input<Date>(startOfDay(new Date()));
  readonly today = input<Date>(startOfDay(new Date()));
  readonly minNights = input(1);
  readonly state = input<RangeCalendarState>('ready');
  readonly readOnly = input(false);
  readonly readOnlyMessage = input(
    'Reservations are turned off right now. Dates are shown for browsing only.',
  );
  readonly notice = input<string | null>(null);
  readonly currency = input('USD');
  readonly prices = input<'auto' | 'hidden'>('auto');
  readonly placement = input<RangeCalendarPlacement>('below-start');
  readonly sheetTitle = input('Select dates');
  readonly checkInHint = input('After 3:00 PM');
  readonly checkOutHint = input('By 11:00 AM');
  readonly applyLabel = input('Apply');
  /** Force a layout (specs, or hosts that know their width). `auto` follows `RANGE_CALENDAR_SHEET_QUERY`. */
  readonly layout = input<'auto' | 'popover' | 'sheet'>('auto');
  /** First visible month; two-way bindable so hosts can fetch the visible window. */
  readonly month = model<Date>(monthStart(new Date()));

  readonly apply = output<RangeSelection>();
  readonly draftChange = output<RangeSelection>();
  readonly retry = output<void>();
  readonly closed = output<void>();

  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  private readonly calendar = viewChild(RangeCalendar);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  readonly draft = signal<RangeSelection>(EMPTY_RANGE);
  private readonly narrow = signal(false);
  private returnFocus: HTMLElement | null = null;
  private restoreOverflow: string | null = null;

  readonly isSheet = computed(() => {
    const layout = this.layout();
    return layout === 'sheet' || (layout === 'auto' && this.narrow());
  });
  readonly monthCount = computed<1 | 2>(() => (this.isSheet() ? 1 : 2));

  readonly nights = computed(() => {
    const { checkIn, checkOut } = this.draft();
    return checkIn && checkOut ? nightCount(checkIn, checkOut) : 0;
  });

  readonly total = computed(() => stayTotal(this.days(), this.draft()));

  readonly requiredNights = computed(() => {
    const { checkIn } = this.draft();
    return checkIn ? minNightsFor(this.days(), checkIn, this.minNights()) : this.minNights();
  });

  readonly canApply = computed(
    () => !this.readOnly() && this.state() === 'ready' && this.nights() > 0,
  );

  readonly liveText = computed(() => {
    if (this.readOnly()) return 'Browsing only';
    if (this.state() === 'loading') return 'Loading availability…';
    if (this.state() === 'error') return 'Availability not loaded';
    const { checkIn, checkOut } = this.draft();
    if (checkIn && checkOut) {
      return `${formatRangeShort(checkIn)} → ${formatRangeShort(checkOut)} · ${nightsLabel(this.nights())}`;
    }
    if (checkIn) {
      const required = this.requiredNights();
      return required > 1 ? `Select check-out · ${required}-night minimum` : 'Select check-out';
    }
    return 'Select check-in';
  });

  readonly summaryTitle = computed(() => {
    const { checkIn, checkOut } = this.draft();
    if (!checkIn) return 'Your dates';
    return `${formatRangeShort(checkIn)} → ${checkOut ? formatRangeShort(checkOut) : '—'}`;
  });

  readonly summaryDetail = computed(() => {
    if (this.readOnly()) return 'Booking is off right now';
    if (this.state() === 'loading') return 'Waiting for availability';
    if (this.state() === 'error') return 'Availability didn’t load';
    const { checkIn, checkOut } = this.draft();
    if (!checkIn) return 'Select check-in';
    if (!checkOut) return 'Select check-out';
    const total = this.total();
    return total != null
      ? `${nightsLabel(this.nights())} · ${formatMoney(total, this.currency())}`
      : nightsLabel(this.nights());
  });

  readonly checkInTile = computed(() => {
    const value = this.draft().checkIn;
    return value ? formatRangeWeekday(value) : 'Add date';
  });

  readonly checkOutTile = computed(() => {
    const value = this.draft().checkOut;
    return value ? formatRangeWeekday(value) : 'Add date';
  });

  readonly calendarHasMinStay = computed(() => this.calendar()?.hasMinStayMarkers() ?? false);

  readonly activeField = computed<RangeCalendarField>(() =>
    this.draft().checkIn && !this.draft().checkOut ? 'check-out' : 'check-in',
  );

  constructor() {
    if (isPlatformBrowser(this.platformId) && typeof window.matchMedia === 'function') {
      const query = window.matchMedia(RANGE_CALENDAR_SHEET_QUERY);
      this.narrow.set(query.matches);
      const listener = (event: MediaQueryListEvent) => this.narrow.set(event.matches);
      query.addEventListener?.('change', listener);
      this.destroyRef.onDestroy(() => query.removeEventListener?.('change', listener));
    }

    effect(() => {
      const isOpen = this.open();
      untracked(() => (isOpen ? this.onOpened() : this.onClosed()));
    });

    effect(() => {
      // Keep the scroll lock in sync if the viewport crosses the breakpoint while open.
      const lock = this.open() && this.isSheet();
      untracked(() => this.setScrollLock(lock));
    });

    if (isPlatformBrowser(this.platformId)) {
      const onPointerDown = (event: Event) => this.onDocumentPointerDown(event);
      this.document.addEventListener('pointerdown', onPointerDown, true);
      this.destroyRef.onDestroy(() => {
        this.document.removeEventListener('pointerdown', onPointerDown, true);
        this.setScrollLock(false);
      });
    }
  }

  close(restoreFocus = true): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (restoreFocus) {
      const target = this.returnFocus;
      target?.focus?.();
    }
    this.closed.emit();
  }

  onRangeChange(selection: RangeSelection): void {
    this.draft.set(selection);
    this.draftChange.emit(selection);
  }

  clear(): void {
    this.calendar()?.clearNotices();
    this.onRangeChange(EMPTY_RANGE);
  }

  confirm(): void {
    if (!this.canApply()) {
      return;
    }
    this.apply.emit(this.draft());
    this.close();
  }

  onKeydown(event: KeyboardEvent): void {
    if (!this.open()) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key === 'Tab' && this.isSheet()) {
      this.trapTab(event);
    }
  }

  private onOpened(): void {
    if (isPlatformBrowser(this.platformId)) {
      const active = this.document.activeElement;
      this.returnFocus = active instanceof HTMLElement ? active : null;
    }
    const checkIn = this.checkIn() ? startOfDay(this.checkIn()!) : null;
    const checkOut = this.checkOut() ? startOfDay(this.checkOut()!) : null;
    const draft: RangeSelection =
      this.field() === 'check-out' && checkIn ? { checkIn, checkOut: null } : { checkIn, checkOut };
    this.draft.set(draft);
    const anchor = checkIn ?? startOfDay(this.minDate());
    this.month.set(monthStart(anchor < this.minDate() ? this.minDate() : anchor));
    afterNextRender(() => this.calendar()?.focusGrid(), { injector: this.injector });
  }

  private onClosed(): void {
    this.calendar()?.clearNotices();
  }

  private setScrollLock(lock: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const root = this.document.documentElement;
    if (lock && this.restoreOverflow === null) {
      this.restoreOverflow = root.style.overflow;
      root.style.overflow = 'hidden';
    } else if (!lock && this.restoreOverflow !== null) {
      root.style.overflow = this.restoreOverflow;
      this.restoreOverflow = null;
    }
  }

  private onDocumentPointerDown(event: Event): void {
    if (!this.open() || this.isSheet()) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }
    const anchor = this.host.nativeElement.parentElement ?? this.host.nativeElement;
    if (anchor.contains(target)) {
      return;
    }
    this.close(false);
  }

  private trapTab(event: KeyboardEvent): void {
    const panel = this.panel()?.nativeElement;
    if (!panel) {
      return;
    }
    const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => !el.hasAttribute('disabled'),
    );
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
