import type { CabinGalleryPhoto } from './cabin-gallery-photos';

export interface CabinSleepingSpace {
  readonly name: string;
  readonly beds: string;
  readonly photo: CabinGalleryPhoto | null;
}

export interface CabinFeaturedAmenity {
  readonly label: string;
  readonly standout: boolean;
  readonly sublabel: string | null;
}

export interface CabinAmenityGroup {
  readonly title: string;
  readonly items: readonly string[];
}

export interface CabinDetailRecord {
  readonly routeSlug: string;
  readonly name: string;
  readonly heroPhoto: CabinGalleryPhoto;
  readonly airbnbRating: number;
  readonly airbnbRatingLabel: string;
  readonly airbnbReviewCount: number;
  readonly guestFavorite: boolean;
  readonly qualityBadge: string | null;
  readonly bedrooms: number;
  readonly beds: number;
  readonly baths: number;
  readonly privateEntrance: boolean;
  readonly squareFeet: number | null;
  readonly acreage: number;
  readonly quietHours: string | null;
  readonly petFeeUsd: number;
  readonly sleeping: readonly CabinSleepingSpace[];
  readonly featuredAmenities: readonly CabinFeaturedAmenity[];
  readonly amenityGroups: readonly CabinAmenityGroup[];
  readonly amenityCount: number;
  readonly mosaic: readonly CabinGalleryPhoto[];
  readonly mobileCarousel: readonly CabinGalleryPhoto[];
  readonly tour: Readonly<Record<string, readonly CabinGalleryPhoto[]>>;
  readonly allPhotos: readonly CabinGalleryPhoto[];
  readonly gallery: readonly string[];
}

export interface CabinDetailMeta {
  readonly routeSlug: string;
  readonly name: string;
  readonly airbnbRating: number;
  readonly airbnbRatingLabel: string;
  readonly airbnbReviewCount: number;
  readonly guestFavorite: boolean;
  readonly qualityBadge: string | null;
  readonly bedrooms: number;
  readonly beds: number;
  readonly baths: number;
  readonly privateEntrance: boolean;
  readonly squareFeet: number | null;
  readonly acreage: number;
  readonly quietHours: string | null;
  readonly petFeeUsd: number;
}