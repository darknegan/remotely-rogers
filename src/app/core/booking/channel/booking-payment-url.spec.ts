import { describe, expect, it } from 'vitest';

import { assertAllowedPaymentUrl } from './booking-payment-url';

describe('assertAllowedPaymentUrl', () => {
  it('accepts Stripe Checkout and Bookingmood-hosted https links', () => {
    expect(assertAllowedPaymentUrl('https://checkout.stripe.com/c/pay/cs_test_1#frag')).toContain('checkout.stripe.com');
    expect(assertAllowedPaymentUrl('https://www.bookingmood.com/pay/1')).toContain('bookingmood.com');
    expect(assertAllowedPaymentUrl('https://pay.bookingmood.com/x')).toContain('pay.bookingmood.com');
  });

  it('rejects other hosts, look-alikes, other Stripe hosts, http and relative URLs', () => {
    for (const url of [
      'https://evil.example.com/pay',
      'https://checkout.stripe.com.evil.com/x',
      'https://evilstripe.com/x',
      'https://js.stripe.com/x',
      'http://checkout.stripe.com/x',
      '/pay/1',
    ]) {
      expect(() => assertAllowedPaymentUrl(url), url).toThrow();
    }
  });
});
