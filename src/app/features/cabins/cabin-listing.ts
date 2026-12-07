import { DOCUMENT, DecimalPipe, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Popover } from 'primeng/popover';
import { Select } from 'primeng/select';

import { CabinAvailabilityRow, CabinSearchStore, PriceSort } from '../../core/cabins/cabin-search.store';
import { CABIN_LISTINGS, CabinListing as CabinListingModel } from '../../core/content/cabin-catalog';
import { SITE_MAP_LINK } from '../../core/content/site-nav';
import { CabinAvailability, DayStatus } from '../../core/models/booking.models';
import { toDateKey } from '../../core/utils/date-utils';
import { MapEmbed } from '../../layout/map-embed/map-embed';
import {
  EMPTY_RANGE,
  RangeCalendarDays,
  RangeSelection,
  isUsablePrice,
  nightsLabel,
} from '../../shared/range-calendar/range-calendar.model';
import {
  RANGE_CALENDAR_TRIGGER_ATTR,
  RangeCalendarField,
  RangeCalendarOverlay,
  activeFieldFor,
  initialDraft,
} from '../../shared/range-calendar/range-calendar-overlay';
import { BookingStateService } from '../group-booking/booking-state.service';
import { GroupBookingShell } from '../group-booking/shell/shell';
import { CabinPhotoCarousel, CarouselPhoto } from './cabin-photo-carousel/cabin-photo-carousel';

const BOOKED_STATUSES: ReadonlySet<DayStatus> = new Set(['booked', 'blocked', 'closed', 'pending']);

/**
 * Nights where every cabin in the loaded multi-cabin window is taken. Days without data for
 * every cabin stay open (unknown is not shown as unavailable).
 */
export function nightsWithNoOpenCabin(
  availability: Record<number, CabinAvailability>,
  cabinIds: readonly number[],
): RangeCalendarDays {
  if (cabinIds.length === 0) {
    return {};
  }
  const first = availability[cabinIds[0]];
  if (!first) {
    return {};
  }
  const days: Record<string, { status: 'unavailable' }> = {};
  for (const key of Object.keys(first.days ?? {})) {
    const allBooked = cabinIds.every((id) => {
      const status = availability[id]?.days?.[key];
      return status != null && BOOKED_STATUSES.has(status);
    });
    if (allBooked) {
      days[key] = { status: 'unavailable' };
    }
  }
  return days;
}

export interface AmenityChip {
  key: 'wifi' | 'fireplace' | 'workspace' | 'parking' | 'pets';
  label: string;
}

const CHIP_ORDER: AmenityChip[] = [
  { key: 'wifi', label: 'Wi-Fi' },
  { key: 'fireplace', label: 'Fireplace' },
  { key: 'workspace', label: 'Workspace' },
  { key: 'parking', label: 'Parking' },
  { key: 'pets', label: 'Pets by arrangement' },
];

const RANGE_MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

@Component({
  selector: 'app-cabin-listing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [BookingStateService],
  imports: [
    DecimalPipe,
    FormsModule,
    RouterLink,
    Button,
    Dialog,
    InputNumber,
    Popover,
    Select,
    MapEmbed,
    GroupBookingShell,
    CabinPhotoCarousel,
    RangeCalendarOverlay,
  ],
  templateUrl: './cabin-listing.html',
  styleUrl: './cabin-listing.scss',
})
export class CabinListing {
  readonly store = inject(CabinSearchStore);
  readonly booking = inject(BookingStateService);
  readonly search = this.store.search;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly params = toSignal(this.route.queryParamMap);

  readonly mapDirections = SITE_MAP_LINK;
  readonly totalLabel = String(CABIN_LISTINGS.length).padStart(2, '0');

  readonly sortOptions: { label: string; value: PriceSort }[] = [
    { label: 'Price: low to high', value: 'asc' },
    { label: 'Price: high to low', value: 'desc' },
  ];

  readonly bedroomOptions = [
    { label: 'Any bedrooms', value: 0 },
    { label: '2+ bedrooms', value: 2 },
    { label: '3+ bedrooms', value: 3 },
  ];

  readonly amenityKeys = [
    ['wifi', 'Wi-Fi'],
    ['pets', 'Pets welcome'],
    ['parking', 'Parking'],
    ['workspace', 'Dedicated workspace'],
    ['fireplace', 'Fireplace'],
  ] as const;

  /** Date picker (popover on desktop, bottom sheet on mobile). */
  readonly calendarOpen = signal(false);
  readonly calendarField = signal<RangeCalendarField>('check-in');
  /** Live draft while the picker is open, so the Check-in / Check-out fields fill as dates are picked. */
  private readonly calendarDraft = signal<RangeSelection>(EMPTY_RANGE);
  readonly triggerAttr = RANGE_CALENDAR_TRIGGER_ATTR;

