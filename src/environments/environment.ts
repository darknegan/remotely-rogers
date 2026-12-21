import { TURNSTILE_ALWAYS_PASS_SITE_KEY } from '../app/core/booking/channel/turnstile.constants';

export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:8787',
  turnstileSiteKey: TURNSTILE_ALWAYS_PASS_SITE_KEY,
  siteBaseUrl: 'https://remotelyrogers.com',
  bookingmoodWidgetUrl: 'https://www.bookingmood.com/embed/4285e82a-1454-4405-b34b-25a8cac7f4ce',
  useMockAvailability: false,
  /** When true, cabin detail and group checkout use custom Bookingmood channel components instead of the timeline iframe. */
  useCustomBookingComponents: false,
  /** Dev Custom widget channel (publishable). Allowlisted in test builds only. */
  bookingmoodChannelId: 'b36240bc-5dae-404e-b55d-f51efb502d73',
  /** Gate for POST …/cart/checkout — must stay false until live booking is approved. */
  bookingmoodChannelBookingEnabled: false,
  /**
   * Bookingmood booking-form service id of the optional per-cabin pet fee (a checkbox service).
   * Empty: the "Bringing a pet?" checkbox stays hidden and no pet value is sent.
   */
  bookingmoodPetServiceId: '',
};
