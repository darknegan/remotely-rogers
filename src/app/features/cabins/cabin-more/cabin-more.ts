import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CABIN_LISTINGS, CabinListing, padCabinNumber } from '../../../core/content/cabin-catalog';
import { cabinDetailMetaBySlug } from '../../../core/content/cabin-detail-meta';
import type { CabinDetailRecord } from '../../../core/content/cabin-detail-types';
import { cabinHeroPhoto, gallerySrcset } from '../../../core/content/cabin-gallery-layout';
import type { CabinGalleryPhoto } from '../../../core/content/cabin-gallery-photos';
import { RrIcon } from '../../../shared/rr-icon/rr-icon';

/** Cross-sell band ("Book this cabin with others on one calendar") and the other five cabins. */
@Component({
  selector: 'app-cabin-more',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RrIcon],
  templateUrl: './cabin-more.html',
  styleUrl: './cabin-more.scss',
  host: { style: 'display: contents' },
})
export class CabinMore {
  readonly cabin = input.required<CabinListing>();
  readonly detail = input<CabinDetailRecord | null>(null);
  readonly multiCabinBookingEnabled = input(true);
  readonly allCabins = CABIN_LISTINGS;
  readonly others = computed(() =>
    CABIN_LISTINGS.filter((other) => other.slug !== this.cabin().slug),
  );

  readonly srcsetFor = gallerySrcset;

  heroFor(slug: string): CabinGalleryPhoto | undefined {
    return cabinHeroPhoto(slug);
  }

  ratingFor(slug: string): string {
    return cabinDetailMetaBySlug(slug)?.airbnbRatingLabel ?? '—';
  }

  reviewsFor(slug: string): number {
    return cabinDetailMetaBySlug(slug)?.airbnbReviewCount ?? 0;
  }

  pad(value: number): string {
    return padCabinNumber(value);
  }
}