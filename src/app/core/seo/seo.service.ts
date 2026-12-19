import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { cabinBySlug } from '../content/cabin-catalog';
import {
  CABIN_PAGE_SEO,
  DEFAULT_OG_IMAGE,
  NOT_FOUND_SEO,
  NOINDEX_CHECKOUT_SEO,
  GROUP_BOOKING_PAGE_SEO,
  STATIC_PAGE_SEO,
  PageSeo,
  canonicalUrlForPath,
  pathFromRouterUrl,
} from './seo-config';
import {
  LODGING_BUSINESS_JSON_LD,
  jsonLdScriptPayload,
  vacationRentalJsonLd,
} from './json-ld';

const CANONICAL_LINK_ID = 'rr-canonical';
const JSON_LD_SCRIPT_ID = 'rr-json-ld';

const MANAGED_META: { selector: string; attr: 'name' | 'property'; key: string }[] = [
  { selector: 'description', attr: 'name', key: 'description' },
  { selector: 'robots', attr: 'name', key: 'robots' },
  { selector: 'twitter:card', attr: 'name', key: 'twitter:card' },
  { selector: 'twitter:title', attr: 'name', key: 'twitter:title' },
  { selector: 'twitter:description', attr: 'name', key: 'twitter:description' },
  { selector: 'twitter:image', attr: 'name', key: 'twitter:image' },
  { selector: 'og:site_name', attr: 'property', key: 'og:site_name' },
  { selector: 'og:type', attr: 'property', key: 'og:type' },
  { selector: 'og:title', attr: 'property', key: 'og:title' },
  { selector: 'og:description', attr: 'property', key: 'og:description' },
  { selector: 'og:url', attr: 'property', key: 'og:url' },
  { selector: 'og:image', attr: 'property', key: 'og:image' },
  { selector: 'og:locale', attr: 'property', key: 'og:locale' },
];

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);

  /** Call once at startup to sync head tags on navigations. */
  listen(): void {
    this.applyForUrl(this.router.url);
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.applyForUrl(event.urlAfterRedirects));
  }

  applyForUrl(url: string): void {
    const path = pathFromRouterUrl(url);
    const snapshot = this.deepestSnapshot(this.router.routerState.snapshot.root);
    const seo = this.resolveSeo(path, snapshot);
    this.applyPageSeo(seo);
    this.applyJsonLd(path, snapshot);
  }

  applyPageSeo(seo: PageSeo): void {
    if (seo.title) {
      this.title.setTitle(seo.title);
    }

    this.setOrRemoveMeta('name', 'description', seo.description);
    this.setOrRemoveMeta('name', 'robots', seo.robots);

    const canonical =
      seo.canonicalPath !== ''
        ? canonicalUrlForPath(seo.canonicalPath)
        : null;
    this.setCanonical(canonical);

    const indexable =
      seo.robots === 'index, follow' && !!seo.title && !!seo.description && !!canonical;
    if (indexable) {
      const ogImage = seo.ogImage ?? DEFAULT_OG_IMAGE;
      this.updateTag('property', 'og:site_name', 'Remotely Rogers');
      this.updateTag('property', 'og:type', 'website');
      this.updateTag('property', 'og:title', seo.title!);
      this.updateTag('property', 'og:description', seo.description!);
      this.updateTag('property', 'og:url', canonical!);
      this.updateTag('property', 'og:image', ogImage);
      this.updateTag('property', 'og:locale', 'en_US');
      this.updateTag('name', 'twitter:card', 'summary_large_image');
      this.updateTag('name', 'twitter:title', seo.title!);
      this.updateTag('name', 'twitter:description', seo.description!);
      this.updateTag('name', 'twitter:image', ogImage);
    } else {
      for (const entry of MANAGED_META) {
        if (
          entry.key !== 'description' &&
          entry.key !== 'robots'
        ) {
          this.meta.removeTag(`${entry.attr}="${entry.key}"`);
        }
      }
    }
  }

  private resolveSeo(path: string, snapshot: ActivatedRouteSnapshot): PageSeo {
    if (snapshot.data['seoNotFound'] === true) {
      return { ...NOT_FOUND_SEO };
    }

    if (path.startsWith('/preview')) {
      return {
        canonicalPath: '',
        robots: 'noindex, nofollow',
      };
    }

    if (
      path === '/group-booking/checkout' ||
      path === '/group-booking/checkout/success' ||
      /^\/group-booking\/status\//.test(path)
    ) {
      return { ...NOINDEX_CHECKOUT_SEO };
    }

    const cabinSlug = snapshot.paramMap.get('slug');
    if (path.startsWith('/cabins/') && cabinSlug) {
      const cabin = cabinBySlug(cabinSlug);
      if (!cabin) {
        return { ...NOT_FOUND_SEO };
      }
      const copy = CABIN_PAGE_SEO[cabinSlug];
      const canonicalPath = `/cabins/${cabinSlug}`;
      return {
        title: copy?.title ?? `${cabin.name} | Remotely Rogers`,
        description:
          copy?.description ??
          `${cabin.name}, a private A-frame cabin at Remotely Rogers in Rogers, Arkansas.`,
        canonicalPath,
        robots: 'index, follow',
        ogImage: cabin.imageUrl.startsWith('http')
          ? cabin.imageUrl
          : canonicalUrlForPath(cabin.imageUrl),
      };
    }

    if (path === '/group-booking') {
      return GROUP_BOOKING_PAGE_SEO;
    }

    const staticSeo = STATIC_PAGE_SEO[path];
    if (staticSeo) {
      return staticSeo;
    }

    return { ...NOT_FOUND_SEO };
  }

  private applyJsonLd(path: string, snapshot: ActivatedRouteSnapshot): void {
    if (snapshot.data['seoNotFound'] === true) {
      this.removeJsonLd();
      return;
    }

    if (path === '/') {
      this.setJsonLd([LODGING_BUSINESS_JSON_LD]);
      return;
    }

    const cabinSlug = snapshot.paramMap.get('slug');
    if (path.startsWith('/cabins/') && cabinSlug) {
      const cabin = cabinBySlug(cabinSlug);
      if (cabin) {
        this.setJsonLd([vacationRentalJsonLd(cabin)]);
        return;
      }
    }

    this.removeJsonLd();
  }

  private setCanonical(href: string | null): void {
    const head = this.doc.head;
    let link = this.doc.getElementById(CANONICAL_LINK_ID) as HTMLLinkElement | null;
    if (!href) {
      link?.remove();
      return;
    }
    if (!link) {
      link = this.doc.createElement('link');
      link.id = CANONICAL_LINK_ID;
      link.setAttribute('rel', 'canonical');
      head.appendChild(link);
    }
    link.setAttribute('href', href);
  }

  private setJsonLd(blocks: readonly Record<string, unknown>[]): void {
    const head = this.doc.head;
    let script = this.doc.getElementById(JSON_LD_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = this.doc.createElement('script');
      script.id = JSON_LD_SCRIPT_ID;
      script.type = 'application/ld+json';
      head.appendChild(script);
    }
    script.textContent = jsonLdScriptPayload(blocks);
  }

  private removeJsonLd(): void {
    this.doc.getElementById(JSON_LD_SCRIPT_ID)?.remove();
  }

  private setOrRemoveMeta(attr: 'name' | 'property', key: string, content: string | undefined): void {
    const selector = `${attr}="${key}"`;
    if (!content) {
      this.meta.removeTag(selector);
      return;
    }
    this.updateTag(attr, key, content);
  }

  private updateTag(attr: 'name' | 'property', key: string, content: string): void {
    this.meta.updateTag({ [attr]: key, content });
  }

  private deepestSnapshot(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
    let current = route;
    while (current.firstChild) {
      current = current.firstChild;
    }
    return current;
  }
}