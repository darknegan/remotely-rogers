import { describe, expect, it } from 'vitest';

import { buildCheckoutPriceBreakdown } from './booking-channel-price-breakdown';
import { BookingmoodCartPriceLine, BookingmoodCartValidateItem } from './bookingmood-channel.types';

const CLEANING_ID = 'svc-cleaning-mock';
const PET_ID = 'svc-pet-mock';

const rent = (amount: number): BookingmoodCartPriceLine => ({
  amount,
  fee_type: 'fee',
  item_type: 'rent',
  name: { default: 'Rent' },
  quantity: 1,
});
const cleaning: BookingmoodCartPriceLine = {
  amount: 7500,
  fee_type: 'fee',
  item_type: 'service',
  name: { default: 'Cleaning fee' },
  quantity: 1,
  service_id: CLEANING_ID,
};
const pet: BookingmoodCartPriceLine = {
  amount: 5000,
  fee_type: 'fee',
  item_type: 'service',
  name: { default: 'Pet fee' },
  quantity: 1,
  service_id: PET_ID,
};

/**
 * Mocked Bookingmood validate item. The tax and total are written out as Bookingmood would return
 * them (9.5% of rent + fees, rounded by Bookingmood); the breakdown must only echo them.
 */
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

describe('buildCheckoutPriceBreakdown', () => {
  it('shows rent, cleaning, pet, tax and total for one cabin exactly as Bookingmood itemized them', () => {
    // Rent $264 + cleaning $75 + pet $50 = $389; tax 9.5% = $36.96 (Bookingmood's rounding); total $425.96.
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [item('item-1', [rent(26400), cleaning, pet], { subtotal: 38900, tax: 3696, total: 42596 })],
    );
    expect(breakdown).toEqual({
      itemized: true,
      lines: [{ productId: 'p1', subtotalDollars: 264 }],
      subtotalDollars: 264,
      feeLines: [
        { key: CLEANING_ID, label: 'Cleaning fee', count: 1, dollars: 75 },
        { key: PET_ID, label: 'Pet fee', count: 1, dollars: 50 },
      ],
      taxDollars: 36.96,
      taxesAndFeesDollars: 0,
      totalDollars: 425.96,
    });
  });

  it('never computes tax: a tax that is not 9.5% is still shown as Bookingmood sent it', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [item('item-1', [rent(10000), cleaning], { subtotal: 17500, tax: 1, total: 17501 })],
    );
    expect(breakdown.taxDollars).toBe(0.01);
    expect(breakdown.totalDollars).toBe(175.01);
  });

  it('six cabins with a pet in two: cleaning × 6, pet × 2, tax and total summed from each item', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    const items = ids.map((_, index) => {
      const withPet = index === 1 || index === 4;
      const lines = withPet ? [rent(14000), cleaning, pet] : [rent(14000), cleaning];
      const subtotal = withPet ? 26500 : 21500;
      const tax = withPet ? 2518 : 2043;
      return item(`item-${index + 1}`, lines, { subtotal, tax, total: subtotal + tax });
    });
    const breakdown = buildCheckoutPriceBreakdown(ids, items);
    expect(breakdown.itemized).toBe(true);
    expect(breakdown.lines.map((line) => line.subtotalDollars)).toEqual([
      140, 140, 140, 140, 140, 140,
    ]);
    expect(breakdown.subtotalDollars).toBe(840);
    expect(breakdown.feeLines).toEqual([
      { key: CLEANING_ID, label: 'Cleaning fee', count: 6, dollars: 450 },
      { key: PET_ID, label: 'Pet fee', count: 2, dollars: 100 },
    ]);
    expect(breakdown.taxDollars).toBe((2043 * 4 + 2518 * 2) / 100);
    expect(breakdown.totalDollars).toBe((23543 * 4 + 29018 * 2) / 100);
  });

  it('does not count a tax line twice (tax comes from price.tax)', () => {
    const taxLine: BookingmoodCartPriceLine = {
      amount: 999,
      item_type: 'tax',
      name: { default: 'Lodging tax' },
    };
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1'],
      [
        item('item-1', [rent(10000), cleaning, taxLine], {
          subtotal: 17500,
          tax: 1663,
          total: 19163,
        }),
      ],
    );
    expect(breakdown.feeLines.map((fee) => fee.label)).toEqual(['Cleaning fee']);
    expect(breakdown.taxDollars).toBe(16.63);
  });

  it('groups fee lines without a service id by their label, using the legacy label field too', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1', 'p2'],
      [
        item(
          'item-1',
          [rent(10000), { amount: 7500, item_type: 'service', label: 'Cleaning fee' }],
          {
            subtotal: 17500,
            tax: 0,
            total: 17500,
          },
        ),
        item(
          'item-2',
          [rent(10000), { amount: 7500, item_type: 'service', name: { default: 'Cleaning fee' } }],
          {
            subtotal: 17500,
            tax: 0,
            total: 17500,
          },
        ),
      ],
    );
    expect(breakdown.feeLines).toEqual([
      { key: 'Cleaning fee', label: 'Cleaning fee', count: 2, dollars: 150 },
    ]);
  });

  it('falls back to subtotal, one taxes-and-fees figure and total when lines are empty', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1', 'p2'],
      [
        item('item-1', [], { subtotal: 14700, tax: 1029, total: 15729 }),
        item('item-2', [], { subtotal: 15500, tax: 1085, total: 16585 }),
      ],
    );
    expect(breakdown).toEqual({
      itemized: false,
      lines: [
        { productId: 'p1', subtotalDollars: 147 },
        { productId: 'p2', subtotalDollars: 155 },
      ],
      subtotalDollars: 302,
      feeLines: [],
      taxDollars: 0,
      taxesAndFeesDollars: 21.14,
      totalDollars: 323.14,
    });
  });

  it('falls back for the whole cart when any cabin has no lines (no half-itemized card)', () => {
    const breakdown = buildCheckoutPriceBreakdown(
      ['p1', 'p2'],
      [
        item('item-1', [rent(10000), cleaning], { subtotal: 17500, tax: 1663, total: 19163 }),
        { ...item('item-2', [], { subtotal: 17500, tax: 1663, total: 19163 }), price: undefined },
      ],
    );
    expect(breakdown.itemized).toBe(false);
    expect(breakdown.feeLines).toEqual([]);
    expect(breakdown.totalDollars).toBe(191.63);
  });

  it('falls back when lines carry no rent line (missing lines field included)', () => {
    const noLines = item('item-1', [], { subtotal: 13200, tax: 0, total: 13200 });
    delete noLines.price!.lines;
    expect(buildCheckoutPriceBreakdown(['p1'], [noLines]).itemized).toBe(false);
    expect(
      buildCheckoutPriceBreakdown(
        ['p1'],
        [item('item-1', [cleaning], { subtotal: 7500, tax: 0, total: 7500 })],
      ).itemized,
    ).toBe(false);
  });
});