  /** Dates shown in the bar: the draft while the picker is open, otherwise the committed search. */
  readonly shownCheckIn = computed(() =>
    this.calendarOpen() ? this.calendarDraft().checkIn : this.search.checkIn(),
  );
  readonly shownCheckOut = computed(() =>
    this.calendarOpen() ? this.calendarDraft().checkOut : this.search.checkOut(),
  );
  /** Which bar field is being filled right now (outlined); null while the picker is closed. */
  readonly activeCalendarField = computed<RangeCalendarField | null>(() =>
    this.calendarOpen() ? activeFieldFor(this.calendarDraft()) : null,
  );

  readonly pickerDays = computed(() =>
    nightsWithNoOpenCabin(
      this.booking.availabilityMap(),
      CABIN_LISTINGS.map((cabin) => cabin.id),
    ),
  );

  readonly guestSummary = computed(() => {
    const guests = this.search.partySize();
    const parts = [guests === 1 ? '1 guest' : `${guests} guests`];
    const pets = this.search.pets();
    if (pets > 0) {
      parts.push(pets === 1 ? '1 pet' : `${pets} pets`);
    }
    return parts.join(' · ');
  });

  readonly searched = computed(() => this.store.hasSearched() && this.search.canSearch());

  /** "Open Dec 14 – 17, 2026 · 3 nights · 2 guests" once dates are searched, else "The cabins". */
  readonly toolbarEyebrow = computed(() => {
    const arrival = this.search.checkIn();
    const departure = this.search.checkOut();
    if (!this.searched() || !arrival || !departure) {
      return 'The cabins';
    }
    return `Open ${formatStayRange(arrival, departure)} · ${nightsLabel(this.store.nightCount())} · ${this.guestSummary()}`;
  });

  /** Rows in the chosen price order, using the live nightly quote once dates are searched. */
  readonly rows = computed(() => {
    const direction = this.store.sort() === 'asc' ? 1 : -1;
    return [...this.store.availableRows()].sort((a, b) => {
      const rateA = this.nightlyFrom(a);
      const rateB = this.nightlyFrom(b);
      // Cabins without a usable rate always sort last, whichever direction is chosen.
      if (rateA === null || rateB === null) {
        return rateA === rateB ? a.cabin.name.localeCompare(b.cabin.name) : rateA === null ? 1 : -1;
      }
      const diff = (rateA - rateB) * direction;
      return diff === 0 ? a.cabin.name.localeCompare(b.cabin.name) : diff;
    });
  });

  readonly bookedRows = computed(() =>
    this.store.datedRows().filter((row) => this.store.hasSearched() && !row.available),
  );

  readonly showBookedStrip = computed(() => this.searched() && this.bookedRows().length > 0);

  readonly cabinQuery = computed(() => (this.search.canSearch() ? this.search.toQuery() : null));

  private lastListingSyncKey = '';
  private lastNextOpenKey = '';
  private lastFetchKey = '';

  constructor() {
    afterNextRender(() => {
      this.booking.initializeDefaultView();
      if (!this.booking.hasSearched() && this.booking.viewStartDate() && !this.booking.dateError()) {
        this.booking.searchAvailability();
      }
    });

    effect(() => {
      const params = this.params();
      if (!params) {
        return;
      }
      this.store.search.hydrate(params);
      if (!params.has('from') || !params.has('to') || !this.search.canSearch()) {
        return;
      }
      const key = `${params.get('from')}|${params.get('to')}|${params.get('adults')}|${params.get('children')}|${params.get('infants')}|${params.get('pets')}`;
      if (key === this.lastFetchKey) {
        return;
      }
      this.lastFetchKey = key;
      this.store.updateAvailability();
    });

    effect(() => {
      const arrival = this.search.checkIn();
      const departure = this.search.checkOut();
      if (!this.store.hasSearched() || !arrival || !departure || !this.search.canSearch()) {
        return;
      }

      const syncKey = `${toDateKey(arrival)}|${toDateKey(departure)}|${this.search.partySize()}`;
      if (syncKey !== this.lastListingSyncKey) {
        this.lastListingSyncKey = syncKey;
        this.booking.syncFromListingSearch(arrival, departure, this.search.partySize());
      }

      const map = this.store.availabilityMap();
      if (Object.keys(map).length > 0) {
        this.booking.mergeListingAvailability(map);
      }

      const booked = this.bookedRows();
      const nextOpenKey = `${syncKey}|${booked.map((row) => row.cabin.id).join(',')}|${Object.keys(map).length}`;
      if (nextOpenKey === this.lastNextOpenKey) {
        return;
      }
      this.lastNextOpenKey = nextOpenKey;
      this.booking.refreshNextOpenLabels(
        booked.map((row) => row.cabin.id),
        departure,
        map,
      );
    });
  }

