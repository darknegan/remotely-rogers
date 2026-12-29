import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { SearchState } from '../../core/search/search-state.service';
import { CABIN_DESCRIPTION, CABIN_LISTINGS } from '../../core/content/cabin-catalog';
import { cabinDetailBySlug } from '../../core/content/cabin-detail-data';
import { reviewsForCabin } from '../content/reviews/reviews.data';
import { CABIN_SECTIONS, CabinDetail, compactRange } from './cabin-detail';

describe('CabinDetail single-cabin booking entry', () => {
  beforeEach(async () => {
    const slug = CABIN_CONFIG.cabins[0]?.slug ?? 'black-gum-getaway';

    await TestBed.configureTestingModule({
      imports: [CabinDetail],
      providers: [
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
  });

  it('Book now opens checkout with this cabin preselected', () => {
    const fixture = TestBed.createComponent(CabinDetail);
    fixture.detectChanges();

    const href = fixture.componentInstance.bookHref();

    expect(href.startsWith('/group-booking/checkout')).toBe(true);
    expect(href).toContain('cabin=');
    expect(href).toContain('product_id=936c1ff7-2900-410b-9ced-cc2cf6ec3b65');
    expect(href).not.toMatch(/lodgify|stripe|bookingmood\.com\/pay/i);
  });
});

describe('Cabin catalog bookUrl policy', () => {
  it('maps every cabin bookUrl to group-booking with cabin slug', async () => {
    const { CABIN_LISTINGS } = await import('../../core/content/cabin-catalog');

    for (const cabin of CABIN_LISTINGS) {
      expect(cabin.bookUrl).toMatch(/\/group-booking\?cabin=/);
      expect(cabin.bookUrl).not.toMatch(/lodgify|stripe/i);
    }
  });
});

describe('CabinDetail photo header', () => {
  let fixture: ComponentFixture<CabinDetail>;
  let el: HTMLElement;

  beforeEach(async () => {
    const slug = CABIN_CONFIG.cabins[0]?.slug ?? 'black-gum-getaway';
    await TestBed.configureTestingModule({
      imports: [CabinDetail],
      providers: [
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
    fixture = TestBed.createComponent(CabinDetail);
    document.body.appendChild(fixture.nativeElement);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('shows five curated WebP photos in the desktop mosaic', () => {
    const imgs = Array.from(el.querySelectorAll<HTMLImageElement>('.rr-gallery--mosaic .rr-gallery__tile img'));
    expect(imgs.length).toBe(5);
    imgs.forEach((img) => expect(img.getAttribute('src')).toMatch(/\/media\/cabins\/gallery\/.+\.webp$/));
    const mosaic = fixture.componentInstance.mosaic();
    expect(imgs[0].getAttribute('src')).toBe(mosaic[0]?.large);
  });

  it('eager-loads only the lead photo (high priority) and lazy-loads the rest', () => {
    const imgs = Array.from(el.querySelectorAll<HTMLImageElement>('.rr-gallery--mosaic .rr-gallery__tile img'));
    expect(imgs[0].getAttribute('loading')).toBe('eager');
    expect(imgs[0].getAttribute('fetchpriority')).toBe('high');
    imgs.slice(1).forEach((img) => {
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.hasAttribute('fetchpriority')).toBe(false);
    });
  });

  it('labels the mosaic button with the full photo count', () => {
    const detail = cabinDetailBySlug(fixture.componentInstance.cabin()!.slug)!;
    const button = el.querySelector<HTMLButtonElement>('.rr-gallery .rr-gallery__all');
    expect(button?.textContent).toContain(`Show all ${detail.allPhotos.length} photos`);
  });

  it('marks mosaic tiles and show-all control as dialog popups', () => {
    const tiles = el.querySelectorAll<HTMLButtonElement>('.rr-gallery__tile');
    expect(tiles.length).toBe(5);
    tiles.forEach((tile) => expect(tile.getAttribute('aria-haspopup')).toBe('dialog'));
    expect(el.querySelector('.rr-gallery__all')?.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('removes lightbox opener capture listeners when the cabin page is destroyed', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    fixture.destroy();
    const handler = remove.mock.calls.find((call) => call[0] === 'click' && call[2] === true)?.[1];
    expect(handler).toEqual(expect.any(Function));
    remove.mockRestore();
  });

  it('opens the room photo tour from show all, closes on Escape and restores focus', () => {
    expect(el.querySelector('app-cabin-photo-tour')).toBeNull();
    const all = el.querySelector<HTMLButtonElement>('.rr-gallery__all')!;
    all.focus();
    all.click();
    fixture.detectChanges();
    expect(el.querySelector('app-cabin-photo-tour app-modal-dialog')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('app-cabin-photo-tour')).toBeNull();
    expect(document.activeElement).toBe(all);
  });

  it('puts breadcrumbs above the mosaic and the desktop title after the gallery', () => {
    const crumbs = el.querySelector('.rr-cd-crumbs')!;
    const gallery = el.querySelector('.rr-gallery')!;
    const h1 = el.querySelector('.rr-cd-tb__h1')!;
    expect(crumbs.compareDocumentPosition(gallery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(gallery.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('CabinDetail redesign', () => {
  let fixture: ComponentFixture<CabinDetail>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CabinDetail],
      providers: [
        SearchState,
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ slug: CABIN_LISTINGS[0]!.slug })),
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CabinDetail);
    el = fixture.nativeElement;
    document.body.appendChild(el);
    fixture.detectChanges();
  });

  afterEach(() => {
    el.remove();
    document.body.style.cssText = '';
  });

  it('breadcrumb switcher links to the previous and next cabin, wrapping around', () => {
    const first = CABIN_LISTINGS[0]!;
    const last = CABIN_LISTINGS[CABIN_LISTINGS.length - 1]!;
    expect(el.querySelector('.rr-cd-crumbs li[aria-current="page"]')?.textContent).toContain(
      first.name,
    );
    const prev = el.querySelector<HTMLAnchorElement>('.rr-cd-switch a[data-dir="prev"]')!;
    const next = el.querySelector<HTMLAnchorElement>('.rr-cd-switch a[data-dir="next"]')!;
    expect(prev.getAttribute('href')).toBe(`/cabins/${last.slug}`);
    expect(next.getAttribute('href')).toBe(`/cabins/${CABIN_LISTINGS[1]!.slug}`);
  });

  it('renders overview, section nav targets, sleep cards and other cabins strip', () => {
    const overview = el.querySelector('#overview')!;
    expect(overview.textContent).toContain(CABIN_DESCRIPTION.lead);
    for (const section of CABIN_SECTIONS) {
      expect(el.querySelector(`#${section.id}`), section.id).not.toBeNull();
    }
    expect(el.querySelector('#sleep .rr-cd-sleep__card')).not.toBeNull();
    expect(el.querySelectorAll('.rr-cd-others__card').length).toBe(5);
  });

  it('does not show per-night prices in the hero or booking rail', () => {
    expect(el.querySelector('.rr-cd-mprice')).toBeNull();
    expect(el.querySelector('.rr-cd-aside .rr-cd-book__price')).toBeNull();
  });

  it('Show all amenities opens a modal with offered groups for this cabin', () => {
    const opener = el.querySelector<HTMLButtonElement>('button[data-open="amenities"]')!;
    const groupCount = cabinDetailBySlug(CABIN_LISTINGS[0]!.slug)!.amenityGroups.length;
    opener.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.rr-cd-ag').length).toBe(groupCount);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
  });

  it('booking card on the default site: Continue stays disabled until dates are set', () => {
    const cta = el.querySelector<HTMLButtonElement>('.rr-cd-aside .rr-cd-book__cta')!;
    expect(cta.disabled).toBe(true);
    expect(el.querySelector('.rr-cd-mbar button[data-act="mobile-book"]')?.textContent).toContain(
      'Check availability',
    );
  });

  it('offers the no-dates booking shortcut in the booking card until dates are set', () => {
    const href = el
      .querySelector<HTMLAnchorElement>('.rr-cd-aside [data-act="book-without-dates"]')
      ?.getAttribute('href');
    expect(href).toMatch(/^\/group-booking\/checkout\?/);
  });

  it('reviews links use the page path and scroll in place', () => {
    const slug = CABIN_LISTINGS[0]!.slug;
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a[href$="#reviews"]')];
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(`/cabins/${slug}#reviews`);
    }
  });

  it('mobile bar with dates shows compact stay on line 1', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 10) });
    const search = TestBed.inject(SearchState);
    search.setCheckIn(new Date(2026, 11, 14));
    search.setCheckOut(new Date(2026, 11, 17));
    fixture.detectChanges();
    const bar = el.querySelector('.rr-cd-mbar')!;
    expect(bar.querySelector('[data-mbar="stay"]')?.textContent?.trim()).toBe('3 nights · Dec 14–17');
    expect(bar.querySelector('button[data-act="mobile-book"]')?.textContent).toContain('Continue');
    vi.useRealTimers();
  });

  it('lists Children welcome in house rules from data', () => {
    expect(fixture.componentInstance.houseRules.join(' ')).toContain('Children welcome');
  });

  it('promises only on-site review count in show-all control', () => {
    const slug = CABIN_LISTINGS[0]!.slug;
    const stored = reviewsForCabin(slug).length;
    const button = el.querySelector<HTMLButtonElement>('button[data-open="reviews"]');
    if (stored > 4) {
      expect(button?.textContent).toContain(`Show all ${stored} reviews`);
    }
  });
});

const PROTOTYPE_PHRASES = [
  'confirm with Hong',
  'Review note',
  'Grouped for the site',
  'stored reviews',
  'Reviews on file',
];

describe('CabinDetail all six slugs', () => {
  for (const cabin of CABIN_LISTINGS) {
    it(`omits prototype scaffolding on ${cabin.name}`, async () => {
      await TestBed.configureTestingModule({
        imports: [CabinDetail],
        providers: [
          SearchState,
          provideRouter([]),
          provideHttpClient(),
          provideHttpClientTesting(),
          {
            provide: ActivatedRoute,
            useValue: {
              paramMap: of(convertToParamMap({ slug: cabin.slug })),
              snapshot: { queryParamMap: convertToParamMap({}) },
            },
          },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(CabinDetail);
      const el = fixture.nativeElement;
      document.body.appendChild(el);
      fixture.detectChanges();
      const text = (el.textContent ?? '').toLowerCase();
      for (const phrase of PROTOTYPE_PHRASES) {
        expect(text).not.toContain(phrase.toLowerCase());
      }
      expect(el.querySelector('.rr-cd-aside .rr-cd-book__price')).toBeNull();
      el.remove();
    });
  }
});

describe('compactRange', () => {
  it('collapses a same-month stay', () => {
    expect(compactRange(new Date(2026, 11, 14), new Date(2026, 11, 17))).toBe('Dec 14–17');
  });

  it('spells out both months across a month or year boundary', () => {
    expect(compactRange(new Date(2026, 11, 30), new Date(2027, 0, 2))).toBe('Dec 30 – Jan 2');
  });
});