import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { environment } from '../../../environments/environment';
import { CHECKOUT_CANCELLATION_POLICY_PLACEHOLDER } from '../booking/channel/booking-channel-guest-messages';
import { shortCabinName } from '../utils/reviews';
import { cabinDetailBySlug } from './cabin-detail-data';

/** Overview copy, split so the page can show a lead sentence, the body and a "Good to know" card. */
export interface CabinDescription {
  lead: string;
  body: string;
  /** Shown in the "Good to know" card. `null` hides the card. */
  dogsNote: string | null;
}

export interface CabinRoom {
  name: string;
  /** PLACEHOLDER: bed type per room is not known yet. `null` renders a "Bed type — data needed" box. */
  bedType: string | null;
}

export interface CabinListing {
  id: number;
  /** 1-based position on the property (Cabin 01 of 06). */
  number: number;
  slug: string;
  name: string;
  imageUrl: string;
  gallery: string[];
  guests: number;
  bedrooms: number;
  beds: number;
  baths: number;
  nightlyFrom: number;
  wifi: boolean;
  pets: boolean;
  parking: boolean;
  workspace: boolean;
  fireplace: boolean;
  privateEntrance: boolean;
  /** PLACEHOLDER: square footage is not known yet. `null` renders a "Square footage — data needed" tag. */
  squareFeet: number | null;
  rooms: CabinRoom[];
  description: CabinDescription;
  bookUrl: string;
}

const PHOTO: Record<string, string> = {
  'black-gum': '/media/cabins/black-gum.jpg',
  dogwood: '/media/cabins/dogwood.jpg',
  'running-spring': '/media/cabins/running-spring.jpg',
  'black-walnut': '/media/cabins/black-walnut.jpg',
  'white-oak': '/media/cabins/white-oak.jpg',
  'post-oak': '/media/cabins/post-oak.jpg',
};

const SHARED_GALLERY = ['/media/cabins/hero.jpg', '/media/cabins/03.jpg', '/media/cabins/10.jpg'];

function photoKey(slug: string): string {
  if (slug.startsWith('black-gum')) return 'black-gum';
  if (slug.startsWith('dogwood')) return 'dogwood';
  if (slug.startsWith('running-spring')) return 'running-spring';
  if (slug.startsWith('black-walnut')) return 'black-walnut';
  if (slug.startsWith('white-oak')) return 'white-oak';
  return 'post-oak';
}

/**
 * Shared overview copy (all six cabins use the same text today). Split from the old single
 * `CABIN_DESCRIPTION` string: the lead is its first sentence and the dogs note was its
 * trailing "NOTE: 2 friendly free-range GSP dogs live on site."
 */
export const CABIN_DESCRIPTION: CabinDescription = {
  lead: 'Welcome to Remotely Rogers, a six-cabin modern A-frame retreat.',
  body: 'Our central location in Rogers, AR invites guests to spend their days boating on Beaver Lake, wandering Crystal Bridges, or traversing the local MTB trails. Traveling with friends or extended family? Book multiple cabins to have separate spaces while enjoying time together.',
  dogsNote: '2 friendly free-range GSP dogs live on site.',
};

/** Pull-quote under the overview; same copy as the cabins page hero. */
export const CABIN_GLASS_WALL_QUOTE =
  'Each faces the trees through a full wall of glass — so the seasons are the view, from spring green to bare winter branches.';

/** Interior photo beside the pull-quote (real repo asset). */
export const CABIN_GLASS_WALL_PHOTO = '/media/cabins/03.jpg';

/** PLACEHOLDER: bed types per room. Replace `null` with e.g. 'Queen bed' once known. */
const SHARED_ROOMS: CabinRoom[] = [
  { name: 'Bedroom 1', bedType: null },
  { name: 'Bedroom 2', bedType: null },
];

/** PLACEHOLDER: square footage. Replace `null` with the number once known. */
const SHARED_SQUARE_FEET: number | null = null;

export const CABIN_LISTINGS: CabinListing[] = CABIN_CONFIG.cabins.map((cabin, index) => {
  const key = photoKey(cabin.slug);
  const detail = cabinDetailBySlug(cabin.slug);
  const fallbackImage = PHOTO[key];
  const imageUrl = detail?.heroPhoto.large ?? fallbackImage;
  const gallery =
    detail?.gallery ??
    [imageUrl, ...SHARED_GALLERY.filter((src) => src !== imageUrl)];
  const rooms =
    detail?.sleeping.map((space) => ({
      name: space.name,
      bedType: space.beds,
    })) ?? SHARED_ROOMS.map((room) => ({ ...room }));
  return {
    id: cabin.id,
    number: index + 1,
    slug: cabin.slug,
    name: shortCabinName(cabin.name),
    imageUrl,
    gallery: [...gallery],
    guests: detail?.guests ?? cabin.maxGuests,
    bedrooms: detail?.bedrooms ?? 2,
    beds: detail?.beds ?? 3,
    baths: detail?.baths ?? 1,
    nightlyFrom: 132,
    wifi: true,
    pets: true,
    parking: true,
    workspace: true,
    fireplace: true,
    privateEntrance: detail?.privateEntrance ?? false,
    squareFeet: detail?.squareFeet ?? SHARED_SQUARE_FEET,
    rooms,
    description: CABIN_DESCRIPTION,
    bookUrl: `${environment.siteBaseUrl}/group-booking?cabin=${cabin.slug}`,
  };
});

