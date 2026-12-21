/** Canonical and OG base; always production apex (also on workers.dev). */
export const SEO_SITE_ORIGIN = 'https://remotelyrogers.com';

export const DEFAULT_OG_IMAGE = `${SEO_SITE_ORIGIN}/media/cabins/hero.jpg`;

export type RobotsDirective = 'index, follow' | 'noindex, nofollow' | 'noindex';

export interface PageSeo {
  /** Omit to leave the document title unchanged (preview routes). */
  title?: string;
  description?: string;
  canonicalPath: string;
  robots: RobotsDirective;
  ogImage?: string;
}

const index = (title: string, description: string, canonicalPath: string): PageSeo => ({
  title,
  description,
  canonicalPath,
  robots: 'index, follow',
});

/** Static route SEO copy from Phase 3 spec §3.1. */
export const STATIC_PAGE_SEO: Record<string, PageSeo> = {
  '/': index(
    'Remotely Rogers | A-Frame Cabins on 70 Acres in Rogers, AR',
    'Six private A-frame cabins on 70 wooded acres in Rogers, Arkansas. Each cabin sleeps up to 4 guests and welcomes one pet, near Beaver Lake and Bentonville.',
    '/',
  ),
  '/cabins': index(
    'All Six A-Frame Cabins | Remotely Rogers in Rogers, Arkansas',
    'Browse all six private A-frame cabins at Remotely Rogers on 70 wooded acres in Rogers, Arkansas. Each sleeps up to 4 guests and welcomes one pet.',
    '/cabins',
  ),
  '/activities': index(
    'Things to Do in Rogers, AR | Remotely Rogers A-Frame Cabins',
    'Plan your stay with outdoor adventures near Remotely Rogers: Beaver Lake, Hobbs State Park, Lake Atalanta, and world-class Ozark mountain biking.',
    '/activities',
  ),
  '/recommendations': index(
    'Local Picks in Northwest Arkansas | Remotely Rogers Cabins',
    'Our favorite spots near Remotely Rogers: brunch in Rogers, Crystal Bridges in Bentonville, Beaver Lake days, and Pea Ridge National Military Park.',
    '/recommendations',
  ),
  '/work-stays': index(
    'Work Stays: Remote Work A-Frame Cabins in Rogers, AR',
    'Private A-frame cabins with a dedicated desk and Wi-Fi on 70 quiet acres in Rogers, Arkansas. Built for remote work, extended stays, and retreats.',
    '/work-stays',
  ),
  '/contact': index(
    'Contact Remotely Rogers | A-Frame Cabins in Rogers, Arkansas',
    'Questions about a cabin or group stay? Contact Remotely Rogers in Rogers, Arkansas by phone at 479-440-5011 or send us a message through our form.',
    '/contact',
  ),
};

/** Group calendar / booking flow — excluded from sitemap; embed canonical stays on /group-booking. */
export const GROUP_BOOKING_PAGE_SEO: PageSeo = {
  title: 'Multi-Cabin Stays for Groups | Remotely Rogers, Rogers AR',
  canonicalPath: '/group-booking',
  robots: 'noindex, nofollow',
};

export const CABIN_PAGE_SEO: Record<string, Pick<PageSeo, 'title' | 'description'>> = {
  'black-gum-getaway-cozy-forest-a-frame-near-bentonville': {
    title: 'Black Gum Getaway | A-Frame Cabin in Rogers, AR',
    description:
      'Black Gum Getaway, a private A-frame cabin at Remotely Rogers in Rogers, Arkansas. 2 bedrooms, sleeps up to 4, pet-friendly, with Wi-Fi and forest views.',
  },
  'dogwood-den--cozy-forest-a-frame-near-bentonville': {
    title: 'Dogwood Den | A-Frame Cabin on 70 Acres in Rogers, AR',
    description:
      'Dogwood Den, a private A-frame cabin at Remotely Rogers in Rogers, Arkansas. 2 bedrooms, sleeps up to 4, pet-friendly, with Wi-Fi and forest views.',
  },
  'running-spring-retreat-cozy-forest-a-frame-near-bentonville': {
    title: 'Running Spring Retreat | A-Frame Cabin in Rogers, Arkansas',
    description:
      'Running Spring Retreat, a private A-frame cabin at Remotely Rogers, Rogers, AR. 2 bedrooms, sleeps up to 4, pet-friendly, with Wi-Fi and forest views.',
  },
  'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville': {
    title: 'Black Walnut Bungalow | A-Frame Cabin in Rogers, Arkansas',
    description:
      'Black Walnut Bungalow, a private A-frame cabin at Remotely Rogers in Rogers, AR. 2 bedrooms, sleeps up to 4, pet-friendly, with Wi-Fi and forest views.',
  },
  'white-oak-haven-cozy-forest-a-frame-near-bentonville': {
    title: 'White Oak Haven | A-Frame Cabin Built in 2025, Rogers AR',
    description:
      'White Oak Haven, a private A-frame cabin at Remotely Rogers in Rogers, Arkansas. 2 bedrooms, sleeps up to 4, pet-friendly, with Wi-Fi and forest views.',
  },
  'post-oak-perch-cozy-forest-a-frame-near-bentonville': {
    title: 'Post Oak Perch | Forest-View A-Frame Cabin in Rogers, AR',
    description:
      'Post Oak Perch, a private A-frame cabin at Remotely Rogers in Rogers, Arkansas. 2 bedrooms, 2 beds, sleeps up to 4, pet-friendly, Wi-Fi, and forest views.',
  },
};

export const NOT_FOUND_SEO: PageSeo = {
  title: 'Page not found | Remotely Rogers',
  canonicalPath: '',
  robots: 'noindex',
};

export const NOINDEX_CHECKOUT_SEO: PageSeo = {
  title: 'Checkout | Remotely Rogers',
  canonicalPath: '',
  robots: 'noindex, nofollow',
};

export function canonicalUrlForPath(path: string): string {
  const normalized = path === '/' || path === '' ? '/' : path.replace(/\/+$/, '') || '/';
  if (normalized === '/') {
    return `${SEO_SITE_ORIGIN}/`;
  }
  return `${SEO_SITE_ORIGIN}${normalized.startsWith('/') ? normalized : `/${normalized}`}`;
}

/** Path only (no query); collapses ?embed=1 and similar to the clean marketing path. */
export function pathFromRouterUrl(url: string): string {
  const raw = url.split('?')[0]?.split('#')[0] ?? '/';
  if (!raw || raw === '') {
    return '/';
  }
  return raw.endsWith('/') && raw.length > 1 ? raw.slice(0, -1) : raw;
}