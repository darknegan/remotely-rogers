/**
 * Angular build profile for the production booking Worker (`wrangler.jsonc`, `npm run build:booking-worker`).
 * Production default: stock Bookingmood timeline embed, channel checkout off.
 * Turning on the custom flow is a deliberate, separate change — see docs/bookingmood/PER-ENV-BOOKING-FLAGS.md.
 */
export const environment = {
  production: true,
  apiBaseUrl: '',
  siteBaseUrl: 'https://remotelyrogers.com',
  bookingmoodWidgetUrl: 'https://www.bookingmood.com/embed/4285e82a-1454-4405-b34b-25a8cac7f4ce',
  groupBookingEmbedUrl: 'https://remotely-rogers-booking.drakedavisdev.workers.dev/group-booking',
  useMockAvailability: false,
  /** false = stock Bookingmood timeline iframe (what production serves today). */
  useCustomBookingComponents: false,
  bookingmoodChannelId: 'b36240bc-5dae-404e-b55d-f51efb502d73',
  /** Must stay false until the production channel is allowlisted and live booking is approved. */
  bookingmoodChannelBookingEnabled: false,
  /**
   * Bookingmood booking-form service id of the optional per-cabin pet fee (a checkbox service).
   * Empty: the "Bringing a pet?" checkbox stays hidden and no pet value is sent.
   */
  bookingmoodPetServiceId: '',
};
