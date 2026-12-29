import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Drawer } from 'primeng/drawer';

import {
  AMENITY_GROUPS,
  CABIN_LISTINGS,
  CABIN_POLICIES,
  amenityIcon,
  cabinBySlug,
  neighbourCabins,
  padCabinNumber,
} from '../../core/content/cabin-catalog';
import {
  CABIN_HOUSE_RULES,
  cabinDetailBySlug,
  sizesForHero,
  sizesForTile,
  srcsetFor,
} from '../../core/content/cabin-detail-data';
import { SITE_ADDRESS, SITE_EMAIL_MAILTO } from '../../core/content/site-nav';
import { BookingChannelStateService } from '../../core/booking/channel/booking-channel-state.service';
import { SearchState } from '../../core/search/search-state.service';
import { startOfDay } from '../../core/utils/date-utils';
import { reviewsForCabin } from '../content/reviews/reviews.data';
import { environment } from '../../../environments/environment';
import { customBookingReservationsOff } from '../../core/booking/booking-reservations-off';
import { ReservationsOffBanner } from '../custom-booking/reservations-off-banner/reservations-off-banner';
import { MapEmbed } from '../../layout/map-embed/map-embed';
import { ModalDialog } from '../../shared/modal-dialog/modal-dialog';
import {
  RangeCalendarField,
  RangeCalendarOverlay,
} from '../../shared/range-calendar/range-calendar-overlay';
import {
  RangeSelection,
  monthStart,
  nightsLabel,
} from '../../shared/range-calendar/range-calendar.model';
import { RrIcon } from '../../shared/rr-icon/rr-icon';
import { CabinBookingCard } from './cabin-booking/cabin-booking-card';
import {
  CabinBookingSource,
  ChannelCabinBookingSource,
  SearchCabinBookingSource,
  cabinCheckoutHref,
} from './cabin-booking/cabin-booking-source';
import { CabinMore } from './cabin-more/cabin-more';
import { CabinPolicies } from './cabin-policies/cabin-policies';
import {
  CabinSection,
  CabinSectionNav,
  scrollToSection,
} from './cabin-section-nav/cabin-section-nav';
import { resolveOpener, trackOpener } from '../../shared/modal/modal-helpers';
import { attachLightboxOpenerCapture } from './photo-lightbox/photo-lightbox';
import { CabinPhotoCarousel } from './cabin-photo-carousel/cabin-photo-carousel';
import { CabinPhotoTour } from './cabin-photo-tour/cabin-photo-tour';

const RANGE_MONTH = new Intl.DateTimeFormat('en-US', { month: 'short' });

/** Compact stay range for the 375 mobile bar: "Dec 14–17", or "Dec 30 – Jan 2" across months. */
export function compactRange(checkIn: Date, checkOut: Date): string {
  const inMonth = RANGE_MONTH.format(checkIn);
  const sameMonth =
    checkIn.getFullYear() === checkOut.getFullYear() && checkIn.getMonth() === checkOut.getMonth();
  return sameMonth
    ? `${inMonth} ${checkIn.getDate()}–${checkOut.getDate()}`
    : `${inMonth} ${checkIn.getDate()} – ${RANGE_MONTH.format(checkOut)} ${checkOut.getDate()}`;
}

const useCustomBookingComponents = environment.useCustomBookingComponents === true;

/** Reviews shown on the page before "Show all N reviews". */
export const VISIBLE_CABIN_REVIEWS = 4;

export const CABIN_SECTIONS: CabinSection[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'amenities', label: 'Amenities' },
  { id: 'pets-rules', label: 'Pets & rules' },
  { id: 'location', label: 'Location' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'policies', label: 'Policies' },
];

/** "Shower, towels, hair dryer, shampoo, conditioner, body soap. Linens, extra pillows and room-darkening shades." */
export function bathroomLine(): string {
  const items = AMENITY_GROUPS.find((group) => group.title === 'Bathroom & laundry')?.items ?? [];
  const lower = (value: string) => value.charAt(0).toLowerCase() + value.slice(1);
  const bath = items.slice(0, 6);
  const linens = items.slice(6, 9);
  const sentence = (list: string[]) =>
    list.length > 1
      ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
      : (list[0] ?? '');
  const first = bath.map((item, index) => (index === 0 ? item : lower(item))).join(', ');
  const second = sentence(linens.map((item, index) => (index === 0 ? item : lower(item))));
  return [first, second]
    .filter(Boolean)
    .map((part) => `${part}.`)
    .join(' ');
}

const DIRECTIONS_URL =
  'https://www.google.com/maps/dir/?api=1&destination=11611+Lindy+Lane+Rogers+AR+72756';

@Component({
  selector: 'app-cabin-detail',
  styleUrl: './cabin-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    CabinPhotoCarousel,
    CabinPhotoTour,
    Drawer,
    ReservationsOffBanner,
    MapEmbed,
    ModalDialog,
    RangeCalendarOverlay,
    RrIcon,
    CabinBookingCard,
    CabinMore,
    CabinPolicies,
    CabinSectionNav,
  ],
  providers: useCustomBookingComponents
    ? [
        BookingChannelStateService,
        { provide: CabinBookingSource, useClass: ChannelCabinBookingSource },
      ]
    : [{ provide: CabinBookingSource, useClass: SearchCabinBookingSource }],
  templateUrl: './cabin-detail.html',
})
export class CabinDetail {
  readonly search = inject(SearchState);
  readonly booking = inject(CabinBookingSource);
  private readonly route = inject(ActivatedRoute);
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly slug = toSignal(this.route.paramMap.pipe(map((params) => params.get('slug'))), {
    initialValue: null,
  });

