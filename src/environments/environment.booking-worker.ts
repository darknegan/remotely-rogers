/**
 * Angular build profile for the production booking Worker (`wrangler.jsonc`, `npm run build:booking-worker`).
 * Production runs the custom channel booking flow with live checkout on the dev custom channel
 * (`b36240bc-…`, the only allowlisted channel). See docs/bookingmood/PER-ENV-BOOKING-FLAGS.md.
 * To fall back to the stock Bookingmood timeline embed, set both flags to false (and redeploy).
 */
export const environment = {
  production: true,
  apiBaseUrl: '',
  /** Populated from Worker `TURNSTILE_SITE_KEY` via GET /api/booking/public-config when empty. */
  turnstileSiteKey: '',
  siteBaseUrl: 'https://remotelyrogers.com',
  /** Stock timeline embed channel (4285e82a-…). Only used when useCustomBookingComponents is false; kept as the fallback. */
  bookingmoodWidgetUrl: 'https://www.bookingmood.com/embed/4285e82a-1454-4405-b34b-25a8cac7f4ce',
  groupBookingEmbedUrl: 'https://remotely-rogers-booking.drakedavisdev.workers.dev/group-booking',
  useMockAvailability: false,
  /** true = custom channel components. false = stock Bookingmood timeline iframe (`bookingmoodWidgetUrl`). */
  useCustomBookingComponents: true,
  bookingmoodChannelId: 'b36240bc-5dae-404e-b55d-f51efb502d73',
  /**
   * Live checkout: POST …/cart/checkout against `bookingmoodChannelId`. Goes live together with the custom
   * components; needs `BOOKINGMOOD_BOOKING_ENABLED` on the production Worker. Disable both to roll back to stock.
   */
  bookingmoodChannelBookingEnabled: true,
  /**
   * Bookingmood booking-form service id of the optional per-cabin pet fee (a checkbox service).
   * Empty: the "Bringing a pet?" checkbox stays hidden and no pet value is sent.
   */
  bookingmoodPetServiceId: '138644ec-4a33-45e1-a33f-4a2d9ffeb9f8',
};