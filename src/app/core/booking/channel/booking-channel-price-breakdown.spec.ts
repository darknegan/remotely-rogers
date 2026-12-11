import { formatCheckoutMoney } from '../../../features/custom-booking/checkout-view/checkout-money';
import { describe, expect, it } from 'vitest';

import { buildCheckoutPriceBreakdown } from './booking-channel-price-breakdown';
import { parseCartValidateResponse } from './bookingmood-cart-validate';
import { LIVE_VALIDATE_FEES_TAX_BODY } from './bookingmood-cart-validate-live-fees-fixture';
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

describe('buildCheckoutPriceBreakdown with the live fees-and-tax response (Dec 11 2026)', () => {
  const BLACK_GUM = '936c1ff7-2900-410b-9ced-cc2cf6ec3b65';
  const DOGWOOD = 'c7f5ee68-02db-49b5-ae79-85445daa73bf';

  function liveItems(): BookingmoodCartValidateItem[] {
    return parseCartValidateResponse(structuredClone(LIVE_VALIDATE_FEES_TAX_BODY)).items;
  }

  it('itemizes the half-cent tax and totals: Rent, Cleaning Fee × 2 = $150, Bringing a pet? × 1 = $50, tax $81.70, total $941.70', () => {
    const items = liveItems();
    expect(items.map((entry) => entry.price?.tax)).toEqual([3695.5, 4474.5]);
    expect(items.map((entry) => entry.price?.total)).toEqual([42595.5, 51574.5]);

    const breakdown = buildCheckoutPriceBreakdown([BLACK_GUM, DOGWOOD], items);
    expect(breakdown).toEqual({
      itemized: true,
      lines: [
        { productId: BLACK_GUM, subtotalDollars: 264 },
        { productId: DOGWOOD, subtotalDollars: 396 },
      ],
      subtotalDollars: 660,
      feeLines: [
        { key: 'Cleaning Fee', label: 'Cleaning Fee', count: 2, dollars: 150 },
        { key: 'Bringing a pet?', label: 'Bringing a pet?', count: 1, dollars: 50 },
      ],
      taxDollars: 81.7,
      taxesAndFeesDollars: 0,
      totalDollars: 941.7,
    });
    // The cart total is the sum Bookingmood gave: 42595.5 + 51574.5 = 94170 cents.
    expect(breakdown.totalDollars * 100).toBe(94170);
    expect(formatCheckoutMoney(breakdown.taxDollars)).toBe('$81.70');
    expect(formatCheckoutMoney(breakdown.totalDollars)).toBe('$941.70');
    expect(breakdown.feeLines.map((fee) => formatCheckoutMoney(fee.dollars))).toEqual([
      '$150',
      '$50',
    ]);
  });

  it('a live cabin on its own itemizes too, with its half-cent tax kept as Bookingmood gave it', () => {
    const [withPet, withoutPet] = liveItems();
    const pet = buildCheckoutPriceBreakdown([BLACK_GUM], [withPet]);
    expect(pet.itemized).toBe(true);
    expect(pet.taxDollars).toBe(36.955);
    expect(pet.totalDollars).toBe(425.955);
    expect(formatCheckoutMoney(pet.totalDollars)).toBe('$425.96');

    const noPet = buildCheckoutPriceBreakdown([DOGWOOD], [withoutPet]);
    expect(noPet.itemized).toBe(true);
    expect(noPet.feeLines).toEqual([
      { key: 'Cleaning Fee', label: 'Cleaning Fee', count: 1, dollars: 75 },
    ]);
    expect(noPet.totalDollars).toBe(515.745);
  });

  it("falls back for the live cart when a cabin's rows do not add up to its total, even by half a cent", () => {
    const items = liveItems();
    items[1]!.price!.total = 51575;
    const breakdown = buildCheckoutPriceBreakdown([BLACK_GUM, DOGWOOD], items);
    expect(breakdown).toEqual({
      itemized: false,
      lines: [
        { productId: BLACK_GUM, subtotalDollars: 389 },
        { productId: DOGWOOD, subtotalDollars: 471 },
      ],
      subtotalDollars: 860,
      feeLines: [],
      taxDollars: 0,
      taxesAndFeesDollars: 81.705,
      totalDollars: 941.705,
    });
  });

  it("falls back when a live cabin's tax or total is NaN, infinite, missing or finer than half a cent", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, undefined, 3695.25, '3695.5']) {
      const items = liveItems();
      (items[0]!.price as { tax: unknown }).tax = bad;
      expect(buildCheckoutPriceBreakdown([BLACK_GUM, DOGWOOD], items).itemized).toBe(false);

      const totals = liveItems();
      (totals[0]!.price as { total: unknown }).total = bad;
      expect(buildCheckoutPriceBreakdown([BLACK_GUM, DOGWOOD], totals).itemized).toBe(false);
    }
  });
});

