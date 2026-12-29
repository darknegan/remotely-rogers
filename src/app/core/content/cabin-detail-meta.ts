import { CABIN_DETAIL_DEFAULTS } from './cabin-detail-defaults';
import type { CabinDetailMeta } from './cabin-detail-types';

export function cabinDetailMetaBySlug(slug: string | null | undefined): CabinDetailMeta | undefined {
  if (!slug) {
    return undefined;
  }
  const def = CABIN_DETAIL_DEFAULTS[slug];
  if (!def) {
    return undefined;
  }
  return {
    routeSlug: def.routeSlug,
    name: def.name,
    airbnbRating: def.airbnbRating,
    airbnbRatingLabel: def.airbnbRatingLabel,
    airbnbReviewCount: def.airbnbReviewCount,
    guestFavorite: def.guestFavorite,
    qualityBadge: def.qualityBadge,
    bedrooms: def.bedrooms,
    beds: def.beds,
    baths: def.baths,
    privateEntrance: def.privateEntrance,
    squareFeet: def.squareFeet,
    acreage: def.acreage,
    quietHours: def.quietHours,
    petFeeUsd: def.petFeeUsd,
  };
}