export function cabinBySlug(slug: string | null | undefined): CabinListing | undefined {
  if (!slug) {
    return undefined;
  }
  return CABIN_LISTINGS.find((cabin) => cabin.slug === slug);
}

/** Previous and next cabin on the property, wrapping around (Cabin 01's previous is Cabin 06). */
export function neighbourCabins(
  slug: string | null | undefined,
): { previous: CabinListing; next: CabinListing } | null {
  const index = CABIN_LISTINGS.findIndex((cabin) => cabin.slug === slug);
  if (index < 0 || CABIN_LISTINGS.length < 2) {
    return null;
  }
  const count = CABIN_LISTINGS.length;
  return {
    previous: CABIN_LISTINGS[(index - 1 + count) % count]!,
    next: CABIN_LISTINGS[(index + 1) % count]!,
  };
}

/** Two-digit cabin number: 1 → "01". */
export function padCabinNumber(value: number): string {
  return String(value).padStart(2, '0');
}

/** Icon names understood by `app-rr-icon`. */
export type RrIconName =
  | 'guests' | 'door' | 'bed' | 'bath' | 'wifi' | 'desk' | 'fire' | 'snow' | 'heat' | 'kitchen'
  | 'coffee' | 'bbq' | 'park' | 'patio' | 'paw' | 'star' | 'clock' | 'moon' | 'nosmoke' | 'child'
  | 'pin' | 'lake' | 'museum' | 'bike' | 'phone' | 'mail' | 'lock' | 'close' | 'cl' | 'cr' | 'ar'
  | 'grid' | 'mtn' | 'smoke' | 'doc' | 'plus' | 'minus' | 'aframe' | 'entry' | 'cal' | 'fan'
  | 'info';

export interface AmenityGroup {
  title: string;
  icon: RrIconName;
  items: string[];
}

export const AMENITY_GROUPS: AmenityGroup[] = [
  { title: 'Parking & facilities', icon: 'park', items: ['Parking', 'Patio or balcony'] },
  {
    title: 'Kitchen & dining',
    icon: 'kitchen',
    items: [
      'BBQ',
      'Kitchenette',
      'Coffee machine',
      'Cookware',
      'Microwave',
      'Oven',
      'Fridge and freezer',
      'Toaster',
      'Dishes',
      'Wine glasses',
      'Dining table',
      'Coffee',
      'Cooking basics',
      'Cleaning products',
    ],
  },
  { title: 'Internet & office', icon: 'wifi', items: ['Wi-Fi', 'Dedicated workspace'] },
  {
    title: 'Heating & cooling',
    icon: 'heat',
    items: ['Air conditioning', 'Ceiling fans', 'Central heat', 'Fireplace'],
  },
  {
    title: 'Bathroom & laundry',
    icon: 'bath',
    items: [
      'Shower',
      'Towels',
      'Hair dryer',
      'Shampoo',
      'Conditioner',
      'Body soap',
      'Linens',
      'Extra pillows',
      'Room-darkening shades',
      'Clothing storage',
      'Laundromat nearby',
      'Cleaning available during stay',
    ],
  },
  { title: 'Location', icon: 'mtn', items: ['Mountain', 'Rural', 'Private entrance'] },
  { title: 'Safety', icon: 'smoke', items: ['Smoke detector'] },
  {
    title: 'Policies',
    icon: 'doc',
    items: [
      'Children welcome',
      'Pets only after arrangement',
      'No smoking',
      'Long-term stays allowed',
      'Credit cards accepted',
      'Accessible 24/7',
    ],
  },
];

/** The ten amenities shown on the page before "Show all amenities". Every entry is an item in `AMENITY_GROUPS`. */
export const FEATURED_AMENITIES: readonly string[] = [
  'Wi-Fi',
  'Dedicated workspace',
  'Fireplace',
  'Air conditioning',
  'Central heat',
  'Kitchenette',
  'Coffee machine',
  'BBQ',
  'Parking',
  'Patio or balcony',
];

