import { describe, expect, it } from 'vitest';

import { CABIN_PAGE_SEO, canonicalUrlForPath, pathFromRouterUrl } from './seo-config';

describe('seo-config', () => {
  it('canonicalizes paths on the production apex without www or trailing slash', () => {
    expect(canonicalUrlForPath('/')).toBe('https://remotelyrogers.com/');
    expect(canonicalUrlForPath('/cabins')).toBe('https://remotelyrogers.com/cabins');
    expect(canonicalUrlForPath('/group-booking')).toBe('https://remotelyrogers.com/group-booking');
  });

  it('strips query strings when deriving router paths', () => {
    expect(pathFromRouterUrl('/group-booking?embed=1')).toBe('/group-booking');
    expect(pathFromRouterUrl('/cabins?cabin=black-gum#overview')).toBe('/cabins');
  });

  it('lists all six cabin slugs from the Phase 3 metadata table', () => {
    expect(Object.keys(CABIN_PAGE_SEO)).toHaveLength(6);
    expect(CABIN_PAGE_SEO['dogwood-den--cozy-forest-a-frame-near-bentonville']?.title).toContain(
      'Dogwood Den',
    );
  });
});