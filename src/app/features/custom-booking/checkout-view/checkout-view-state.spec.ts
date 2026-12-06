import { describe, expect, it } from 'vitest';

import { formatCheckoutMoney } from './checkout-money';
import {
  CheckoutViewFlags,
  checkoutStepForState,
  resolveCheckoutViewState,
} from './checkout-view-state';

const BASE: CheckoutViewFlags = {
  checkingOut: false,
  bookingOff: false,
  checkoutFailed: false,
  channelFailed: false,
  stayBlocked: false,
  pricingInFlight: false,
  hasValidatedPricing: false,
  pricingFailed: false,
};

describe('resolveCheckoutViewState', () => {
  it('is loading until something answers, and while validate is in flight', () => {
    expect(resolveCheckoutViewState(BASE)).toBe('loading');
    expect(
      resolveCheckoutViewState({ ...BASE, pricingInFlight: true, hasValidatedPricing: true }),
    ).toBe('loading');
  });

  it('is ready once validate is ok', () => {
    expect(resolveCheckoutViewState({ ...BASE, hasValidatedPricing: true })).toBe('ready');
  });

  it('is price-failed on a validate failure or a failed channel load', () => {
    expect(resolveCheckoutViewState({ ...BASE, pricingFailed: true })).toBe('price-failed');
    expect(resolveCheckoutViewState({ ...BASE, channelFailed: true, stayBlocked: true })).toBe(
      'price-failed',
    );
  });

  it('prefers a validated price over a stale Worker quote error', () => {
    expect(
      resolveCheckoutViewState({ ...BASE, hasValidatedPricing: true, pricingFailed: true }),
    ).toBe('ready');
  });

  it('flags min-stay / reserved-night conflicts as stay-blocked', () => {
    expect(
      resolveCheckoutViewState({ ...BASE, stayBlocked: true, hasValidatedPricing: true }),
    ).toBe('stay-blocked');
  });

  it('not-bookable wins over every pricing state, handoff wins over everything', () => {
    expect(resolveCheckoutViewState({ ...BASE, bookingOff: true, hasValidatedPricing: true })).toBe(
      'not-bookable',
    );
    expect(resolveCheckoutViewState({ ...BASE, bookingOff: true, checkingOut: true })).toBe(
      'handoff',
    );
  });

  it('checkout-failed shows over the (still valid) price', () => {
    expect(
      resolveCheckoutViewState({ ...BASE, checkoutFailed: true, hasValidatedPricing: true }),
    ).toBe('checkout-failed');
  });

  it('maps states onto the step bar', () => {
    expect(checkoutStepForState('loading')).toBe(2);
    expect(checkoutStepForState('ready')).toBe(3);
    expect(checkoutStepForState('price-failed')).toBe(3);
    expect(checkoutStepForState('not-bookable')).toBe(3);
    expect(checkoutStepForState('checkout-failed')).toBe(3);
    expect(checkoutStepForState('handoff')).toBe(4);
  });
});

describe('formatCheckoutMoney', () => {
  it('drops cents only for whole dollars', () => {
    expect(formatCheckoutMoney(132)).toBe('$132');
    expect(formatCheckoutMoney(21.1)).toBe('$21.10');
    expect(formatCheckoutMoney(1323.14)).toBe('$1,323.14');
  });
});