  nextOpenLabel(cabinId: number): string {
    return this.booking.nextOpenLabels()[cabinId] ?? 'Finding open nights…';
  }

  formatBarDate(value: Date | null): string {
    if (!value) {
      return 'Add date';
    }
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(value);
  }

  /** "Mon" and "Dec 14, 2026" separately, so narrow screens can drop the weekday instead of truncating. */
  barWeekday(value: Date): string {
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(value);
  }

  barDate(value: Date): string {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(value);
  }

  openCalendar(field: RangeCalendarField): void {
    this.calendarField.set(field);
    if (!this.calendarOpen()) {
      this.calendarDraft.set(initialDraft(this.search.checkIn(), this.search.checkOut(), field));
    }
    this.calendarOpen.set(true);
  }

  onDraftChange(selection: RangeSelection): void {
    this.calendarDraft.set(selection);
  }

  openGuests(popover: { toggle(event: Event): void }, event: Event): void {
    this.calendarOpen.set(false);
    popover.toggle(event);
  }

  applyDates(selection: RangeSelection): void {
    this.search.setCheckIn(selection.checkIn);
    this.search.setCheckOut(selection.checkOut);
    if (this.search.canSearch()) {
      this.updateAvailability();
    }
  }

  setSort(value: string): void {
    this.store.sort.set(value === 'desc' ? 'desc' : 'asc');
  }

  cabinNumber(cabin: CabinListingModel): string {
    const index = CABIN_LISTINGS.findIndex((item) => item.id === cabin.id);
    return String(index + 1).padStart(2, '0');
  }

  photos(cabin: CabinListingModel): CarouselPhoto[] {
    return cabin.gallery.slice(0, 4).map((src, index) => ({ src, alt: `${cabin.name} photo ${index + 1}` }));
  }

  chips(cabin: CabinListingModel): AmenityChip[] {
    return CHIP_ORDER.filter((chip) => cabin[chip.key]);
  }

  /**
   * Nightly rate to show and sort by: the live quote, else the catalog "from" price. The worker
   * returns 0 when it cannot price a stay, so 0 / missing / non-finite count as unpriced (null).
   */
  nightlyFrom(row: CabinAvailabilityRow): number | null {
    const quoted = row.quote?.nightlyRate;
    if (isUsablePrice(quoted)) {
      return quoted;
    }
    const catalog = row.cabin.nightlyFrom;
    return isUsablePrice(catalog) ? catalog : null;
  }

  /** Quoted stay total for searched dates (no estimate before a search, none when unpriced). */
  stayTotal(row: CabinAvailabilityRow): number | null {
    if (!this.searched() || !row.quote) {
      return null;
    }
    const total = row.quote.totalPrice;
    return isUsablePrice(total) ? total : null;
  }

  nightsLabel(nights: number): string {
    return nightsLabel(nights);
  }

  /**
   * "View availability & book multiple cabins": smooth-scroll to the multi-cabin band (instant
   * under prefers-reduced-motion), land below the sticky header via `scroll-margin-top`, and
   * move focus to the band.
   */
  scrollToGroup(event?: Event): void {
    event?.preventDefault();
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const target = this.document.getElementById('group');
    if (!target) {
      return;
    }
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    target.focus({ preventScroll: true });
  }

  updateAvailability(): void {
    if (!this.search.canSearch()) {
      return;
    }
    this.calendarOpen.set(false);
    this.lastFetchKey = '';
    this.lastNextOpenKey = '';
    void this.router.navigate(['/cabins'], { queryParams: this.search.toQuery() });
    this.store.updateAvailability();
    const query = this.search.toQuery();
    this.lastFetchKey = `${query['from']}|${query['to']}|${query['adults']}|${query['children']}|${query['infants']}|${query['pets']}`;
  }
}

/** "Dec 14 – 17, 2026", or "Dec 30, 2026 – Jan 2, 2027" across months/years. */
export function formatStayRange(arrival: Date, departure: Date): string {
  const sameYear = arrival.getFullYear() === departure.getFullYear();
  const sameMonth = sameYear && arrival.getMonth() === departure.getMonth();
  if (sameMonth) {
    return `${RANGE_MONTH.format(arrival)} – ${departure.getDate()}, ${departure.getFullYear()}`;
  }
  if (sameYear) {
    return `${RANGE_MONTH.format(arrival)} – ${RANGE_MONTH.format(departure)}, ${departure.getFullYear()}`;
  }
  return `${RANGE_MONTH.format(arrival)}, ${arrival.getFullYear()} – ${RANGE_MONTH.format(departure)}, ${departure.getFullYear()}`;
}
