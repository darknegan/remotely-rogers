import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { CABIN_LISTINGS, CABIN_POLICIES } from '../../core/content/cabin-catalog';
import { SearchState } from '../../core/search/search-state.service';
import { reviewsForCabin } from '../content/reviews/reviews.data';
import { CabinDetail } from './cabin-detail';

/**
 * Server-platform render of the page with the default (prod) flags: the same code path SSR takes
 * (`PLATFORM_ID` 'server', so no browser-only booking connect). A full `renderApplication` run
 * flips process-wide state (ngServerMode, DOM adapter) that leaks into other specs, so the real
 * SSR server output is checked separately against the built server.
 */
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
  it('contains no placeholder values for any cabin', async () => {
    for (const cabin of CABIN_LISTINGS) {
      const html = await renderOnServerPlatform(cabin.slug);
      expect(html).toContain(cabin.name);
      expect(html).not.toMatch(/placeholder|data needed|needs copy|needs data|wording pending/i);
      expect(html).not.toContain('data-placeholder');
      expect(html).not.toContain('rr-cd-tbd');
      expect(html).not.toContain('rr-cd-mono');
      // Cancellation timeline stays hidden until the owner confirms the wording.
      expect(CABIN_POLICIES.cancellation.placeholder).toBe(true);
      expect(html).not.toContain('rr-cd-tl');
      expect(html).toContain(CABIN_POLICIES.cancellation.sourceCopy);
      // Host: name, no stand-in photo.
      expect(html).toContain(CABIN_POLICIES.host.name);
      expect(html).not.toContain('rr-cd-host__photo');
      // Reviews links resolve to this page, not `/#reviews` under `<base href>`.
      expect(html).not.toMatch(/href="#reviews"/);
      if (reviewsForCabin(cabin.slug).length > 0) {
        expect(html).toContain(`href="/cabins/${cabin.slug}#reviews"`);
      }
    }
  }, 20_000);
});
