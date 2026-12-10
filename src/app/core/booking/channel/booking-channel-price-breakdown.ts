import { BookingmoodCartPriceLine, BookingmoodCartValidateItem } from './bookingmood-channel.types';

/** One fee row of the checkout summary (for example "Cleaning fee" across six cabins). */
export interface CheckoutFeeLine {
  /** Bookingmood service id of the fee when the line carries one, else its label. */
  key: string;
  label: string;
  /** How many cart items carry this fee. */
  count: number;
  dollars: number;
}

/** Validated (cart validate) price breakdown for the checkout summary card, in dollars. */
export interface CheckoutPriceBreakdown {
  /**
   * True when every cart item came back with priced `lines` (a rent line, plus fee lines): the card
   * then shows rent, each fee, tax and total exactly as Bookingmood itemized them. False is the
   * fallback for a response without lines: subtotal, one "Taxes & fees" row and total only.
   */
  itemized: boolean;
  /** Per cabin: its rent when itemized, else its `price.subtotal` (or total when no subtotal). */
  lines: { productId: string; subtotalDollars: number }[];
  /** Itemized: sum of the rent lines (the nightly subtotal). Fallback: sum of the subtotals. */
  subtotalDollars: number;
  /** Itemized only: fee lines summed per fee, in Bookingmood's order. Empty in the fallback. */
  feeLines: CheckoutFeeLine[];
  /** Itemized only: sum of each item's `price.tax`. Zero in the fallback. */
  taxDollars: number;
  /** Fallback only: total minus subtotal, shown as one "Taxes & fees" row. Zero when itemized. */
  taxesAndFeesDollars: number;
  /** Sum of each item's `price.total`. */
  totalDollars: number;
}

function isRentLine(line: BookingmoodCartPriceLine): boolean {
  return line.item_type === 'rent';
}

/** Tax already arrives as `price.tax`; a tax line in `lines` must not be counted twice. */
function isTaxLine(line: BookingmoodCartPriceLine): boolean {
  return line.item_type === 'tax' || line.type === 'tax' || line.fee_type === 'tax';
}

function lineLabel(line: BookingmoodCartPriceLine): string {
  const name = line.name?.default?.trim() || line.label?.trim();
  return name || 'Fee';
}

function itemIsItemized(item: BookingmoodCartValidateItem | undefined): boolean {
  const lines = item?.price?.lines;
  return Array.isArray(lines) && lines.some(isRentLine);
}

/**
 * Builds the checkout summary from the cart validate items, in cart order (`items[i]` belongs to
 * `productIds[i]`). Every amount comes from Bookingmood in cents: rent and fee lines, `price.tax`
 * and `price.total`. Fees and tax are never computed here; the only arithmetic is adding the
 * per-cabin amounts together and converting cents to dollars.
 */
export function buildCheckoutPriceBreakdown(
  productIds: readonly string[],
  items: readonly (BookingmoodCartValidateItem | undefined)[],
): CheckoutPriceBreakdown {
  const itemized =
    productIds.length > 0 && productIds.every((_, index) => itemIsItemized(items[index]));

  let subtotalCents = 0;
  let totalCents = 0;
  let taxCents = 0;
  const fees = new Map<string, { label: string; count: number; cents: number }>();

  const lines = productIds.map((productId, index) => {
    const price = items[index]?.price;
    const lineTotal = price?.total ?? 0;
    totalCents += lineTotal;
    if (!itemized) {
      const lineSubtotal = price?.subtotal && price.subtotal > 0 ? price.subtotal : lineTotal;
      subtotalCents += lineSubtotal;
      return { productId, subtotalDollars: lineSubtotal / 100 };
    }
    taxCents += price?.tax ?? 0;
    let rentCents = 0;
    const seenHere = new Set<string>();
    for (const line of price?.lines ?? []) {
      if (isRentLine(line)) {
        rentCents += line.amount;
        continue;
      }
      if (isTaxLine(line)) {
        continue;
      }
      const label = lineLabel(line);
      const key = line.service_id || label;
      const fee = fees.get(key) ?? { label, count: 0, cents: 0 };
      fee.cents += line.amount;
      if (!seenHere.has(key)) {
        fee.count += 1;
        seenHere.add(key);
      }
      fees.set(key, fee);
    }
    subtotalCents += rentCents;
    return { productId, subtotalDollars: rentCents / 100 };
  });

  return {
    itemized,
    lines,
    subtotalDollars: subtotalCents / 100,
    feeLines: [...fees.entries()].map(([key, fee]) => ({
      key,
      label: fee.label,
      count: fee.count,
      dollars: fee.cents / 100,
    })),
    taxDollars: taxCents / 100,
    taxesAndFeesDollars: itemized ? 0 : Math.max(0, totalCents - subtotalCents) / 100,
    totalDollars: totalCents / 100,
  };
}
