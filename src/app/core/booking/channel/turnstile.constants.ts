/** Managed Turnstile action for group booking checkout (must match Worker siteverify). */
export const TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION = 'group_booking_checkout';

/**
 * Cloudflare's always-passes test sitekey — local dev and unit tests only.
 * Production uses `environment.turnstileSiteKey` or `/api/booking/public-config`.
 */
export const TURNSTILE_ALWAYS_PASS_SITE_KEY = '1x00000000000000000000AA';