import type { CabinListing } from '../content/cabin-catalog';
import { CABIN_POLICIES } from '../content/cabin-catalog';
import { SEO_SITE_ORIGIN } from './seo-config';

export const LODGING_BUSINESS_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'LodgingBusiness',
  '@id': `${SEO_SITE_ORIGIN}/#lodging`,
  name: 'Remotely Rogers',
  url: `${SEO_SITE_ORIGIN}/`,
  description: 'Six private A-frame cabins on 70 wooded acres in Rogers, Arkansas.',
  telephone: '+1-479-440-5011',
  email: 'Jeff@remotelyrogers.com',
  image: `${SEO_SITE_ORIGIN}/media/cabins/hero.jpg`,
  address: {
    '@type': 'PostalAddress',
    streetAddress: '11611-11601 Lindy Lane',
    addressLocality: 'Rogers',
    addressRegion: 'AR',
    postalCode: '72756',
    addressCountry: 'US',
  },
  petsAllowed: true,
  sameAs: ['https://www.instagram.com/remotely.rogers/'],
} as const;

function absoluteImageUrl(src: string): string {
  if (src.startsWith('http://') || src.startsWith('https://')) {
    return src;
  }
  return `${SEO_SITE_ORIGIN}${src.startsWith('/') ? src : `/${src}`}`;
}

export function vacationRentalJsonLd(cabin: CabinListing): Record<string, unknown> {
  const url = `${SEO_SITE_ORIGIN}/cabins/${cabin.slug}`;
  const description = [cabin.description.lead, cabin.description.body].filter(Boolean).join(' ');
  const images = [...new Set([cabin.imageUrl, ...cabin.gallery])].map(absoluteImageUrl);

  return {
    '@context': 'https://schema.org',
    '@type': 'VacationRental',
    name: cabin.name,
    url,
    description,
    image: images,
    telephone: '+1-479-440-5011',
    checkinTime: '15:00',
    checkoutTime: '11:00',
    petsAllowed: true,
    containedInPlace: { '@id': `${SEO_SITE_ORIGIN}/#lodging` },
    containsPlace: {
      '@type': 'Accommodation',
      occupancy: { '@type': 'QuantitativeValue', value: cabin.guests, maxValue: cabin.guests },
      numberOfBedrooms: cabin.bedrooms,
      numberOfBathroomsTotal: cabin.baths,
    },
  };
}

/** FAQ content mirrored from visible cabin page copy (rules, occupancy, pets). */
export function cabinFaqPageJsonLd(cabin: CabinListing): Record<string, unknown> {
  const url = `${SEO_SITE_ORIGIN}/cabins/${cabin.slug}`;
  const checkIn = `${CABIN_POLICIES.checkInTime.value} ${CABIN_POLICIES.checkInTime.meridiem}`;
  const checkOut = `${CABIN_POLICIES.checkOutTime.value} ${CABIN_POLICIES.checkOutTime.meridiem}`;
  const petsRule =
    CABIN_POLICIES.houseRules.find((rule) => rule.label === 'Pets')?.value ??
    'Pets only after arrangement';

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'What are the check-in and check-out times?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: `Check-in is after ${checkIn}. Check-out is by ${checkOut}.`,
        },
      },
      {
        '@type': 'Question',
        name: 'How many guests can stay in the cabin?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: `${cabin.name} sleeps up to ${cabin.guests} guests.`,
        },
      },
      {
        '@type': 'Question',
        name: 'Are pets allowed?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: petsRule,
        },
      },
    ],
    url,
  };
}

export function jsonLdScriptPayload(blocks: readonly Record<string, unknown>[]): string {
  return JSON.stringify(blocks.length === 1 ? blocks[0] : blocks);
}