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
import {
  OpenerTracker,
  lockBodyScroll,
  resolveOpener,
  setBackgroundInert,
  trackOpener,
} from '../modal/modal-helpers';
import { RangeCalendar } from './range-calendar';
import { shiftToFitPopoverInViewport } from './range-calendar-viewport';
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

let nextOverlayId = 0;

/** The draft a picker starts from: `check-out` keeps the check-in and asks for a new check-out. */
export function initialDraft(
  checkIn: Date | null,
  checkOut: Date | null,
  field: RangeCalendarField,
): RangeSelection {
  const start = checkIn ? startOfDay(checkIn) : null;
  const end = checkOut ? startOfDay(checkOut) : null;
  return field === 'check-out' && start ? { checkIn: start, checkOut: null } : { checkIn: start, checkOut: end };
}

/** Which field the next pick fills: check-out once a check-in is chosen, otherwise check-in. */
export function activeFieldFor(draft: RangeSelection): RangeCalendarField {
  return draft.checkIn && !draft.checkOut ? 'check-out' : 'check-in';
}

/** Hosts mark the controls that open (or switch) the picker with this attribute. */
export const RANGE_CALENDAR_TRIGGER_ATTR = 'data-rcal-trigger';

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
    '(focusout)': 'onFocusOut($event)',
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
  /** Wrapper of the sheet; moved to <body> while the sheet is open. */
  private readonly layer = viewChild<ElementRef<HTMLElement>>('layer');

  /** Unique per instance, so two pickers on a page never share an id. */
  readonly titleId = `rr-rcal-sheet-title-${nextOverlayId++}`;

  readonly draft = signal<RangeSelection>(EMPTY_RANGE);
  private readonly narrow = signal(false);
  private returnFocus: HTMLElement | null = null;
  private restoreFocusOnClose = false;
  private opener: OpenerTracker | null = null;
  private unlockScroll: (() => void) | null = null;
  private releaseInert: (() => void) | null = null;
  private inertFor: HTMLElement | null = null;
  private popoverResizeObserver: ResizeObserver | null = null;
  private lastPopoverObservedHeight = -1;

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

  readonly activeField = computed<RangeCalendarField>(() => activeFieldFor(this.draft()));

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

    effect(() => {
      // When the sheet's layer appears: move it to <body>, make the rest of the page inert, focus in.
      const layer = this.layer()?.nativeElement ?? null;
      untracked(() => this.mountSheet(layer));
    });

    effect(() => {
      const isOpen = this.open();
      const isSheet = this.isSheet();
      if (!isOpen || isSheet) {
        untracked(() => this.stopPopoverViewportFit());
        return;
      }
      untracked(() => this.startPopoverViewportFit());
    });

    if (isPlatformBrowser(this.platformId)) {
      const onPointerDown = (event: Event) => this.onDocumentPointerDown(event);
      this.document.addEventListener('pointerdown', onPointerDown, true);
      // Remember the control that was pressed, so focus can return to it even when the browser
      // never focused it (iOS Safari).
      this.opener = trackOpener(this.document, (el) => this.isInside(el));
      this.destroyRef.onDestroy(() => {
        this.document.removeEventListener('pointerdown', onPointerDown, true);
        this.opener?.stop();
        this.stopPopoverViewportFit();
        this.releaseModal();
        this.layer()?.nativeElement.remove();
      });
    }
  }

  close(restoreFocus = true): void {
    if (!this.open()) {
      return;
    }
    this.restoreFocusOnClose = restoreFocus;
    this.open.set(false);
    // Un-inert and unlock first: an inert opener cannot take focus.
    this.releaseModal();
    this.restoreFocus();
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

  /** The non-modal popover closes when focus moves out of it (except to a picker trigger). */
  onFocusOut(event: FocusEvent): void {
    if (!this.open() || this.isSheet()) {
      return;
    }
    const next = event.relatedTarget;
    if (!(next instanceof HTMLElement) || this.isInside(next)) {
      return;
    }
    if (next.closest(`[${RANGE_CALENDAR_TRIGGER_ATTR}]`)) {
      return;
    }
    this.close(false);
  }

  private onOpened(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.returnFocus = resolveOpener(this.document, this.opener);
      this.restoreFocusOnClose = true;
    }
    const draft = initialDraft(this.checkIn(), this.checkOut(), this.field());
    this.draft.set(draft);
    const anchor = draft.checkIn ?? startOfDay(this.minDate());
    this.month.set(monthStart(anchor < this.minDate() ? this.minDate() : anchor));
    if (!this.isSheet()) {
      // The sheet focuses itself once it has been moved to <body> (see mountSheet).
      afterNextRender(() => this.calendar()?.focusGrid(), { injector: this.injector });
    }
  }

  private onClosed(): void {
    this.calendar()?.clearNotices();
    this.stopPopoverViewportFit();
    // Closed by the host (for example after Apply) rather than through close().
    this.releaseModal();
    this.restoreFocus();
  }

  private startPopoverViewportFit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    afterNextRender(
      () => {
        const panel = this.panel()?.nativeElement;
        if (!panel || !this.open() || this.isSheet()) {
          return;
        }
        this.disconnectPopoverResizeObserver();
        this.lastPopoverObservedHeight = -1;
        this.applyPopoverShift();
        if (typeof ResizeObserver !== 'function') {
          return;
        }
        this.popoverResizeObserver = new ResizeObserver((entries) => {
          for (const entry of entries) {
            if (entry.target !== panel || !this.open() || this.isSheet()) {
              continue;
            }
            const size = entry.borderBoxSize;
            const height =
              size?.length && size[0].blockSize > 0
                ? size[0].blockSize
                : entry.contentRect.height;
            if (
              this.lastPopoverObservedHeight >= 0 &&
              Math.abs(height - this.lastPopoverObservedHeight) < 1
            ) {
              continue;
            }
            this.lastPopoverObservedHeight = height;
            this.applyPopoverShift();
          }
        });
        this.popoverResizeObserver.observe(panel);
      },
      { injector: this.injector },
    );
  }

  private disconnectPopoverResizeObserver(): void {
    this.popoverResizeObserver?.disconnect();
    this.popoverResizeObserver = null;
  }

  private stopPopoverViewportFit(): void {
    this.disconnectPopoverResizeObserver();
    this.lastPopoverObservedHeight = -1;
    this.clearPopoverShift();
  }

  private clearPopoverShift(): void {
    const panel = this.panel()?.nativeElement;
    if (panel) {
      panel.style.transform = '';
    }
  }

  private applyPopoverShift(): void {
    if (!this.open() || this.isSheet() || !isPlatformBrowser(this.platformId)) {
      return;
    }
    const panel = this.panel()?.nativeElement;
    const view = this.document.defaultView;
    if (!panel || !view) {
      return;
    }
    panel.style.transform = '';
    const headerPx =
      Number.parseFloat(
        getComputedStyle(this.document.documentElement).getPropertyValue('--rr-header-h'),
      ) || 78;
    const shift = shiftToFitPopoverInViewport(
      panel.getBoundingClientRect(),
      view.innerHeight,
      headerPx,
    );
    if (shift > 0) {
      panel.style.transform = `translateY(-${shift}px)`;
    }
    if (this.lastPopoverObservedHeight < 0) {
      this.lastPopoverObservedHeight = panel.getBoundingClientRect().height;
    }
  }

  private restoreFocus(): void {
    if (!this.restoreFocusOnClose) {
      return;
    }
    this.restoreFocusOnClose = false;
    const target = this.returnFocus;
    this.returnFocus = null;
    if (target && this.document.contains(target)) {
      target.focus?.();
    }
  }

  private isInside(el: Node): boolean {
    return (
      this.host.nativeElement.contains(el) ||
      Boolean(this.layer()?.nativeElement.contains(el)) ||
      Boolean(this.panel()?.nativeElement.contains(el))
    );
  }

  /** Page scroll lock that also holds on iOS Safari (fixed body plus the saved offset). */
  private setScrollLock(lock: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    if (lock && !this.unlockScroll) {
      this.unlockScroll = lockBodyScroll(this.document);
    } else if (!lock && this.unlockScroll) {
      this.unlockScroll();
      this.unlockScroll = null;
    }
  }

  private releaseModal(): void {
    this.setScrollLock(false);
    this.releaseInert?.();
    this.releaseInert = null;
    this.inertFor = null;
  }

  private mountSheet(layer: HTMLElement | null): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    if (!layer) {
      if (!this.open() || !this.isSheet()) {
        this.releaseInert?.();
        this.releaseInert = null;
        this.inertFor = null;
      }
      return;
    }
    if (this.inertFor === layer) {
      return;
    }
    this.releaseInert?.();
    this.document.body.appendChild(layer);
    this.releaseInert = setBackgroundInert(this.document, layer);
    this.inertFor = layer;
    afterNextRender(() => this.calendar()?.focusGrid(), { injector: this.injector });
  }

  private onDocumentPointerDown(event: Event): void {
    if (!this.open() || this.isSheet()) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }
    if (this.isInside(target)) {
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
