import { describe, expect, it } from 'vitest';

import { liveBookingmoodApiKey } from './live-test-gate';

describe('live Bookingmood test gate', () => {
  it('stays off when only the API key is set', () => {
    expect(liveBookingmoodApiKey({ BOOKINGMOOD_API_KEY: 'key' })).toBe('');
  });

  it('stays off for anything other than the exact opt-in value', () => {
    expect(liveBookingmoodApiKey({ BOOKINGMOOD_API_KEY: 'key', BOOKINGMOOD_LIVE_TESTS: '0' })).toBe(
      '',
    );
    expect(
      liveBookingmoodApiKey({ BOOKINGMOOD_API_KEY: 'key', BOOKINGMOOD_LIVE_TESTS: 'true' }),
    ).toBe('');
    expect(liveBookingmoodApiKey({ BOOKINGMOOD_API_KEY: 'key', BOOKINGMOOD_LIVE_TESTS: '' })).toBe(
      '',
    );
  });

  it('stays off when opted in but there is no key', () => {
    expect(liveBookingmoodApiKey({ BOOKINGMOOD_LIVE_TESTS: '1' })).toBe('');
    expect(liveBookingmoodApiKey({ BOOKINGMOOD_LIVE_TESTS: '1', BOOKINGMOOD_API_KEY: '  ' })).toBe(
      '',
    );
  });

  it('turns on only with the opt-in flag and a key', () => {
    expect(
      liveBookingmoodApiKey({ BOOKINGMOOD_LIVE_TESTS: '1', BOOKINGMOOD_API_KEY: ' key ' }),
    ).toBe('key');
  });
});
