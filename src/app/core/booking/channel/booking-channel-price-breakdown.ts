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
   * True only when every cart item's lines reconcile exactly, in cents:
   * rent + fees + `price.tax` === `price.total`. The card then shows rent, each fee, tax and total
   * as Bookingmood itemized them. False is the fallback (no lines, a line we do not recognise such
   * as a discount, or lines that do not add up): subtotal, one "Taxes & fees" row and total only.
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

/**
 * `amount` is the price of ONE unit and `quantity` the number of units (the nights for a rent
 * line). Recorded cart validate, Dec 7-9 2026: `{ amount: 13200, item_type: 'rent', quantity: 2 }`
 * with `subtotal` and `total` 26400. The Worker reads it the same way (`amount * quantity`).
 * Null when the line cannot be priced exactly (non-integer cents, a zero or negative quantity).
 */
function lineCents(line: BookingmoodCartPriceLine): number | null {
  const quantity = line.quantity ?? 1;
  if (!Number.isInteger(line.amount) || !Number.isInteger(quantity) || quantity <= 0) {
    return null;
  }
  const cents = line.amount * quantity;
  return Number.isSafeInteger(cents) ? cents : null;
}

function isRentLine(line: BookingmoodCartPriceLine): boolean {
  return line.item_type === 'rent';
}

/** Tax already arrives as `price.tax`; a tax line in `lines` is never added on top of it. */
function isTaxLine(line: BookingmoodCartPriceLine): boolean {
  return line.item_type === 'tax' || line.type === 'tax' || line.fee_type === 'tax';
}

/**
 * Item types a fee service is expected to arrive as. The live shape of a fee line has not been
 * recorded yet (rent is the only recorded line), so a line is a fee only when it belongs to a known
 * fee service id or carries one of these types. Everything else (a discount or coupon, a deposit,
 * an unknown type) is not guessed at: the card falls back.
 */
const FEE_ITEM_TYPES: readonly string[] = ['fee', 'service'];

function isFeeLine(line: BookingmoodCartPriceLine, feeServiceIds: ReadonlySet<string>): boolean {
  if (line.service_id && feeServiceIds.has(line.service_id)) {
    return true;
  }
  return line.item_type !== undefined && FEE_ITEM_TYPES.includes(line.item_type);
}

function lineLabel(line: BookingmoodCartPriceLine): string {
  const name = line.name?.default?.trim() || line.label?.trim();
  return name || 'Fee';
}

/**
 * `price.tax` and `price.total` in half cents. Bookingmood returns half cents: the live cart
 * validate of Dec 11 2026 (two cabins, cleaning on both, pet on one) had per-cabin tax 3695.5 and
 * 4474.5 and totals 42595.5 and 51574.5. Doubling gives integers, so the reconcile below is exact
 * for whole and half cents alike. Null (fail closed, so the card falls back) for NaN, infinities,
 * non-numbers and anything finer than half a cent.
 */
function halfCents(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const doubled = value * 2;
  return Number.isSafeInteger(doubled) ? doubled : null;
}

interface ItemizedItem {
  rentCents: number;
  tax: number;
  total: number;
  fees: { key: string; label: string; cents: number }[];
}

/**
 * Itemizes one item, or returns null when it cannot be done exactly: no rent line, a line that is
 * not rent, tax or a positive fee, a line that cannot be priced, or rent + fees + tax that is not
 * exactly `price.total`.
 */
function itemizeItem(
  item: BookingmoodCartValidateItem | undefined,
  feeServiceIds: ReadonlySet<string>,
): ItemizedItem | null {
  const price = item?.price;
  if (!price || !Array.isArray(price.lines) || !price.lines.some(isRentLine)) {
    return null;
  }
  const taxHalfCents = halfCents(price.tax);
  const totalHalfCents = halfCents(price.total);
  if (taxHalfCents === null || totalHalfCents === null) {
    return null;
  }
  let rentCents = 0;
  const fees: ItemizedItem['fees'] = [];
  for (const line of price.lines) {
    if (isTaxLine(line)) {
      continue;
    }
    const cents = lineCents(line);
    if (cents === null) {
      return null;
    }
    if (isRentLine(line)) {
      if (cents < 0) {
        return null;
      }
      rentCents += cents;
    } else if (isFeeLine(line, feeServiceIds) && cents > 0) {
      const label = lineLabel(line);
      fees.push({ key: line.service_id || label, label, cents });
    } else {
      return null;
    }
  }
  const feeCents = fees.reduce((sum, fee) => sum + fee.cents, 0);
  // Exact in half cents: every term is an integer number of half cents, so no floating-point drift.
  if (rentCents * 2 + feeCents * 2 + taxHalfCents !== totalHalfCents) {
    return null;
  }
  return { rentCents, tax: price.tax, total: price.total, fees };
}

/**
 * Builds the checkout summary from the cart validate items, in cart order (`items[i]` belongs to
 * `productIds[i]`). Every amount comes from Bookingmood in cents: rent and fee lines (amount ×
 * quantity), `price.tax` and `price.total`. Fees and tax are never computed here; the only
 * arithmetic is multiplying a line's unit amount by its quantity, adding the per-cabin amounts
 * together and converting cents to dollars.
 *
 * The itemized view is used only when EVERY item reconciles exactly (rent + fees + tax = total);
 * otherwise the whole cart gets the subtotal / "Taxes & fees" / total fallback, never a card whose
 * rows do not add up to its total. `feeServiceIds` are the booking-form services known to be fees.
 */
export function buildCheckoutPriceBreakdown(
  productIds: readonly string[],
  items: readonly (BookingmoodCartValidateItem | undefined)[],
  feeServiceIds: ReadonlySet<string> = new Set(),
): CheckoutPriceBreakdown {
  const itemized = productIds.map((_, index) => itemizeItem(items[index], feeServiceIds));
  const allItemized = productIds.length > 0 && itemized.every((entry) => entry !== null);

  let subtotalCents = 0;
  let totalCents = 0;
  let taxCents = 0;
  const fees = new Map<string, { label: string; count: number; cents: number }>();

  const lines = productIds.map((productId, index) => {
    const price = items[index]?.price;
    const lineTotal = price?.total ?? 0;
    totalCents += lineTotal;
    const entry = itemized[index];
    if (!allItemized || !entry) {
      const lineSubtotal = price?.subtotal && price.subtotal > 0 ? price.subtotal : lineTotal;
      subtotalCents += lineSubtotal;
      return { productId, subtotalDollars: lineSubtotal / 100 };
    }
    taxCents += entry.tax;
    subtotalCents += entry.rentCents;
    const seenHere = new Set<string>();
    for (const line of entry.fees) {
      const fee = fees.get(line.key) ?? { label: line.label, count: 0, cents: 0 };
      fee.cents += line.cents;
      if (!seenHere.has(line.key)) {
        fee.count += 1;
        seenHere.add(line.key);
      }
      fees.set(line.key, fee);
    }
    return { productId, subtotalDollars: entry.rentCents / 100 };
  });

  return {
    itemized: allItemized,
    lines,
    subtotalDollars: subtotalCents / 100,
    feeLines: allItemized
      ? [...fees.entries()].map(([key, fee]) => ({
          key,
          label: fee.label,
          count: fee.count,
          dollars: fee.cents / 100,
        }))
      : [],
    taxDollars: taxCents / 100,
    taxesAndFeesDollars: allItemized ? 0 : Math.max(0, totalCents - subtotalCents) / 100,
    totalDollars: totalCents / 100,
  };
}
