import { describe, expect, it } from 'vitest';

import { CABIN_LISTINGS } from '../content/cabin-catalog';
import { vacationRentalJsonLd } from './json-ld';

describe('json-ld', () => {
  it('builds VacationRental for a catalog cabin', () => {
    const cabin = CABIN_LISTINGS[0]!;
    const rental = vacationRentalJsonLd(cabin);

    expect(rental['@type']).toBe('VacationRental');
    expect(rental['checkinTime']).toBe('15:00');
    expect(rental['containsPlace']).toMatchObject({
      numberOfBedrooms: cabin.bedrooms,
    });
  });
});