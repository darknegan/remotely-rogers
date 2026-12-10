import { describe, expect, it } from 'vitest';

import { buildCheckoutPriceBreakdown } from './booking-channel-price-breakdown';
import { parseCartValidateResponse } from './bookingmood-cart-validate';
import { RECORDED_VALIDATE_TWO_NIGHT_ITEM } from './bookingmood-cart-validate-fixtures';
import { BookingmoodCartPriceLine, BookingmoodCartValidateItem } from './bookingmood-channel.types';

const CLEANING_ID = 'svc-cleaning-mock';
const PET_ID = 'svc-pet-mock';
const FEE_IDS: ReadonlySet<string> = new Set([CLEANING_ID, PET_ID]);

/**
 * The only line shape recorded from Bookingmood: a two-night rent line. `amount` is ONE night
 * (13200), `quantity` the nights (2); the recorded subtotal and total are 26400.
 */
const RECORDED_RENT_LINE: BookingmoodCartPriceLine = {
  ...RECORDED_VALIDATE_TWO_NIGHT_ITEM.price.lines[0],
  name: { ...RECORDED_VALIDATE_TWO_NIGHT_ITEM.price.lines[0].name },
};

/**
 * ASSUMED fee lines: built from the recorded rent line's shape, but no fee line has been recorded
 * yet, so `item_type: 'service'` and `service_id` are guesses (see PR, live item L1). The code only
 * trusts them together with the exact-cents reconcile below.
 */
const cleaning: BookingmoodCartPriceLine = {
  ...RECORDED_RENT_LINE,
  amount: 7500,
  item_type: 'service',
  name: { default: 'Cleaning fee' },
  quantity: 1,
  service_id: CLEANING_ID,
};
const pet: BookingmoodCartPriceLine = {
  ...cleaning,
  amount: 5000,
  name: { default: 'Pet fee' },
  service_id: PET_ID,
};

function item(
  id: string,
  lines: BookingmoodCartPriceLine[],
  price: { subtotal: number; tax: number; total: number },
): BookingmoodCartValidateItem {
  return {
    id,
    valid: true,
    availabilityMatch: true,
    occupancyMatch: true,
    price: { currency: 'USD', deposit: 0, lines, ...price },
  };
}

/** The recorded two-night item as the app parses it from the response body, unchanged. */
function recorded(id = 'item-1'): BookingmoodCartValidateItem {
  const parsed = parseCartValidateResponse({
    items: [RECORDED_VALIDATE_TWO_NIGHT_ITEM],
    valid: true,
  });
  return { ...parsed.items[0]!, id };
}

