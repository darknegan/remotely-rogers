/**
 * Canonical security header values for public/_headers and Worker embed overlays.
 * Keep in sync with public/_headers; security-headers.spec validates the file.
 */

/** Enforcing CSP: clickjacking protection only (full CSP ships in Report-Only first). */
export const CSP_FRAME_ANCESTORS_ENFORCE =
  "frame-ancestors 'self' https://remotelyrogers.com https://www.remotelyrogers.com";

export const CONTENT_SECURITY_POLICY_ENFORCE = CSP_FRAME_ANCESTORS_ENFORCE;

/**
 * Report-Only policy: audit every origin referenced in the Angular app before enforcing.
 * Sources: src/index.html, environments, cabin-config, activities/recommendations/work-stays data,
 * Bookingmood channel + embed, Google Maps embed, Stripe checkout redirect,
 * Cloudflare Managed Turnstile (H3).
 */
export const CONTENT_SECURITY_POLICY_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  [
    "img-src 'self' data: blob:",
    'https://l.icdbcdn.com',
    'https://images.unsplash.com',
    'https://upload.wikimedia.org',
    'https://bunny-wp-pullzone-a6bxrid7oy.b-cdn.net',
    'https://images.getbento.com',
    'https://static.wixstatic.com',
    'https://assets.simpleviewinc.com',
    'https://thebutteredbiscuit.com',
    'https://smokinjoesribhouse.com',
    'https://www.oztrails.com',
    'https://railyardlive.com',
  ].join(' '),
  [
    "connect-src 'self'",
    'https://www.bookingmood.com',
    'https://remotely-rogers-booking.drakedavisdev.workers.dev',
    'https://remotely-rogers-booking-test.drakedavisdev.workers.dev',
    'https://booking-api.remotelyrogers.com',
    'http://localhost:*',
  ].join(' '),
  [
    'frame-src',
    "'self'",
    'https://www.bookingmood.com',
    'https://www.google.com',
    'https://maps.google.com',
    'https://challenges.cloudflare.com',
  ].join(' '),
  [
    'form-action',
    "'self'",
    'https://checkout.stripe.com',
    'https://www.bookingmood.com',
    'https://pay.bookingmood.com',
  ].join(' '),
].join('; ');

export const STRICT_TRANSPORT_SECURITY = 'max-age=31536000; includeSubDomains';

export const X_CONTENT_TYPE_OPTIONS = 'nosniff';

export const REFERRER_POLICY = 'strict-origin-when-cross-origin';

/** Disable unused sensors; keep payment and fullscreen for Stripe checkout. */
export const PERMISSIONS_POLICY =
  'camera=(), microphone=(), geolocation=(), payment=(self), fullscreen=(self)';

export const X_ROBOTS_TAG_NOINDEX = 'noindex, nofollow';

export const WORKERS_DEV_HEADERS_HOSTS = [
  'remotely-rogers-web.drakedavisdev.workers.dev',
  'remotely-rogers-booking.drakedavisdev.workers.dev',
  'remotely-rogers-booking-test.drakedavisdev.workers.dev',
];