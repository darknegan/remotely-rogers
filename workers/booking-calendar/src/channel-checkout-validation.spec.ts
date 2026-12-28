import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { assertValidChannelCheckoutItems } from './channel-checkout-validation';
import { HttpError } from './bookingmood-client';

const PRODUCT_A = '11111111-1111-4111-8111-111111111111';
const PRODUCT_B = '22222222-2222-4222-8222-222222222222';

describe('assertValidChannelCheckoutItems', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-07-01T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects duplicate product_id values case-insensitively', () => {
    expect(() =>
      assertValidChannelCheckoutItems([
        {
          product_id: PRODUCT_A,
          interval: { start: '2027-07-10', end: '2027-07-12' },
        },
        {
          product_id: PRODUCT_A.toUpperCase(),
          interval: { start: '2027-07-15', end: '2027-07-17' },
        },
      ]),
    ).toThrow(HttpError);

    const single = assertValidChannelCheckoutItems([
      {
        product_id: PRODUCT_A,
        interval: { start: '2027-07-10', end: '2027-07-12' },
      },
      {
        product_id: PRODUCT_B,
        interval: { start: '2027-07-15', end: '2027-07-17' },
      },
    ]);
    expect(single).toHaveLength(2);
  });
});