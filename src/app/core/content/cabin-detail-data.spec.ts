import { describe, expect, it } from 'vitest';

import { CABIN_LISTINGS } from './cabin-catalog';
import { CABIN_DETAIL_BY_SLUG, cabinDetailBySlug } from './cabin-detail-data';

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
    expect(Object.keys(CABIN_DETAIL_BY_SLUG)).toHaveLength(6);
  });
});