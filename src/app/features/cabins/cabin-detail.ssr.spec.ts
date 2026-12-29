import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { CABIN_LISTINGS, CABIN_POLICIES } from '../../core/content/cabin-catalog';
import { cabinDetailBySlug } from '../../core/content/cabin-detail-data';
import { SearchState } from '../../core/search/search-state.service';
import { reviewsForCabin } from '../content/reviews/reviews.data';
import { CabinDetail } from './cabin-detail';

async function renderOnServerPlatform(slug: string): Promise<string> {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [CabinDetail],
    providers: [
      { provide: PLATFORM_ID, useValue: 'server' },
      SearchState,
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: of(convertToParamMap({ slug })),
          snapshot: { queryParamMap: convertToParamMap({}) },
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(CabinDetail);
  fixture.detectChanges();
  await fixture.whenStable();
  const html = (fixture.nativeElement as HTMLElement).outerHTML;
  fixture.destroy();
  return html;
}

describe('CabinDetail server render (prod flags off)', () => {
  it('renders cabin detail content for every cabin slug', async () => {
    for (const cabin of CABIN_LISTINGS) {
      const detail = cabinDetailBySlug(cabin.slug)!;
      const html = await renderOnServerPlatform(cabin.slug);
      expect(html).toContain(cabin.name);
      expect(html).toContain('id="sleep"');
      expect(html).toContain('Pets &amp; house rules');
      expect(html).toContain(detail.airbnbRatingLabel);
      expect(html).toContain('rr-gallery--mosaic');
      expect(html).toContain(CABIN_POLICIES.cancellation.summary);
      expect(html).toContain(CABIN_POLICIES.host.name);
      expect(html).not.toMatch(/href="#reviews"/);
      if (reviewsForCabin(cabin.slug).length > 0) {
        expect(html).toContain(`href="/cabins/${cabin.slug}#reviews"`);
      }
    }
  }, 20_000);
});