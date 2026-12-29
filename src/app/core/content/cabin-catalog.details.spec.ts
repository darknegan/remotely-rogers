import { describe, expect, it } from 'vitest';

import {
  AMENITY_GROUPS,
  CABIN_DESCRIPTION,
  CABIN_LISTINGS,
  CABIN_POLICIES,
  FEATURED_AMENITIES,
  amenityIcon,
  cabinHighlights,
  fillFromPrice,
  neighbourCabins,
  padCabinNumber,
} from './cabin-catalog';

/** The single description string the cabin page used before the redesign. */
const OLD_DESCRIPTION =
  'Welcome to Remotely Rogers, a six-cabin modern A-frame retreat. Our central location in Rogers, AR invites guests to spend their days boating on Beaver Lake, wandering Crystal Bridges, or traversing the local MTB trails. Traveling with friends or extended family? Book multiple cabins to have separate spaces while enjoying time together. NOTE: 2 friendly free-range GSP dogs live on site.';

describe('Cabin catalog: cabin details data split', () => {
  it('splits the old description into lead, body and dogs note without losing copy', () => {
    const { lead, body, dogsNote } = CABIN_DESCRIPTION;
    expect(`${lead} ${body} NOTE: ${dogsNote}`).toBe(OLD_DESCRIPTION);
    expect(lead).toBe('Welcome to Remotely Rogers, a six-cabin modern A-frame retreat.');
    expect(dogsNote).toMatch(/GSP dogs live on site/);
    for (const cabin of CABIN_LISTINGS) {
      expect(cabin.description).toEqual(CABIN_DESCRIPTION);
    }
  });

  it('numbers the six cabins 01–06 and wraps the prev/next switcher', () => {
    expect(CABIN_LISTINGS.map((cabin) => padCabinNumber(cabin.number))).toEqual([
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
    ]);
    const first = CABIN_LISTINGS[0]!;
    const last = CABIN_LISTINGS[CABIN_LISTINGS.length - 1]!;
    expect(neighbourCabins(first.slug)).toEqual({ previous: last, next: CABIN_LISTINGS[1] });
    expect(neighbourCabins(last.slug)?.next).toBe(first);
    expect(neighbourCabins('no-such-cabin')).toBeNull();
  });

  it('uses Airbnb bed types and hero WebP galleries from cabin-detail-data', () => {
    const postOak = CABIN_LISTINGS.find((c) => c.slug.includes('post-oak'))!;
    expect(postOak.squareFeet).toBe(700);
    expect(postOak.beds).toBe(2);
    expect(postOak.rooms.every((room) => room.bedType)).toBe(true);
    expect(postOak.imageUrl).toMatch(/\/media\/cabins\/gallery\/.+\.webp$/);
    const whiteOak = CABIN_LISTINGS.find((c) => c.slug.includes('white-oak'))!;
    expect(whiteOak.privateEntrance).toBe(true);
    expect(whiteOak.beds).toBe(3);
    expect(cabinHighlights(postOak).length).toBeGreaterThan(0);
    expect(CABIN_POLICIES.host.photoUrl).toBeNull();
    expect(CABIN_POLICIES.host.initials).toBe('JW');
    expect(CABIN_POLICIES.cancellation.placeholder).toBe(false);
  });

  it('moves policies into data with checkout-aligned cancellation copy', () => {
    expect(CABIN_POLICIES.checkInTime).toEqual({ value: '3:00', meridiem: 'PM' });
    expect(CABIN_POLICIES.checkOutTime).toEqual({ value: '11:00', meridiem: 'AM' });
    expect(CABIN_POLICIES.cancellation.summary).toBe(
      'Cancellations at least 48 hours before check-in receive a full refund; cancellations within 48 hours of check-in are charged one night.',
    );
    expect(CABIN_POLICIES.cancellation.tiers).toEqual([]);
    expect(CABIN_POLICIES.deposit.figure).toBe('$250');
    expect(fillFromPrice(CABIN_POLICIES.rates.text, 131.6)).toBe(
      'Prices vary by date. From $132 per night.',
    );
  });

  it('features only amenities that exist in the full grouped list, each with an icon', () => {
    const all = new Set(AMENITY_GROUPS.flatMap((group) => group.items));
    expect(AMENITY_GROUPS).toHaveLength(8);
    expect(FEATURED_AMENITIES).toHaveLength(10);
    for (const item of FEATURED_AMENITIES) {
      expect(all.has(item)).toBe(true);
      expect(amenityIcon(item)).toBeTruthy();
    }
  });
});
