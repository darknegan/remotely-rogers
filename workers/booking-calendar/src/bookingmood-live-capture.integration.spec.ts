import { describe, expect, it } from 'vitest';

import { BOOKINGMOOD_PRODUCT_IDS } from '../../../src/app/core/booking/bookingmood-products';
import { liveBookingmoodApiKey } from './live-test-gate';
import { captureBookingmoodWorkerFixtures } from './bookingmood-worker-fixture-capture';

// Needs BOOKINGMOOD_LIVE_TESTS=1 as well as BOOKINGMOOD_API_KEY (see live-test-gate.ts).
const apiKey = liveBookingmoodApiKey(process.env);

describe.skipIf(!apiKey)('BookingmoodClient live fixture capture', () => {
  it('captures raw /search and /cart-validate via BookingmoodClient', async () => {
    await captureBookingmoodWorkerFixtures(apiKey);
    expect(Object.values(BOOKINGMOOD_PRODUCT_IDS).length).toBe(6);
  }, 60_000);
});