const AMENITY_ICONS: Record<string, RrIconName> = {
  'Wi-Fi': 'wifi',
  Wifi: 'wifi',
  Kitchen: 'kitchen',
  'Air conditioning': 'snow',
  'Free parking on premises': 'park',
  'Self check-in': 'lock',
  Keypad: 'lock',
  'Pool table': 'grid',
  'Board games': 'grid',
  'Indoor fireplace': 'fire',
  'Indoor fireplace: electric': 'fire',
  'Fire pit': 'bbq',
  'BBQ grill': 'bbq',
  'Dedicated workspace': 'desk',
  Fireplace: 'fire',
  'Central heat': 'heat',
  'Ceiling fans': 'fan',
  Kitchenette: 'kitchen',
  'Coffee machine': 'coffee',
  BBQ: 'bbq',
  Parking: 'park',
  'Patio or balcony': 'patio',
  'Private entrance': 'entry',
  'Smoke detector': 'smoke',
  Shower: 'bath',
};

/** Icon for an amenity item string from `AMENITY_GROUPS`; falls back to its group icon. */
export function amenityIcon(item: string): RrIconName {
  const direct = AMENITY_ICONS[item];
  if (direct) {
    return direct;
  }
  return AMENITY_GROUPS.find((group) => group.items.includes(item))?.icon ?? 'info';
}

export interface CabinHighlight {
  title: string;
  icon: RrIconName;
  /** PLACEHOLDER: highlight copy is still owed. `null` renders a "Highlight copy needed" box. */
  description: string | null;
}

/** Highlights strip. Titles come from the listing flags; descriptions are placeholders. */
export function cabinHighlights(cabin: CabinListing): CabinHighlight[] {
  const detail = cabinDetailBySlug(cabin.slug);
  if (!detail?.qualityBadge) {
    return [];
  }
  return [
    {
      title: detail.qualityBadge,
      icon: 'star',
      description: 'Highly ranked based on Airbnb ratings, reviews, and reliability.',
    },
  ];
}

export interface HouseRule {
  label: string;
  value: string;
  icon: RrIconName;
}

export interface PolicyCard {
  label: string;
  /** Big figure on the card, e.g. "50%". `{from}` is replaced with the cabin's from-price. */
  figure: string;
  figureNote?: string;
  text: string;
}

export interface CancellationTier {
  when: string;
  refund: string;
}

export interface CabinPolicies {
  checkInTime: { value: string; meridiem: string };
  checkOutTime: { value: string; meridiem: string };
  houseRules: HouseRule[];
  location: { summary: string; nearby: { label: string; icon: RrIconName }[] };
  rates: PolicyCard;
  payment: PolicyCard;
  deposit: PolicyCard;
  cancellation: {
    /** When true, shows a TBD tag and tiered `sourceCopy` mirror (legacy). When false, shows `summary` only. */
    placeholder: boolean;
    /** Guest-facing cancellation policy (same wording as custom checkout when finalized). */
    summary: string;
    tiers: CancellationTier[];
    /** Legacy Lodgify mirror; only shown when `placeholder` is true. */
    sourceCopy: string;
  };
  host: {
    name: string;
    firstName: string;
    initials: string;
    /** PLACEHOLDER: no host photo yet. `null` renders the "JW" monogram tile. */
    photoUrl: string | null;
  };
}

/** House rules, stay times, location and policy copy (previously hard-coded in cabin-detail.html). */
export const CABIN_POLICIES: CabinPolicies = {
  checkInTime: { value: '3:00', meridiem: 'PM' },
  checkOutTime: { value: '11:00', meridiem: 'AM' },
  houseRules: [
    { label: 'Quiet hours', value: '10:00 PM–8:00 AM', icon: 'moon' },
    { label: 'Pets', value: 'Pets only after arrangement', icon: 'paw' },
    { label: 'Smoking', value: 'No smoking', icon: 'nosmoke' },
    { label: 'Children', value: 'Children welcome', icon: 'child' },
  ],
  location: {
    summary: 'Rogers, Benton County, AR. 12.6 miles to the airport.',
    nearby: [
      { label: 'Beaver Lake', icon: 'lake' },
      { label: 'Crystal Bridges', icon: 'museum' },
      { label: 'Local MTB trails', icon: 'bike' },
    ],
  },
  rates: {
    label: 'Rates',
    figure: '{from}',
    figureNote: 'from / night',
    text: 'Prices vary by date. From {from} per night.',
  },
  payment: {
    label: 'Payment',
    figure: '50%',
    text: '50% is due at reservation. The remainder is due 7 days before arrival.',
  },
  deposit: {
    label: 'Security deposit',
    figure: '$250',
    text: '$250 pre-authorization, voided 2 days after departure.',
  },
  cancellation: {
    placeholder: false,
    summary: CHECKOUT_CANCELLATION_POLICY_PLACEHOLDER,
    tiers: [],
    sourceCopy: '',
  },
  host: { name: 'Jeff Wolfe', firstName: 'Jeff', initials: 'JW', photoUrl: null },
};

/** Fills `{from}` in policy copy with a whole-dollar price. */
export function fillFromPrice(text: string, nightlyFrom: number): string {
  return text.split('{from}').join(`$${Math.round(nightlyFrom)}`);
}
