import { CurrencyPipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Drawer } from 'primeng/drawer';

import {
  AMENITY_GROUPS,
  CABIN_DESCRIPTION,
  CABIN_LISTINGS,
  cabinBySlug,
} from '../../core/content/cabin-catalog';
import { SITE_EMAIL, SITE_PHONE } from '../../core/content/site-nav';
import { SearchState } from '../../core/search/search-state.service';
import { nightCount, toDateKey } from '../../core/utils/date-utils';
import { averageRating } from '../../core/utils/reviews';
import { reviewsForCabin } from '../content/reviews/reviews.data';
import { bookingmoodProductId } from '../../core/booking/bookingmood-products';
import { environment } from '../../../environments/environment';
import { customBookingReservationsOff } from '../../core/booking/booking-reservations-off';
import { BookingPanel } from '../custom-booking/booking-panel/booking-panel';
import { ReservationsOffBanner } from '../custom-booking/reservations-off-banner/reservations-off-banner';
import { BookingBar } from '../../layout/booking-bar/booking-bar';

const useCustomBookingComponents = environment.useCustomBookingComponents === true;
import { MapEmbed } from '../../layout/map-embed/map-embed';
import { PhotoLightbox, attachLightboxOpenerCapture } from './photo-lightbox/photo-lightbox';
import { ReviewBand } from '../../shared/review-band/review-band';

@Component({
  selector: 'app-cabin-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CurrencyPipe,
    RouterLink,
    PhotoLightbox,
    Drawer,
    BookingBar,
    BookingPanel,
    ReservationsOffBanner,
    MapEmbed,
    ReviewBand,
  ],
  templateUrl: './cabin-detail.html',
})
export class CabinDetail {
  readonly search = inject(SearchState);
  private readonly route = inject(ActivatedRoute);
  private readonly slug = toSignal(this.route.paramMap.pipe(map((params) => params.get('slug'))), {
    initialValue: null,
  });

  readonly cabin = computed(() => cabinBySlug(this.slug()));
  readonly others = computed(() => CABIN_LISTINGS.filter((cabin) => cabin.slug !== this.slug()));
  /** Mosaic shows at most four photos; "View all photos" opens the full gallery. */
  readonly tiles = computed(() => this.cabin()?.gallery.slice(0, 4) ?? []);
  readonly galleryOpen = signal(false);
  readonly galleryIndex = signal(0);
  readonly widgetOpen = signal(false);
  readonly groups = AMENITY_GROUPS;
  readonly description = CABIN_DESCRIPTION;
  readonly email = SITE_EMAIL;
  readonly phone = SITE_PHONE;
  readonly useCustomBooking = useCustomBookingComponents;
  readonly reservationsOffPreview = customBookingReservationsOff();

  readonly nights = computed(() => {
    const arrival = this.search.checkIn();
    const departure = this.search.checkOut();
    if (!arrival || !departure || this.search.dateError()) {
      return 0;
    }
    return nightCount(arrival, departure);
  });

  readonly total = computed(() => {
    const cabin = this.cabin();
    return cabin ? this.nights() * cabin.nightlyFrom : 0;
  });

  readonly rating = computed(() => averageRating(reviewsForCabin(this.slug() ?? '')));

  readonly bookHref = computed(() => {
    const cabin = this.cabin();
    if (!cabin) {
      return '/cabins';
    }
    const productId = bookingmoodProductId(cabin.id);
    const url = new URL('/group-booking/checkout', environment.siteBaseUrl);
    url.searchParams.set('cabin', cabin.slug);
    if (productId) {
      url.searchParams.set('product_id', productId);
    }
    const arrival = this.search.checkIn();
    const departure = this.search.checkOut();
    if (arrival && departure && !this.search.dateError()) {
      url.searchParams.set('start', toDateKey(arrival));
      url.searchParams.set('end', toDateKey(departure));
      url.searchParams.set('guests', String(this.search.adults()));
    }
    return url.pathname + url.search;
  });

  constructor() {
    inject(DestroyRef).onDestroy(attachLightboxOpenerCapture(inject(DOCUMENT)));
    effect(() => {
      const params = this.route.snapshot.queryParamMap;
      this.search.hydrate(params);
    });
  }

  showPhoto(index: number): void {
    this.galleryIndex.set(index);
    this.galleryOpen.set(true);
  }
}