describe('buildCheckoutPriceBreakdown with the recorded two-night response', () => {
  it('multiplies the rent amount by its quantity: 13200 × 2 nights is $264, not $132', () => {
    const breakdown = buildCheckoutPriceBreakdown(['p1'], [recorded()]);
    expect(breakdown).toEqual({
      itemized: true,
      lines: [{ productId: 'p1', subtotalDollars: 264 }],
      subtotalDollars: 264,
      feeLines: [],
      taxDollars: 0,
      taxesAndFeesDollars: 0,
      totalDollars: 264,
    });
  });

  it('adds a cleaning fee and Bookingmood tax to the recorded 2-night rent, and the rows add up to the total', () => {
    // $264 rent + $75 cleaning = $339; tax $32.30 as Bookingmood returned it; total $371.30.
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [
        item('item-1', [RECORDED_RENT_LINE, cleaning], {
          subtotal: 33900,
          tax: 3230,
          total: 37130,
        }),
      ],
      FEE_IDS,
    );
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.subtotalDollars).toBe(264);
    expect(breakdown.feeLines).toEqual([
      { key: CLEANING_ID, label: 'Cleaning fee', count: 1, dollars: 75 },
    ]);
    expect(breakdown.taxDollars).toBe(32.3);
    expect(breakdown.totalDollars).toBe(371.3);
    expect(
      breakdown.subtotalDollars +
        breakdown.feeLines.reduce((sum, fee) => sum + fee.dollars, 0) +
        breakdown.taxDollars,
    ).toBeCloseTo(breakdown.totalDollars, 2);
  });

  it('two cabins on Dec 7-9: each cabin shows its 2-night rent and the rows sum to the total', () => {
    const items = [
      item('item-1', [RECORDED_RENT_LINE, cleaning], { subtotal: 33900, tax: 3230, total: 37130 }),
      item('item-2', [RECORDED_RENT_LINE, cleaning], { subtotal: 33900, tax: 3230, total: 37130 }),
    ];
    const breakdown = buildCheckoutPriceBreakdown(['p1', 'p2'], items, FEE_IDS);
    expect(breakdown.lines.map((line) => line.subtotalDollars)).toEqual([264, 264]);
    expect(breakdown.subtotalDollars).toBe(528);
    expect(breakdown.feeLines).toEqual([
      { key: CLEANING_ID, label: 'Cleaning fee', count: 2, dollars: 150 },
    ]);
    expect(breakdown.taxDollars).toBe(64.6);
    expect(breakdown.totalDollars).toBe(742.6);
    expect(528 + 150 + 64.6).toBeCloseTo(742.6, 2);
  });

  it('a pet on only one of two cabins: pet fee × 1, cleaning × 2, rows reconcile', () => {
    const items = [
      item('item-1', [RECORDED_RENT_LINE, cleaning], { subtotal: 33900, tax: 3230, total: 37130 }),
      item('item-2', [RECORDED_RENT_LINE, cleaning, pet], {
        subtotal: 38900,
        tax: 3705,
        total: 42605,
      }),
    ];
    const breakdown = buildCheckoutPriceBreakdown(['p1', 'p2'], items, FEE_IDS);
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.feeLines).toEqual([
      { key: CLEANING_ID, label: 'Cleaning fee', count: 2, dollars: 150 },
      { key: PET_ID, label: 'Pet fee', count: 1, dollars: 50 },
    ]);
    expect(breakdown.taxDollars).toBe(69.35);
    expect(breakdown.totalDollars).toBe(797.35);
  });

  it('multiplies a fee line by its quantity too', () => {
    const perNight: BookingmoodCartPriceLine = { ...cleaning, amount: 1000, quantity: 2 };
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [item('item-1', [RECORDED_RENT_LINE, perNight], { subtotal: 28400, tax: 0, total: 28400 })],
      FEE_IDS,
    );
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.feeLines[0]?.dollars).toBe(20);
  });
});

