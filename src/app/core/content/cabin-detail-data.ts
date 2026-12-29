import {
  CABIN_DETAIL_DEFAULTS,
  CABIN_HOUSE_RULES,
  type CabinDetailDefaults,
} from './cabin-detail-defaults';
import {
  CABIN_PHOTO_LAYOUT,
  cabinGalleryPhoto,
  type CabinPhotoLayout,
} from './cabin-gallery-layout';
import type { CabinGalleryPhoto } from './cabin-gallery-photos';
import type {
  CabinAmenityGroup,
  CabinDetailMeta,
  CabinDetailRecord,
  CabinFeaturedAmenity,
  CabinSleepingSpace,
} from './cabin-detail-types';

export type {
  CabinAmenityGroup,
  CabinDetailMeta,
  CabinDetailRecord,
  CabinFeaturedAmenity,
  CabinSleepingSpace,
} from './cabin-detail-types';
export type { CabinGalleryPhoto } from './cabin-gallery-photos';
export { CABIN_HOUSE_RULES } from './cabin-detail-defaults';

const SHARED_GAME_ROOM_SUBLABEL = 'Shared game room in the main house';

export const PHOTO_TOUR_CATEGORIES = [
  'Living Room',
  'Bedrooms',
  'Kitchen & Dining',
  'Bathroom',
  'Outdoor & Deck',
  'Property Grounds',
] as const;

export function srcsetFor(photo: CabinGalleryPhoto): string {
  return `${photo.small} ${photo.smallWidth}w, ${photo.large} ${photo.largeWidth}w`;
}

export function sizesForHero(): string {
  return '(min-width: 901px) 58vw, 100vw';
}

export function sizesForTile(): string {
  return '(min-width: 901px) 21vw, 50vw';
}

const photo = cabinGalleryPhoto;

function normalizeAmenityRaw(raw: string): string {
  return raw
    .replace(/\u202f/g, ' ')
    .replace(/^Indoor fireplace: electric$/i, 'Indoor fireplace')
    .replace(/^Indoor fireplace: gas$/i, 'Indoor fireplace')
    .replace(/^Private patio or balcony$/i, 'Patio or balcony');
}

/** Guest-facing labels in the all-amenities dialog. */
export function guestAmenityLabel(raw: string): string {
  const normalized = normalizeAmenityRaw(raw);
  if (normalized === 'Pool table' || normalized === 'Board games') {
    return `${normalized} (shared game room in the main house)`;
  }
  return normalized;
}

function featuredDisplayLabel(raw: string): string {
  return normalizeAmenityRaw(raw);
}

function featuredSublabel(raw: string): string | null {
  const base = featuredDisplayLabel(raw);
  if (base === 'Pool table' || base === 'Board games') {
    return SHARED_GAME_ROOM_SUBLABEL;
  }
  return null;
}

function labelGroupsForGuest(
  groups: readonly { title: string; items: readonly string[] }[],
): CabinAmenityGroup[] {
  return groups.map((group) => ({
    title: group.title,
    items: group.items.map(guestAmenityLabel),
  }));
}

function amenityDialogCount(groups: readonly CabinAmenityGroup[]): number {
  return groups.reduce((sum, group) => sum + group.items.length, 0);
}

function buildFeatured(def: CabinDetailDefaults): CabinFeaturedAmenity[] {
  const featured: CabinFeaturedAmenity[] = [];
  const seen = new Set<string>();
  const push = (raw: string, standout: boolean) => {
    const label = featuredDisplayLabel(raw);
    if (seen.has(label)) {
      return;
    }
    seen.add(label);
    featured.push({
      label,
      standout,
      sublabel: featuredSublabel(raw),
    });
  };
  for (const raw of def.standout) {
    push(raw, true);
  }
  for (const raw of def.featuredFill) {
    if (featured.length >= 8) {
      break;
    }
    push(raw, false);
  }
  return featured;
}

function buildRecord(slug: string): CabinDetailRecord {
  const def = CABIN_DETAIL_DEFAULTS[slug];
  const layout = CABIN_PHOTO_LAYOUT[slug];
  if (!def || !layout) {
    throw new Error(`Missing cabin detail defaults for ${slug}`);
  }
  const amenityGroups = labelGroupsForGuest(def.amenityGroups);
  const sleeping: CabinSleepingSpace[] = def.sleeping.map((space) => ({
    name: space.name,
    beds: space.beds,
    photo: space.photoKey ? photo(space.photoKey) : null,
  }));
  const tour: Record<string, CabinGalleryPhoto[]> = {};
  for (const [category, keys] of Object.entries(layout.tour)) {
    tour[category] = keys.map(photo);
  }
  const allPhotos = layout.allPhotoKeys.map(photo);
  return {
    routeSlug: def.routeSlug,
    name: def.name,
    heroPhoto: photo(layout.heroKey),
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
    sleeping,
    featuredAmenities: buildFeatured(def),
    amenityGroups,
    amenityCount: amenityDialogCount(amenityGroups),
    mosaic: layout.mosaicKeys.map(photo),
    mobileCarousel: layout.carouselKeys.map(photo),
    tour,
    allPhotos,
    gallery: allPhotos.map((p) => p.large),
  };
}

const recordCache = new Map<string, CabinDetailRecord>();

function cachedRecord(slug: string): CabinDetailRecord | undefined {
  if (!CABIN_DETAIL_DEFAULTS[slug]) {
    return undefined;
  }
  let hit = recordCache.get(slug);
  if (!hit) {
    hit = buildRecord(slug);
    recordCache.set(slug, hit);
  }
  return hit;
}

export function cabinDetailBySlug(slug: string | null | undefined): CabinDetailRecord | undefined {
  if (!slug) {
    return undefined;
  }
  return cachedRecord(slug);
}

export { cabinDetailMetaBySlug } from './cabin-detail-meta';
export { cabinHeroPhoto, gallerySrcset } from './cabin-gallery-layout';