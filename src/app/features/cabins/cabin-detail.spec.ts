import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { SearchState } from '../../core/search/search-state.service';
import {
  AMENITY_GROUPS,
  CABIN_DESCRIPTION,
  CABIN_LISTINGS,
} from '../../core/content/cabin-catalog';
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

  it('shows four distinct real catalog photos in the mosaic', () => {
    const imgs = Array.from(el.querySelectorAll<HTMLImageElement>('.rr-gallery__tile img'));
    const srcs = imgs.map((img) => img.getAttribute('src'));
    expect(srcs.length).toBe(4);
    expect(new Set(srcs).size).toBe(4);
    srcs.forEach((src) => expect(src).toMatch(/^\/media\/cabins\/[\w-]+\.jpg$/));
    expect(srcs).toEqual(fixture.componentInstance.cabin()!.gallery.slice(0, 4));
  });

  it('eager-loads only the lead photo (high priority) and lazy-loads the rest', () => {
    const imgs = Array.from(el.querySelectorAll<HTMLImageElement>('.rr-gallery__tile img'));
    expect(imgs[0].getAttribute('loading')).toBe('eager');
    expect(imgs[0].getAttribute('fetchpriority')).toBe('high');
    imgs.slice(1).forEach((img) => {
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.hasAttribute('fetchpriority')).toBe(false);
    });
  });

  it('replaces the old "View more pictures" row with a "View all photos" button on the mosaic', () => {
    expect(el.textContent).not.toMatch(/View more pictures/i);
    const button = el.querySelector<HTMLButtonElement>('.rr-gallery .rr-gallery__all');
    expect(button?.textContent?.trim()).toBe('View all photos');
  });

  it('marks mosaic tiles and "View all photos" as dialog popups', () => {
    const tiles = el.querySelectorAll<HTMLButtonElement>('.rr-gallery__tile');
    expect(tiles.length).toBe(4);
    tiles.forEach((tile) => expect(tile.getAttribute('aria-haspopup')).toBe('dialog'));
    expect(el.querySelector('.rr-gallery__all')?.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('removes lightbox opener capture listeners when the cabin page is destroyed', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    fixture.destroy();
    const handler = remove.mock.calls.find((call) => call[0] === 'click' && call[2] === true)?.[1];
    expect(handler).toEqual(expect.any(Function));
    expect(remove).toHaveBeenCalledWith('pointerdown', handler, true);
    expect(remove).toHaveBeenCalledWith('mousedown', handler, true);
    expect(remove).toHaveBeenCalledWith('click', handler, true);
    remove.mockRestore();
  });

  it('opens the lightbox from "View all photos" and from a tile, then closes with Escape and restores focus', () => {
    expect(el.querySelector('app-photo-lightbox')).toBeNull();
    const all = el.querySelector<HTMLButtonElement>('.rr-gallery__all')!;
    all.focus();
    all.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(all);

    const thirdTile = el.querySelectorAll<HTMLButtonElement>('.rr-gallery__tile')[2];
    thirdTile.click();
    fixture.detectChanges();
    const main = el.querySelector<HTMLImageElement>('.rr-lightbox__image')!;
    expect(main.getAttribute('src')).toBe(fixture.componentInstance.cabin()!.gallery[2]);
  });

  it('puts the cabin name and facts after the photo header in the document', () => {
    const gallery = el.querySelector('.rr-gallery')!;
    const h1 = el.querySelector('h1')!;
    expect(gallery.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const facts = [...el.querySelectorAll('.rr-cd-facts li')].map((li) =>
      li.textContent?.replace(/\s+/g, ''),
    );
    expect(facts).toEqual([
      expect.stringMatching(/^\d+guests$/),
      expect.stringMatching(/^\d+bedrooms$/),
      expect.stringMatching(/^\d+beds$/),
      expect.stringMatching(/^\d+bathrooms?$/),
    ]);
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
        // The page asks the Worker for availability; the testing backend keeps it off the network.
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
    expect(el.querySelector('.rr-cd-switch__l')?.textContent).toContain('Cabin 01 of 06');
    const prev = el.querySelector<HTMLAnchorElement>('.rr-cd-switch a[data-dir="prev"]')!;
    const next = el.querySelector<HTMLAnchorElement>('.rr-cd-switch a[data-dir="next"]')!;
    expect(prev.getAttribute('href')).toBe(`/cabins/${last.slug}`);
    expect(prev.getAttribute('aria-label')).toBe(`Previous cabin: ${last.name}`);
    expect(prev.getAttribute('rel')).toBe('prev');
    expect(next.getAttribute('href')).toBe(`/cabins/${CABIN_LISTINGS[1]!.slug}`);
    expect(next.getAttribute('aria-label')).toBe(`Next cabin: ${CABIN_LISTINGS[1]!.name}`);
  });

  it('renders the overview split, section nav targets and the five other cabins', () => {
    const overview = el.querySelector('#overview')!;
    expect(overview.textContent).toContain(CABIN_DESCRIPTION.lead);
    expect(overview.textContent).toContain(CABIN_DESCRIPTION.dogsNote);
    expect(overview.textContent).toContain('Good to know');
    for (const section of CABIN_SECTIONS) {
      expect(el.querySelector(`#${section.id}`), section.id).not.toBeNull();
      expect(el.querySelector(`.rr-cd-snav a[data-section="${section.id}"]`)).not.toBeNull();
    }
    expect(el.querySelectorAll('.rr-cd-mc a[href^="/cabins/"]').length).toBeGreaterThanOrEqual(5);
  });

  it('Show all amenities opens a modal dialog that traps focus, closes on Escape and restores focus', () => {
    const opener = el.querySelector<HTMLButtonElement>('button[data-open="amenities"]')!;
    opener.focus();
    opener.click();
    fixture.detectChanges();

    const dialog = el.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')!;
    expect(dialog).not.toBeNull();
    const titleId = dialog.getAttribute('aria-labelledby')!;
    expect(document.getElementById(titleId)?.textContent).toContain('All amenities');
    expect(dialog.querySelectorAll('.rr-cd-ag')).toHaveLength(AMENITY_GROUPS.length);
    const close = dialog.querySelector<HTMLButtonElement>('button[aria-label="Close amenities"]')!;
    expect(document.activeElement).toBe(close);
    // Background is inert while the dialog is up.
    expect(el.querySelector('.rr-cd-wrap')?.closest('[inert]')).not.toBeNull();

    // Shift+Tab from the first control wraps inside the dialog.
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(dialog.contains(document.activeElement)).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(el.querySelector('[inert]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('returns focus to the pressed control even when the browser never focused it (iOS)', () => {
    const opener = el.querySelector<HTMLButtonElement>('button[data-open="amenities"]')!;
    // iOS Safari: a tapped button is pressed but not focused, so activeElement is <body>.
    (document.activeElement as HTMLElement | null)?.blur?.();
    opener.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    opener.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    opener.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('dialog and date sheet can overlap: the page unlocks only after the last one closes', () => {
    el.querySelector<HTMLButtonElement>('button[data-open="amenities"]')!.click();
    fixture.detectChanges();
    expect(document.body.style.position).toBe('fixed');
    el.querySelector<HTMLButtonElement>('.rr-cd-mbar button[data-act="mobile-book"]')!.click();
    fixture.detectChanges();
    fixture.componentInstance.sheetOpen.set(false);
    fixture.detectChanges();
    // The dialog is still open, so the page stays locked and inert.
    expect(document.body.style.position).toBe('fixed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(document.body.style.position).toBe('');
    expect(el.querySelector('[inert]')).toBeNull();
  });

  it('booking card on the default site: Continue stays disabled until dates are set', () => {
    const cta = el.querySelector<HTMLButtonElement>('.rr-cd-aside .rr-cd-book__cta')!;
    expect(cta.tagName).toBe('BUTTON');
    expect(cta.disabled).toBe(true);
    expect(el.querySelector('.rr-cd-aside')?.textContent).toContain('Select check-in');
    expect(el.querySelector('.rr-cd-mbar button[data-act="mobile-book"]')?.textContent).toContain(
      'Check availability',
    );
  });

  it('offers the no-dates booking shortcut on the mobile bar until dates are set', () => {
    const bar = el.querySelector('.rr-cd-mbar')!;
    const href = bar
      .querySelector<HTMLAnchorElement>('[data-act="book-without-dates"]')
      ?.getAttribute('href');
    expect(href).toMatch(/^\/group-booking\/checkout\?/);
    expect(href).toContain(`cabin=${CABIN_LISTINGS[0]!.slug}`);
    expect(href).not.toContain('start=');

    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 10) });
    const search = TestBed.inject(SearchState);
    search.setCheckIn(new Date(2026, 11, 14));
    search.setCheckOut(new Date(2026, 11, 17));
    fixture.detectChanges();
    expect(bar.querySelector('[data-act="book-without-dates"]')).toBeNull();
    vi.useRealTimers();
  });

  it('shows placeholder details to guests (Drake approved, 2026-12-07 DM)', () => {
    expect(el.querySelectorAll('[data-placeholder="highlight"]').length).toBeGreaterThan(0);
    expect(el.querySelector('[data-placeholder="highlight"]')?.textContent).toContain(
      'Placeholder — needs copy',
    );
    expect(el.querySelector('[data-placeholder="square-feet"]')?.textContent).toContain(
      'Square footage — data needed',
    );
    expect(el.querySelectorAll('[data-placeholder="bed-type"]').length).toBeGreaterThan(0);
    expect(el.querySelector('[data-placeholder="bed-type"]')?.textContent).toContain(
      'Bed type — data needed',
    );
    const cancellation = el.querySelector('[data-placeholder="cancellation"]');
    expect(cancellation?.textContent).toContain('wording pending from owner');
    expect(el.querySelectorAll('.rr-cd-tl li').length).toBe(3);
    expect(el.querySelector('.rr-cd-cx__src')?.textContent).toContain('100% refund');
    const host = el.querySelector('#host')!;
    expect(host.querySelector('[data-placeholder="host-photo"]')?.textContent).toContain(
      'Placeholder — host photo',
    );
    expect(host.querySelector('.rr-cd-mono__t')?.textContent?.trim()).toBe('JW');
    expect(host.querySelector('h3')?.textContent).toBeTruthy();
  });

  it('reviews links use the page path (not /#reviews under <base href>) and scroll in place', () => {
    const slug = CABIN_LISTINGS[0]!.slug;
    expect(reviewsForCabin(slug).length).toBeGreaterThan(0);
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a[href$="#reviews"]')];
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(`/cabins/${slug}#reviews`);
    }
    const target = el.querySelector<HTMLElement>('#reviews')!;
    target.scrollIntoView = vi.fn();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.querySelector<HTMLAnchorElement>('.rr-cd-chip[href$="#reviews"]')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).toHaveBeenCalled();
  });

  it('mobile bar with dates: price on line 1, compact "3 nights · Dec 14–17" on line 2', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 10) });
    const search = TestBed.inject(SearchState);
    search.setCheckIn(new Date(2026, 11, 14));
    search.setCheckOut(new Date(2026, 11, 17));
    fixture.detectChanges();
    const bar = el.querySelector('.rr-cd-mbar')!;
    expect(bar.querySelector('[data-mbar="stay"]')?.textContent?.trim()).toBe(
      '3 nights · Dec 14–17',
    );
    expect(bar.querySelector('a[href$="#reviews"]')).toBeNull();
    expect(bar.querySelector('button[data-act="mobile-book"]')?.textContent).toContain('Continue');
    vi.useRealTimers();
  });
});

describe('compactRange', () => {
  it('collapses a same-month stay', () => {
    expect(compactRange(new Date(2026, 11, 14), new Date(2026, 11, 17))).toBe('Dec 14–17');
  });

  it('spells out both months across a month or year boundary', () => {
    expect(compactRange(new Date(2026, 11, 30), new Date(2027, 0, 2))).toBe('Dec 30 – Jan 2');
    expect(compactRange(new Date(2026, 10, 29), new Date(2026, 11, 2))).toBe('Nov 29 – Dec 2');
  });
});
