import { CurrencyPipe, DOCUMENT, DatePipe, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { CABIN_POLICIES } from '../../../core/content/cabin-catalog';
import { formatGuestCount } from '../../../core/utils/guest-label';
import { nightCount, startOfDay } from '../../../core/utils/date-utils';
import { PriceSummary } from '../../custom-booking/price-summary/price-summary';
import {
  RangeCalendarField,
  RangeCalendarOverlay,
  activeFieldFor,
  initialDraft,
} from '../../../shared/range-calendar/range-calendar-overlay';
import {
  RangeSelection,
  formatRangeShort,
  monthStart,
  nightsLabel,
} from '../../../shared/range-calendar/range-calendar.model';
import { RrIcon } from '../../../shared/rr-icon/rr-icon';
import { scrollToSection } from '../cabin-section-nav/cabin-section-nav';
import { CabinBookingSource } from './cabin-booking-source';

let cardIds = 0;

/** Room the two-month popover needs below the date fields (its height plus the 12px gap). */
const POPOVER_HEIGHT_BELOW = 600;

/**
 * Booking card: from-price, check-in/check-out fields that open the two-month date picker,
 * guests, the stay estimate, and Continue. Sticky in the desktop sidebar; `compact` is the copy
 * inside the mobile "Book this cabin" drawer, where the date fields ask the page to open the
 * full-screen date sheet instead (`editDates`).
 */
@Component({
  selector: 'app-cabin-booking-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, DatePipe, PriceSummary, RangeCalendarOverlay, RrIcon],
  templateUrl: './cabin-booking-card.html',
  styleUrl: './cabin-booking-card.scss',
})
export class CabinBookingCard {
  readonly nightlyFrom = input(0);
  readonly rating = input(0);
  readonly reviewCount = input(0);
  readonly ratingLabel = input<string | null>(null);
  readonly hidePricing = input(false);
  readonly cabinName = input<string | null>(null);
  readonly guestFavorite = input(false);
  readonly compact = input(false);
  /** Full-path reviews link (`/cabins/slug#reviews`); a bare `#reviews` resolves against `<base href>`. */
  readonly reviewsHref = input('#reviews');
  readonly editDates = output<RangeCalendarField>();

  protected readonly source = inject(CabinBookingSource);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly doc = inject(DOCUMENT);

  readonly policies = CABIN_POLICIES;
  readonly guestsLabelId = `rr-cd-guests-${++cardIds}`;
  readonly calendarOpen = signal(false);
  readonly field = signal<RangeCalendarField>('check-in');
  readonly month = signal(monthStart(new Date()));
  /**
   * Below the fields (as in the mock) when it fits; otherwise beside the sticky card, so Apply is
   * never pushed off a short viewport (the card doesn't scroll away).
   */
  readonly placement = signal<'below-end' | 'left'>('below-end');
  readonly minDate = startOfDay(new Date());

  readonly guestsLabel = computed(() => formatGuestCount(this.source.guests()));

  /** What the picker is showing while open; the fields follow it live and revert if it is dismissed. */
  readonly draft = signal<RangeSelection>({ checkIn: null, checkOut: null });
  readonly shownCheckIn = computed(() =>
    this.calendarOpen() ? this.draft().checkIn : this.source.checkIn(),
  );
  readonly shownCheckOut = computed(() =>
    this.calendarOpen() ? this.draft().checkOut : this.source.checkOut(),
  );
  /** The field the next pick fills (outlined); null while the picker is closed. */
  readonly activeField = computed<RangeCalendarField | null>(() =>
    this.calendarOpen() ? activeFieldFor(this.draft()) : null,
  );

  readonly hint = computed(() => {
    const checkIn = this.shownCheckIn();
    const checkOut = this.shownCheckOut();
    if (!checkIn) {
      return 'Select check-in';
    }
    if (!checkOut) {
      return 'Select check-out';
    }
    return `${nightsLabel(nightCount(checkIn, checkOut))} · ${formatRangeShort(checkIn)} → ${formatRangeShort(checkOut)}`;
  });

  constructor() {
    effect(() => {
      // Load the visible window only while the picker is open (and when it pages months).
      const open = this.calendarOpen();
      const month = this.month();
      if (open && this.browser) {
        untracked(() => this.source.showMonth(month));
      }
    });
  }

  openCalendar(field: RangeCalendarField): void {
    if (this.compact()) {
      this.editDates.emit(field);
      return;
    }
    this.field.set(field);
    if (!this.calendarOpen()) {
      this.draft.set(initialDraft(this.source.checkIn(), this.source.checkOut(), field));
      this.placement.set(this.popoverFitsBelow() ? 'below-end' : 'left');
    }
    this.calendarOpen.set(true);
  }

  goToReviews(event: Event): void {
    scrollToSection(this.doc, event, 'reviews');
  }

  onDraftChange(selection: RangeSelection): void {
    this.draft.set(selection);
  }

  private popoverFitsBelow(): boolean {
    if (!this.browser) {
      return true;
    }
    const fields = this.host.nativeElement.querySelector('.rr-cd-book__dw') as HTMLElement | null;
    const view = fields?.ownerDocument.defaultView;
    if (!fields || !view || !view.innerHeight) {
      return true;
    }
    return fields.getBoundingClientRect().bottom + POPOVER_HEIGHT_BELOW <= view.innerHeight;
  }

  onApply(selection: RangeSelection): void {
    this.source.applyRange(selection);
  }

  changeGuests(delta: number): void {
    this.source.changeGuests(delta);
  }
}
