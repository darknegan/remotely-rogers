import { describe, expect, it } from 'vitest';

import { CABIN_LISTINGS } from '../content/cabin-catalog';
import { cabinFaqPageJsonLd, vacationRentalJsonLd } from './json-ld';

describe('json-ld', () => {
  it('builds VacationRental and FAQPage blocks for a catalog cabin', () => {
    const cabin = CABIN_LISTINGS[0]!;
    const rental = vacationRentalJsonLd(cabin);
    const faq = cabinFaqPageJsonLd(cabin);

    expect(rental['@type']).toBe('VacationRental');
    expect(rental['checkinTime']).toBe('15:00');
    expect(rental['containsPlace']).toMatchObject({
      numberOfBedrooms: cabin.bedrooms,
    });

    expect(faq['@type']).toBe('FAQPage');
    expect(JSON.stringify(faq)).toContain('check-in');
    expect(JSON.stringify(faq)).toContain(String(cabin.guests));
  });
});