#!/usr/bin/env node
/**
 * Copies optimized cabin gallery WebPs from the redesign store into public/
 * and generates src/app/core/content/cabin-detail-data.ts (photo URLs + per-cabin facts).
 *
 * Source: /cursor/stores/bot/remotely-rogers-cabin-redesign/ (see README.md there).
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const storeCandidates = [
  '/cursor/stores/bot/remotely-rogers-cabin-redesign',
  '/cursor/stores/store-ddd01822-241f-465c-a6d5-c8c070b8841a/remotely-rogers-cabin-redesign',
];
const storeRoot = storeCandidates.find((p) => existsSync(join(p, 'manifest.json')));
if (!storeRoot) {
  console.error('Cabin redesign store not found. Tried:', storeCandidates.join(', '));
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(storeRoot, 'manifest.json'), 'utf8'));
const airbnb = JSON.parse(readFileSync(join(storeRoot, 'airbnb-assets/cabins-data.json'), 'utf8'));

const PUBLIC_GALLERY = join(repoRoot, 'public/media/cabins/gallery');
const OUT_TS = join(repoRoot, 'src/app/core/content/cabin-detail-data.ts');

const ROUTE_SLUG_BY_MANIFEST_KEY = {
  'black-gum-getaway': 'black-gum-getaway-cozy-forest-a-frame-near-bentonville',
  'black-walnut-bungalow': 'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville',
  'dogwood-den': 'dogwood-den--cozy-forest-a-frame-near-bentonville',
  'post-oak-perch': 'post-oak-perch-cozy-forest-a-frame-near-bentonville',
  'running-spring-retreat': 'running-spring-retreat-cozy-forest-a-frame-near-bentonville',
  'white-oak-haven': 'white-oak-haven-cozy-forest-a-frame-near-bentonville',
};

const MANIFEST_KEY_BY_AIRBNB = {
  'black-gum-getaway': 'black-gum-getaway',
  'black-walnut-bungalow': 'black-walnut-bungalow',
  'dogwood-den': 'dogwood-den',
  'post-oak-perch': 'post-oak-perch',
  'running-spring-retreat': 'running-spring-retreat',
  'white-oak-haven': 'white-oak-haven',
};

const STANDOUT_BY_ROUTE = {
  'black-gum-getaway-cozy-forest-a-frame-near-bentonville': [
    'Pool table',
    'Board games',
    'Indoor fireplace: electric',
    'Fire pit',
    'BBQ grill',
    'Dedicated workspace',
  ],
  'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville': [
    'Pool table',
    'Board games',
    'Books and reading material',
    'Dedicated workspace',
  ],
  'dogwood-den--cozy-forest-a-frame-near-bentonville': [
    'Indoor fireplace',
    'Dedicated workspace',
    'Top 5% of homes',
  ],
  'post-oak-perch-cozy-forest-a-frame-near-bentonville': [
    'Indoor fireplace',
    'Rice maker',
    'Patio or balcony',
    'Heating - split type ductless system',
  ],
  'running-spring-retreat-cozy-forest-a-frame-near-bentonville': [
    'Indoor fireplace',
    'Dedicated workspace',
  ],
  'white-oak-haven-cozy-forest-a-frame-near-bentonville': [
    'Lake access',
    "Pack 'n play/Travel crib",
    'Private entrance',
    'Private patio or balcony',
    'Outdoor furniture',
    'Ceiling fan',
    'Dining table',
    'Indoor fireplace: electric',
    'Long term stays allowed',
  ],
};

const BEDROOM_PHOTO_BY_SPACE = {
  'black-gum-getaway-cozy-forest-a-frame-near-bentonville': {
    'Bedroom 1': '11-bedroom-1-queen.jpg',
    'Bedroom 2': '16-bedroom-2-twin-beds.jpg',
  },
  'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville': {
    'Bedroom 1': '09-bedroom-queen.jpg',
    'Bedroom 2': '09-bedroom-queen.jpg',
  },
  'dogwood-den--cozy-forest-a-frame-near-bentonville': {
    'Bedroom 1': '07-bedroom-2-twin-beds.jpg',
    'Bedroom 2': '04-bedroom-queen.jpg',
  },
  'post-oak-perch-cozy-forest-a-frame-near-bentonville': {
    'Bedroom 1': '07-bedroom-queen.jpg',
    'Bedroom 2': '07-bedroom-queen.jpg',
  },
  'running-spring-retreat-cozy-forest-a-frame-near-bentonville': {
    'Bedroom 1': '09-bedroom-queen.jpg',
    'Bedroom 2': '09-bedroom-queen.jpg',
  },
  'white-oak-haven-cozy-forest-a-frame-near-bentonville': {
    'Bedroom 1': '04-bedroom-loft-queen.jpg',
    'Bedroom 2': '08-bedroom-twin-beds.jpg',
  },
};

const HERO_FILENAME_BY_ROUTE = {
  'black-gum-getaway-cozy-forest-a-frame-near-bentonville': '08-living-room.jpg',
  'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville': '02-exterior-summer.jpg',
  'dogwood-den--cozy-forest-a-frame-near-bentonville': '14-living-room-kitchen.jpg',
  'post-oak-perch-cozy-forest-a-frame-near-bentonville': '03-dining-area.jpg',
  'running-spring-retreat-cozy-forest-a-frame-near-bentonville': '04-living-dining.jpg',
  'white-oak-haven-cozy-forest-a-frame-near-bentonville': '17-exterior-balcony.jpg',
};

const SITE_QUIET_HOURS = '10:00 PM–8:00 AM';
const DEFAULT_ACREAGE = 70;
const PET_FEE_USD = 50;

function publicUrl(relativeFromStore) {
  return `/media/cabins/gallery/${relativeFromStore}`;
}

function ensureCopy(srcAbs, destAbs) {
  mkdirSync(dirname(destAbs), { recursive: true });
  if (!existsSync(destAbs)) {
    copyFileSync(srcAbs, destAbs);
  }
}

// Copy each unique image variant once.
for (const [, entry] of Object.entries(manifest.images)) {
  for (const variant of ['large', 'small']) {
    const rel = entry[variant].path;
    const src = join(storeRoot, rel);
    const dest = join(PUBLIC_GALLERY, rel.replace(/^images\//, ''));
    ensureCopy(src, dest);
  }
}

function variantUrls(imageKey) {
  const entry = manifest.images[imageKey];
  if (!entry) {
    throw new Error(`Unknown image key: ${imageKey}`);
  }
  const largeRel = entry.large.path.replace(/^images\//, '');
  const smallRel = entry.small.path.replace(/^images\//, '');
  return {
    large: publicUrl(largeRel),
    small: publicUrl(smallRel),
    largeWidth: entry.large.width,
    largeHeight: entry.large.height,
    smallWidth: entry.small.width,
    smallHeight: entry.small.height,
  };
}

function photoByFilename(cabinKey, filename) {
  const cabin = manifest.cabins[cabinKey];
  const hit = cabin.photos.find((p) => p.filename === filename);
  if (!hit) {
    throw new Error(`${cabinKey}: missing photo ${filename}`);
  }
  const urls = variantUrls(hit.image);
  const label = hit.label.replace(/-/g, ' ');
  const altBase = label.charAt(0).toUpperCase() + label.slice(1);
  return {
    id: filename,
    ...urls,
    alt: altBase,
    caption: hit.caption ?? null,
    tourCategory: hit.tourCategory,
    gameRoom:
      /shared-game-room|pool-table/i.test(hit.filename) ||
      /game room/i.test(hit.caption ?? '') ||
      /game room/i.test(hit.roomLabel ?? ''),
  };
}

function quietHoursFromAirbnb(cabinAirbnb) {
  for (const group of cabinAirbnb.houseRules ?? []) {
    for (const item of group.items ?? []) {
      if (item.title === 'Quiet hours' && item.detail) {
        return item.detail.replace(/\u202f/g, ' ').replace(/ - /g, '–').replace(/-/g, '–');
      }
    }
  }
  return null;
}

function offeredAmenities(cabinAirbnb) {
  const groups = [];
  let count = 0;
  for (const [title, items] of Object.entries(cabinAirbnb.amenities ?? {})) {
    const offered = items.filter((a) => a.available).map((a) => a.title);
    if (offered.length) {
      groups.push({ title, items: offered });
      count += offered.length;
    }
  }
  return { groups, count };
}

function sleepingSpaces(cabinAirbnb) {
  return (cabinAirbnb.sleepingArrangements ?? []).map((row) => ({
    name: row.room,
    beds: row.beds,
  }));
}

function qualityBadgeLabel(badge) {
  if (badge === 'TOP_5') return 'Top 5% of homes';
  if (badge === 'TOP_10') return 'Top 10% of homes';
  return null;
}

function formatRating(n) {
  if (n >= 5) return '5.0';
  return n.toFixed(2).replace(/0$/, '');
}

const SHARED_FEATURED = [
  'Wifi',
  'Kitchen',
  'Air conditioning',
  'Free parking on premises',
  'Self check-in',
  'Keypad',
];

function amenitySublabel(label) {
  if (label === 'Pool table' || label === 'Board games') {
    return 'Shared game room in the main house (open daily 11:00 AM–5:00 PM, closed Sunday).';
  }
  return null;
}

const cabinRecords = {};

for (const [manifestKey, cabinManifest] of Object.entries(manifest.cabins)) {
  const routeSlug = ROUTE_SLUG_BY_MANIFEST_KEY[manifestKey];
  const airbnbSlug = Object.keys(MANIFEST_KEY_BY_AIRBNB).find(
    (k) => MANIFEST_KEY_BY_AIRBNB[k] === manifestKey,
  );
  const cabinAirbnb = airbnb.cabins.find((c) => c.slug === airbnbSlug);
  if (!cabinAirbnb) {
    throw new Error(`No airbnb data for ${manifestKey}`);
  }

  const photos = cabinManifest.photos.map((p) => photoByFilename(manifestKey, p.filename));
  const photoById = Object.fromEntries(photos.map((p) => [p.id, p]));

  const mosaic = cabinManifest.mosaic.map((rel) => {
    const filename = rel.split('/').pop();
    return photoById[filename];
  });
  const mobileCarousel = cabinManifest.mobileCarousel.map((rel) => {
    const filename = rel.split('/').pop();
    return photoById[filename];
  });

  const tour = {};
  for (const [category, files] of Object.entries(cabinManifest.tour)) {
    const list = files
      .map((rel) => photoById[rel.split('/').pop()])
      .filter(Boolean);
    if (list.length) {
      tour[category] = list;
    }
  }

  const standout = STANDOUT_BY_ROUTE[routeSlug] ?? [];
  const featured = [];
  const seen = new Set();
  for (const label of standout) {
    if (!seen.has(label)) {
      featured.push({ label, standout: true, sublabel: amenitySublabel(label) });
      seen.add(label);
    }
  }
  for (const label of SHARED_FEATURED) {
    if (featured.length >= 8) break;
    if (!seen.has(label)) {
      featured.push({ label, standout: false, sublabel: amenitySublabel(label) });
      seen.add(label);
    }
  }

  const { groups: amenityGroups, count: amenityCount } = offeredAmenities(cabinAirbnb);
  const beds = Number.parseInt(cabinAirbnb.beds, 10);
  const bedrooms = Number.parseInt(cabinAirbnb.bedrooms, 10);
  const baths = Number.parseInt(cabinAirbnb.bathrooms, 10);

  let quietHours = quietHoursFromAirbnb(cabinAirbnb);
  if (manifestKey === 'black-walnut-bungalow') {
    quietHours = SITE_QUIET_HOURS;
  }

  const bedroomPhotos = BEDROOM_PHOTO_BY_SPACE[routeSlug] ?? {};
  const sleeping = sleepingSpaces(cabinAirbnb).map((space) => {
    const photoId = bedroomPhotos[space.name] ?? null;
    return { ...space, photo: photoId ? photoById[photoId] : null };
  });

  const heroPhoto = photoById[HERO_FILENAME_BY_ROUTE[routeSlug]];
  const privateEntrance = Object.values(cabinAirbnb.amenities ?? {})
    .flat()
    .some((a) => a.title === 'Private entrance' && a.available);

  let squareFeet = null;
  if (manifestKey === 'post-oak-perch') {
    squareFeet = 700;
  }

  cabinRecords[routeSlug] = {
    routeSlug,
    manifestKey,
    name: cabinManifest.cabinName,
    heroPhoto,
    airbnbRating: cabinAirbnb.rating,
    airbnbRatingLabel: formatRating(cabinAirbnb.rating),
    airbnbReviewCount: cabinAirbnb.reviewCount,
    guestFavorite: Boolean(cabinAirbnb.guestFavorite),
    qualityBadge: qualityBadgeLabel(cabinAirbnb.qualityBadge),
    guests: cabinAirbnb.guestCapacity,
    bedrooms,
    beds,
    baths,
    privateEntrance,
    squareFeet,
    acreage: DEFAULT_ACREAGE,
    quietHours,
    petFeeUsd: PET_FEE_USD,
    sleeping,
    featuredAmenities: featured.slice(0, 8),
    amenityGroups,
    amenityCount,
    standoutAmenities: standout,
    mosaic,
    mobileCarousel,
    tour,
    tourNote:
      manifestKey === 'dogwood-den'
        ? 'Grouped for the site; Airbnb does not publish a room tour for Dogwood Den.'
        : null,
    allPhotos: photos,
    gallery: photos.map((p) => p.large),
  };
}

function serializeValue(v, indent) {
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    const inner = v.map((item) => `${indent}  ${serializeValue(item, indent + '  ')}`).join(',\n');
    return `[\n${inner},\n${indent}]`;
  }
  const entries = Object.entries(v);
  const inner = entries
    .map(([k, val]) => `${indent}  ${JSON.stringify(k)}: ${serializeValue(val, indent + '  ')}`)
    .join(',\n');
  return `{\n${inner},\n${indent}}`;
}

const ts = `/** Generated by tools/sync-cabin-detail-assets.mjs — edit defaults in that script or this file. */
/* eslint-disable @typescript-eslint/no-loss-of-precision */

