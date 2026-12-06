/**
 * Live Bookingmood specs hit the real API and may write fixtures, so they never run just because a
 * `BOOKINGMOOD_API_KEY` happens to be set in the environment. They need this explicit opt-in too.
 */
export const LIVE_TESTS_FLAG = 'BOOKINGMOOD_LIVE_TESTS';

export function liveBookingmoodApiKey(env: Record<string, string | undefined>): string {
  if (env[LIVE_TESTS_FLAG]?.trim() !== '1') {
    return '';
  }
  return env['BOOKINGMOOD_API_KEY']?.trim() ?? '';
}
