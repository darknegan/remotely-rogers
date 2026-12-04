import { describe, expect, it } from 'vitest';

import {
  RECORDED_VALIDATE_EMPTY_OCCUPANCY_BODY,
  RECORDED_VALIDATE_SUCCESS_BODY,
} from './bookingmood-cart-validate-fixtures';
import {
  isCartValidatePricingOk,
  parseCartValidateResponse,
} from './bookingmood-cart-validate';

describe('parseCartValidateResponse', () => {
  it('returns a bare array with cartValid null', () => {
    const rows = [{ id: 'item-1', valid: true, availabilityMatch: true, occupancyMatch: true }];
    expect(parseCartValidateResponse(rows)).toEqual({ items: rows, cartValid: null });
  });

  it('unwraps recorded success envelope and keeps top-level valid', () => {
    const parsed = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
    expect(parsed.cartValid).toBe(true);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]?.occupancyMatch).toBe(true);
  });

  it('unwraps recorded empty-occupancy envelope', () => {
    const parsed = parseCartValidateResponse(RECORDED_VALIDATE_EMPTY_OCCUPANCY_BODY);
    expect(parsed.cartValid).toBe(false);
    expect(parsed.items.every((row) => row.occupancyMatch === false)).toBe(true);
  });
});

describe('isCartValidatePricingOk', () => {
  const okItem = {
    id: 'item-1',
    valid: true,
    availabilityMatch: true,
    occupancyMatch: true,
  };

  it('fails when top-level valid is false', () => {
    expect(
      isCartValidatePricingOk({
        cartValid: false,
        items: [okItem],
      }),
    ).toBe(false);
  });

  it('fails when any item valid is false', () => {
    expect(
      isCartValidatePricingOk({
        cartValid: true,
        items: [{ ...okItem, valid: false }],
      }),
    ).toBe(false);
  });

  it('fails when occupancyMatch is false', () => {
    expect(
      isCartValidatePricingOk({
        cartValid: true,
        items: [{ ...okItem, occupancyMatch: false }],
      }),
    ).toBe(false);
  });

  it('fails when availabilityMatch is false', () => {
    expect(
      isCartValidatePricingOk({
        cartValid: true,
        items: [{ ...okItem, availabilityMatch: false }],
      }),
    ).toBe(false);
  });

  it('accepts recorded success body', () => {
    const parsed = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
    expect(isCartValidatePricingOk(parsed)).toBe(true);
  });

  it('rejects recorded empty-occupancy body', () => {
    const parsed = parseCartValidateResponse(RECORDED_VALIDATE_EMPTY_OCCUPANCY_BODY);
    expect(isCartValidatePricingOk(parsed)).toBe(false);
  });
});