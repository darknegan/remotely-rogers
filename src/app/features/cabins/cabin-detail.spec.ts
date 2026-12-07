import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { SearchState } from '../../core/search/search-state.service';
import { CabinDetail } from './cabin-detail';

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
    expect(el.querySelector('.rr-cabin-copy')?.textContent).toMatch(/guests · \d+ bedrooms · \d+ beds · \d+ bathroom/);
  });
});
