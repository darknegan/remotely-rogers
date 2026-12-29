import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CABIN_LISTINGS, CabinListing, padCabinNumber } from '../../../core/content/cabin-catalog';
import { CabinDetailRecord, cabinDetailMetaBySlug } from '../../../core/content/cabin-detail-data';
import { RrIcon } from '../../../shared/rr-icon/rr-icon';

/** Cross-sell band ("Book this cabin with others on one calendar") and the other five cabins. */
@Component({
  selector: 'app-cabin-more',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RrIcon],
  templateUrl: './cabin-more.html',
  styleUrl: './cabin-more.scss',
  // No box of its own: the two sections are laid out by the page like direct children.
  host: { style: 'display: contents' },
})
export class CabinMore {
  readonly cabin = input.required<CabinListing>();
  readonly detail = input<CabinDetailRecord | null>(null);
  readonly allCabins = CABIN_LISTINGS;
  readonly others = computed(() =>
    CABIN_LISTINGS.filter((other) => other.slug !== this.cabin().slug),
  );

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