  readonly cabin = computed(() => cabinBySlug(this.slug()));
  readonly detail = computed(() => cabinDetailBySlug(this.slug()));
  readonly cabinCount = CABIN_LISTINGS.length;
  readonly neighbours = computed(() => neighbourCabins(this.slug()));
  readonly pad = padCabinNumber;
  readonly mosaic = computed(() => this.detail()?.mosaic ?? []);
  readonly mobileCarousel = computed(() => this.detail()?.mobileCarousel ?? []);
  readonly tourOpen = signal(false);
  readonly drawerOpen = signal(false);
  readonly sheetOpen = signal(false);
  readonly sheetField = signal<RangeCalendarField>('check-in');
  readonly sheetMonth = signal(monthStart(new Date()));
  readonly amenitiesOpen = signal(false);
  readonly reviewsOpen = signal(false);
  /** The control that opened the current dialog, so focus returns to it even on iOS Safari. */
  readonly dialogOpener = signal<HTMLElement | null>(null);
  private readonly openers = this.browser ? trackOpener(this.doc) : null;
  readonly minDate = startOfDay(new Date());

  readonly sections = CABIN_SECTIONS;
  readonly policies = CABIN_POLICIES;
  readonly houseRules = CABIN_HOUSE_RULES;
  readonly srcsetFor = srcsetFor;
  readonly sizesForHero = sizesForHero;
  readonly sizesForTile = sizesForTile;
  readonly addressLines = SITE_ADDRESS.split(', Rogers').map((part, index) =>
    index === 0 ? part : `Rogers${part}`,
  );
  readonly directionsUrl = DIRECTIONS_URL;
  readonly bathroomLine = bathroomLine();
  readonly useCustomBooking = useCustomBookingComponents;
  readonly reservationsOffPreview = customBookingReservationsOff();

  readonly featuredAmenities = computed(() => {
    const detail = this.detail();
    if (!detail) {
      return [];
    }
    return detail.featuredAmenities.map((row) => ({
      ...row,
      icon: amenityIcon(row.label),
    }));
  });

  readonly amenityGroups = computed(() => this.detail()?.amenityGroups ?? AMENITY_GROUPS);
  readonly amenityCount = computed(() => this.detail()?.amenityCount ?? 0);

  readonly reviews = computed(() => reviewsForCabin(this.slug() ?? ''));
  readonly visibleReviews = computed(() => this.reviews().slice(0, VISIBLE_CABIN_REVIEWS));
  readonly storedReviewCount = computed(() => this.reviews().length);
  readonly airbnbRatingLabel = computed(() => this.detail()?.airbnbRatingLabel ?? '—');
  readonly airbnbReviewCount = computed(() => this.detail()?.airbnbReviewCount ?? 0);

  readonly sectionPath = computed(() => `/cabins/${this.slug() ?? ''}`);

  readonly messageHostHref = computed(
    () =>
      `${SITE_EMAIL_MAILTO}?subject=${encodeURIComponent(this.cabin()?.name ?? 'Remotely Rogers')}`,
  );

  /** Mobile bar second line once dates are chosen, e.g. "3 nights · Dec 14–17". */
  readonly mobileStay = computed(() => {
    const checkIn = this.booking.checkIn();
    const checkOut = this.booking.checkOut();
    if (!checkIn || !checkOut) {
      return null;
    }
    return `${nightsLabel(this.booking.nights())} · ${compactRange(checkIn, checkOut)}`;
  });

  /** Reviews links are `path#reviews` (see `<base href>`) and scroll in place. */
  goToSection(event: Event, id: string): void {
    scrollToSection(this.doc, event, id);
  }

  /** Default-site checkout link (kept for the single-cabin booking-entry spec). */
  readonly bookHref = computed(() => cabinCheckoutHref(this.cabin(), this.search));

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(attachLightboxOpenerCapture(this.doc));
    destroyRef.onDestroy(() => this.openers?.stop());
    effect(() => {
      const params = this.route.snapshot.queryParamMap;
      this.search.hydrate(params);
    });

    // Connect the booking backend in the browser only, and again when prev/next switches cabin.
    const connected = signal(false);
    afterNextRender(() => connected.set(true));
    effect(() => {
      const cabin = this.cabin();
      if (cabin && connected()) {
        untracked(() => this.booking.connect(cabin));
      }
    });

    effect(() => {
      const open = this.sheetOpen();
      const month = this.sheetMonth();
      if (open && this.browser) {
        untracked(() => this.booking.showMonth(month));
      }
    });
  }

  openPhotoTour(): void {
    this.dialogOpener.set(resolveOpener(this.doc, this.openers));
    this.tourOpen.set(true);
  }

  readonly mobileCarouselPhotos = computed(() =>
    this.mobileCarousel().map((photo) => ({
      src: photo.large,
      alt: `${this.cabin()?.name ?? 'Cabin'} — ${photo.alt}`,
    })),
  );

  /** Mobile bar: dates first (sheet), then the booking drawer for guests and Continue. */
  onMobileBook(): void {
    if (this.booking.checkIn() && this.booking.checkOut()) {
      this.drawerOpen.set(true);
    } else {
      this.openSheet('check-in');
    }
  }

  /** Opens the amenities or reviews dialog, remembering the pressed control for focus return. */
  openDialog(which: 'amenities' | 'reviews'): void {
    this.dialogOpener.set(resolveOpener(this.doc, this.openers));
    (which === 'amenities' ? this.amenitiesOpen : this.reviewsOpen).set(true);
  }

  openSheet(field: RangeCalendarField): void {
    this.drawerOpen.set(false);
    this.sheetField.set(field);
    this.sheetOpen.set(true);
  }

  onSheetApply(selection: RangeSelection): void {
    this.booking.applyRange(selection);
  }
}