describe('displayed rows reconcile with the displayed total when Bookingmood returns half cents', () => {
  /** Parses a displayed amount such as "$3,281.72" back to cents, so the rows can be added as shown. */
  function shownCents(text: string): number {
    return Math.round(Number(text.replace(/[$,]/g, '')) * 100);
  }

  /**
   * 3 cabins × 7 nights at $132, cleaning $75 each, no pet, 9.5% tax. Per cabin: rent 92400 +
   * cleaning 7500 = subtotal 99900, tax 9490.5, total 109390.5. Cart: tax 28471.5 ($284.715),
   * total 328171.5 ($3,281.715). Before the half-cent fix the tax showed $284.71 (284.715 * 100 is
   * 28471.499999999996) and the total $3,281.72, so the rows summed to $3,281.71.
   */
  function sevenNightCabin(id: string): BookingmoodCartValidateItem {
    return item(
      id,
      [
        { ...RECORDED_RENT_LINE, quantity: 7 },
        {
          amount: 7500,
          fee_type: 'fee',
          item_type: 'fee',
          name: { default: 'Cleaning Fee' },
          quantity: 1,
        },
      ],
      { subtotal: 99900, tax: 9490.5, total: 109390.5 },
    );
  }

  it('3 cabins × 7 nights: Nightly subtotal $2,772 + Cleaning Fee × 3 $225 + Tax $284.72 = Total $3,281.72', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1', 'p2', 'p3'],
      [sevenNightCabin('item-1'), sevenNightCabin('item-2'), sevenNightCabin('item-3')],
    );
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.subtotalDollars).toBe(2772);
    expect(breakdown.feeLines).toEqual([
      { key: 'Cleaning Fee', label: 'Cleaning Fee', count: 3, dollars: 225 },
    ]);
    expect(breakdown.taxDollars).toBeCloseTo(284.715, 6);
    expect(breakdown.totalDollars).toBeCloseTo(3281.715, 6);

    const subtotal = formatCheckoutMoney(breakdown.subtotalDollars);
    const fees = breakdown.feeLines.map((fee) => formatCheckoutMoney(fee.dollars));
    const tax = formatCheckoutMoney(breakdown.taxDollars);
    const total = formatCheckoutMoney(breakdown.totalDollars);
    expect([subtotal, ...fees, tax, total]).toEqual(['$2,772', '$225', '$284.72', '$3,281.72']);
    expect(
      shownCents(subtotal) + fees.reduce((sum, fee) => sum + shownCents(fee), 0) + shownCents(tax),
    ).toBe(shownCents(total));
  });

  it('live two-cabin response: $660 + $150 + $50 + Tax $81.70 = Total $941.70 as displayed', () => {
    const items = parseCartValidateResponse(structuredClone(LIVE_VALIDATE_FEES_TAX_BODY)).items;
    const breakdown = buildCheckoutPriceBreakdown(
      ['936c1ff7-2900-410b-9ced-cc2cf6ec3b65', 'c7f5ee68-02db-49b5-ae79-85445daa73bf'],
      items,
    );
    expect(breakdown.itemized).toBe(true);
    const shown = [
      breakdown.subtotalDollars,
      ...breakdown.feeLines.map((fee) => fee.dollars),
      breakdown.taxDollars,
    ].map(formatCheckoutMoney);
    expect(shown).toEqual(['$660', '$150', '$50', '$81.70']);
    expect(formatCheckoutMoney(breakdown.totalDollars)).toBe('$941.70');
    expect(shown.reduce((sum, text) => sum + shownCents(text), 0)).toBe(
      shownCents(formatCheckoutMoney(breakdown.totalDollars)),
    );
  });
});