describe('buildCheckoutPriceBreakdown falls back when the rows would not add up', () => {
  const FALLBACK_KEYS = { itemized: false, feeLines: [], taxDollars: 0 };

  it('falls back when lines are empty or missing: subtotal, one taxes-and-fees figure, total', () => {
    const noLines = item('item-2', [], { subtotal: 15500, tax: 1085, total: 16585 });
    delete noLines.price!.lines;
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1', 'p2'],
      [item('item-1', [], { subtotal: 14700, tax: 1029, total: 15729 }), noLines],
    );
    expect(breakdown).toEqual({
      ...FALLBACK_KEYS,
      lines: [
        { productId: 'p1', subtotalDollars: 147 },
        { productId: 'p2', subtotalDollars: 155 },
      ],
      subtotalDollars: 302,
      taxesAndFeesDollars: 21.14,
      totalDollars: 323.14,
    });
  });

  it('falls back when the lines do not equal the total in cents (here: tax missing from price.tax)', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [item('item-1', [RECORDED_RENT_LINE, cleaning], { subtotal: 33900, tax: 0, total: 37130 })],
      FEE_IDS,
    );
    expect(breakdown).toMatchObject({
      ...FALLBACK_KEYS,
      subtotalDollars: 339,
      totalDollars: 371.3,
    });
    expect(breakdown.taxesAndFeesDollars).toBe(32.3);
  });

  it('falls back for the whole cart when only one cabin fails to reconcile', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1', 'p2'],
      [
        item('item-1', [RECORDED_RENT_LINE, cleaning], {
          subtotal: 33900,
          tax: 3230,
          total: 37130,
        }),
        item('item-2', [RECORDED_RENT_LINE, cleaning], {
          subtotal: 33900,
          tax: 3230,
          total: 37131,
        }),
      ],
      FEE_IDS,
    );
    expect(breakdown).toMatchObject(FALLBACK_KEYS);
    expect(breakdown.totalDollars).toBe(742.61);
  });

  it('falls back when the old quantity-blind arithmetic would have been needed to make it add up', () => {
    // rent 13200 (quantity ignored) + 7500 + 3230 would be 23930: a total of 23930 must NOT itemize.
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [
        item('item-1', [RECORDED_RENT_LINE, cleaning], {
          subtotal: 20700,
          tax: 3230,
          total: 23930,
        }),
      ],
      FEE_IDS,
    );
    expect(breakdown.itemized).toBe(false);
  });

  it('a coupon or any negative line is never shown as a fee: the card falls back', () => {
    const coupon: BookingmoodCartPriceLine = {
      ...RECORDED_RENT_LINE,
      amount: -6400,
      item_type: 'coupon',
      name: { default: 'Coupon' },
      quantity: 1,
    };
    // 264 - 64 + 75 = 275; tax 26.12; total 301.12: the numbers do add up, but a discount is not handled.
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [
        item('item-1', [RECORDED_RENT_LINE, cleaning, coupon], {
          subtotal: 27500,
          tax: 2612,
          total: 30112,
        }),
      ],
      FEE_IDS,
    );
    expect(breakdown).toMatchObject({ ...FALLBACK_KEYS, totalDollars: 301.12 });
    expect(breakdown.feeLines.map((fee) => fee.label)).not.toContain('Coupon');

    // Even typed like a fee, a negative amount is not a fee.
    const negativeFee: BookingmoodCartPriceLine = { ...cleaning, amount: -7500 };
    expect(
      buildCheckoutPriceBreakdown(
        ['p1'],
        [
          item('item-1', [RECORDED_RENT_LINE, negativeFee], {
            subtotal: 18900,
            tax: 0,
            total: 18900,
          }),
        ],
        FEE_IDS,
      ).itemized,
    ).toBe(false);
  });

  it('an unknown line type (a deposit, say) is not guessed to be a fee', () => {
    const deposit: BookingmoodCartPriceLine = {
      ...RECORDED_RENT_LINE,
      amount: 5000,
      item_type: 'deposit',
      name: { default: 'Deposit' },
      quantity: 1,
    };
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [item('item-1', [RECORDED_RENT_LINE, deposit], { subtotal: 31400, tax: 0, total: 31400 })],
      FEE_IDS,
    );
    expect(breakdown.itemized).toBe(false);
  });

  it('a line that cannot be priced exactly (zero or fractional quantity, fractional cents) falls back', () => {
    for (const bad of [
      { ...RECORDED_RENT_LINE, quantity: 0 },
      { ...RECORDED_RENT_LINE, quantity: 1.5 },
      { ...RECORDED_RENT_LINE, amount: 13200.5 },
    ]) {
      expect(
        buildCheckoutPriceBreakdown(
          ['p1'],
          [item('item-1', [bad], { subtotal: 26400, tax: 0, total: 26400 })],
        ).itemized,
      ).toBe(false);
    }
  });

  it('does not count a tax line twice (tax comes from price.tax)', () => {
    const taxLine: BookingmoodCartPriceLine = {
      amount: 3230,
      item_type: 'tax',
      name: { default: 'Lodging tax' },
    };
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [
        item('item-1', [RECORDED_RENT_LINE, cleaning, taxLine], {
          subtotal: 33900,
          tax: 3230,
          total: 37130,
        }),
      ],
      FEE_IDS,
    );
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.feeLines.map((fee) => fee.label)).toEqual(['Cleaning fee']);
    expect(breakdown.taxDollars).toBe(32.3);
  });

  it('a positive line typed as a fee but from an unknown service still counts when the types say fee', () => {
    const generic: BookingmoodCartPriceLine = {
      ...RECORDED_RENT_LINE,
      amount: 2000,
      item_type: 'fee',
      quantity: 1,
      name: { default: 'Linen fee' },
    };
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [item('item-1', [RECORDED_RENT_LINE, generic], { subtotal: 28400, tax: 0, total: 28400 })],
    );
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.feeLines).toEqual([
      { key: 'Linen fee', label: 'Linen fee', count: 1, dollars: 20 },
    ]);
  });
});
