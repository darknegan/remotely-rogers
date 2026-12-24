/** Angular build profile bundled into `wrangler.booking-test.jsonc` assets (isolated test Worker only). */
export const environment = {
  production: true,
  apiBaseUrl: '',
  siteBaseUrl: 'https://remotelyrogers.com',
  bookingmoodWidgetUrl: 'https://www.bookingmood.com/embed/4285e82a-1454-4405-b34b-25a8cac7f4ce',
  groupBookingEmbedUrl: 'https://remotely-rogers-booking.drakedavisdev.workers.dev/group-booking',
  useMockAvailability: false,
  /** Custom channel UI instead of the stock Bookingmood timeline iframe. */
  useCustomBookingComponents: true,
  bookingmoodChannelId: 'b36240bc-5dae-404e-b55d-f51efb502d73',
  /**
   * Gate for POST …/cart/checkout in the browser. Idle test Worker keeps writes off until supervised runs
   * flip both this flag and `vars.BOOKINGMOOD_BOOKING_ENABLED` in `wrangler.booking-test.jsonc` (spec-enforced).
   */
  bookingmoodChannelBookingEnabled: false,
  turnstileSiteKey: '',
  /**
   * Bookingmood booking-form service id of the optional per-cabin pet fee (a checkbox service).
   * Set on the isolated TEST Worker only, so the per-cabin "Bringing a pet?" checkbox shows there.
   * Empty elsewhere: the checkbox stays hidden and no pet value is sent.
   */
  bookingmoodPetServiceId: '138644ec-4a33-45e1-a33f-4a2d9ffeb9f8',
};