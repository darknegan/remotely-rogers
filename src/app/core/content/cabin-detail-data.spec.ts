import { describe, expect, it } from 'vitest';

import { CABIN_LISTINGS } from './cabin-catalog';
import { CABIN_DETAIL_DEFAULTS } from './cabin-detail-defaults';
import { cabinDetailBySlug } from './cabin-detail-data';
import { CABIN_PHOTO_LAYOUT } from './cabin-gallery-layout';

describe('cabin-detail-data', () => {
  it('covers every catalog slug with five mosaic photos and a tour', () => {
    for (const cabin of CABIN_LISTINGS) {
      const detail = cabinDetailBySlug(cabin.slug);
      expect(detail, cabin.slug).toBeDefined();
      expect(detail!.mosaic).toHaveLength(5);
      expect(detail!.mobileCarousel.length).toBeGreaterThan(5);
      expect(Object.keys(detail!.tour).length).toBeGreaterThan(0);
      expect(detail!.heroPhoto.large).toMatch(/\.webp$/);
    }
    expect(Object.keys(CABIN_DETAIL_DEFAULTS)).toHaveLength(6);
  });

  it('matches amenity dialog count to the show-all control', () => {
    for (const cabin of CABIN_LISTINGS) {
      const detail = cabinDetailBySlug(cabin.slug)!;
      const listed = detail.amenityGroups.reduce((sum, group) => sum + group.items.length, 0);
      expect(detail.amenityCount).toBe(listed);
    }
  });

  it('keeps sleeping, mosaic, carousel and tour keys on each cabin photo set', () => {
    for (const cabin of CABIN_LISTINGS) {
      const layout = CABIN_PHOTO_LAYOUT[cabin.slug]!;
      const allowed = new Set(layout.allPhotoKeys);
      const def = CABIN_DETAIL_DEFAULTS[cabin.slug]!;
      const keys = [
        layout.heroKey,
        ...layout.mosaicKeys,
        ...layout.carouselKeys,
        ...Object.values(layout.tour).flat(),
        ...def.sleeping.map((s) => s.photoKey),
      ];
      for (const key of keys) {
        expect(allowed.has(key), `${cabin.slug}: ${key}`).toBe(true);
      }
      const detail = cabinDetailBySlug(cabin.slug)!;
      for (const space of detail.sleeping) {
        expect(space.photo.small, `${cabin.slug}: ${space.name}`).toMatch(/\.webp$/);
      }
    }
  });

  it('labels pool table and board games as shared game room in dialogs', () => {
    for (const cabin of CABIN_LISTINGS) {
      const detail = cabinDetailBySlug(cabin.slug)!;
      const flat = detail.amenityGroups.flatMap((group) => group.items);
      for (const label of flat) {
        if (label.startsWith('Pool table') || label.startsWith('Board games')) {
          expect(label).toContain('shared game room in the main house');
        }
      }
    }
  });
});

const EXPECTED_STANDOUTS: Record<string, readonly string[]> = {
  'black-gum-getaway-cozy-forest-a-frame-near-bentonville': [
    'Pool table',
    'Indoor fireplace',
    'Fire pit',
  ],
  'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville': [
    'Pool table',
    'Dedicated workspace',
  ],
  'dogwood-den--cozy-forest-a-frame-near-bentonville': ['Indoor fireplace', 'Dedicated workspace'],
  'post-oak-perch-cozy-forest-a-frame-near-bentonville': ['Indoor fireplace', 'Patio or balcony'],
  'running-spring-retreat-cozy-forest-a-frame-near-bentonville': [
    'Indoor fireplace',
    'Dedicated workspace',
  ],
  'white-oak-haven-cozy-forest-a-frame-near-bentonville': [
    'Lake access',
    'Private entrance',
    'Indoor fireplace',
  ],
};

describe('cabin standout amenities (production)', () => {
  for (const [slug, expected] of Object.entries(EXPECTED_STANDOUTS)) {
    it(`standouts for ${slug.split('-')[0]}`, () => {
      const detail = cabinDetailBySlug(slug)!;
      const labels = detail.featuredAmenities
        .filter((row) => row.standout)
        .map((row) => row.label);
      expect(labels).toEqual([...expected]);
    });
  }
});