export interface CabinGalleryPhoto {
  readonly id: string;
  readonly large: string;
  readonly small: string;
  readonly largeWidth: number;
  readonly largeHeight: number;
  readonly smallWidth: number;
  readonly smallHeight: number;
  readonly alt: string;
  readonly caption: string | null;
  readonly tourCategory: string;
  readonly gameRoom: boolean;
}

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
  readonly manifestKey: string;
  readonly name: string;
  readonly heroPhoto: CabinGalleryPhoto;
  readonly airbnbRating: number;
  readonly airbnbRatingLabel: string;
  readonly airbnbReviewCount: number;
  readonly guestFavorite: boolean;
  readonly qualityBadge: string | null;
  readonly guests: number;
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
  readonly standoutAmenities: readonly string[];
  readonly mosaic: readonly CabinGalleryPhoto[];
  readonly mobileCarousel: readonly CabinGalleryPhoto[];
  readonly tour: Readonly<Record<string, readonly CabinGalleryPhoto[]>>;
  readonly tourNote: string | null;
  readonly allPhotos: readonly CabinGalleryPhoto[];
  readonly gallery: readonly string[];
}

export const CABIN_DETAIL_BY_SLUG: Record<string, CabinDetailRecord> = ${serializeValue(cabinRecords, '')} as const;

export function cabinDetailBySlug(slug: string | null | undefined): CabinDetailRecord | undefined {
  if (!slug) return undefined;
  return CABIN_DETAIL_BY_SLUG[slug];
}

export const PHOTO_TOUR_CATEGORIES = [
  'Living Room',
  'Bedrooms',
  'Kitchen & Dining',
  'Bathroom',
  'Outdoor & Deck',
  'Property Grounds',
] as const;

export function srcsetFor(photo: CabinGalleryPhoto): string {
  return \`\${photo.small} \${photo.smallWidth}w, \${photo.large} \${photo.largeWidth}w\`;
}

export function sizesForHero(): string {
  return '(min-width: 901px) 58vw, 100vw';
}

export function sizesForTile(): string {
  return '(min-width: 901px) 21vw, 50vw';
}
`;

writeFileSync(OUT_TS, ts);
console.log('Wrote', OUT_TS);
console.log('Gallery assets under', PUBLIC_GALLERY);