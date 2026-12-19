import { DOCUMENT } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, beforeEach } from 'vitest';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { NOT_FOUND_SEO, STATIC_PAGE_SEO } from './seo-config';
import { SeoService } from './seo.service';

@Component({ template: '' })
class Dummy {}

describe('SeoService', () => {
  let seo: SeoService;
  let doc: Document;
  let router: Router;

  beforeEach(async () => {
    const slug = CABIN_CONFIG.cabins[0]?.slug ?? 'black-gum-getaway-cozy-forest-a-frame-near-bentonville';

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Dummy },
          { path: 'cabins/:slug', component: Dummy },
          { path: 'group-booking/checkout', component: Dummy },
        ]),
      ],
    }).compileComponents();

    seo = TestBed.inject(SeoService);
    doc = TestBed.inject(DOCUMENT);
    router = TestBed.inject(Router);
    await router.navigateByUrl('/');
  });

  it('applies homepage metadata without duplicate canonical or JSON-LD scripts', () => {
    seo.applyPageSeo(STATIC_PAGE_SEO['/']);
    seo.applyPageSeo(STATIC_PAGE_SEO['/']);

    expect(TestBed.inject(Title).getTitle()).toContain('Remotely Rogers');
    expect(doc.querySelectorAll('link#rr-canonical')).toHaveLength(1);
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    seo.applyForUrl('/');
    expect(doc.querySelectorAll('script#rr-json-ld')).toHaveLength(1);
  });

  it('canonicalizes embed query variants via applyForUrl', () => {
    seo.applyForUrl('/group-booking?embed=1');
    expect(doc.querySelector('link#rr-canonical')?.getAttribute('href')).toBe(
      'https://remotelyrogers.com/group-booking',
    );
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
  });

  it('resolves cabin metadata from the active route', async () => {
    const slug = CABIN_CONFIG.cabins[0]?.slug ?? 'black-gum-getaway-cozy-forest-a-frame-near-bentonville';
    await router.navigateByUrl(`/cabins/${slug}`);
    seo.applyForUrl(router.url);
    expect(TestBed.inject(Title).getTitle()).toContain('|');
    expect(doc.querySelector('script#rr-json-ld')?.textContent).toContain('VacationRental');
  });

  it('marks checkout routes noindex and removes Open Graph tags', async () => {
    seo.applyPageSeo(STATIC_PAGE_SEO['/']);
    await router.navigateByUrl('/group-booking/checkout');
    seo.applyForUrl('/group-booking/checkout');
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe('noindex, nofollow');
    expect(doc.querySelector('meta[property="og:title"]')).toBeNull();
  });

  it('applies not-found robots without a canonical', () => {
    seo.applyPageSeo(NOT_FOUND_SEO);
    expect(doc.querySelector('link#rr-canonical')).toBeNull();
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });
});