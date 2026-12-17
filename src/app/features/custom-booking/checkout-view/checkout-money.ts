const WHOLE = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const CENTS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Largest gap, in half cents, between `dollars * 200` and the integer it should be for an amount
 * that is a whole number of half cents. Floating-point error is far smaller (about 1e-10 at
 * $3,000); amounts that are not half cents, such as a third of a cent, are further away.
 */
const HALF_CENT_EPSILON = 1e-6;

/**
 * Rounds a dollar amount to whole cents; an exact half cent rounds up. Bookingmood amounts are
 * whole or half cents. `dollars * 100` can land just below an exact half cent in floating point
 * (284.715 * 100 is 28471.499999999996), so `Math.round(dollars * 100)` rounded the tax down while
 * the total rounded up. Doubling first (`dollars * 200`) stays within float error of the integer
 * half-cent count, and `Math.round` recovers it exactly. An amount that is not a whole number of
 * half cents keeps plain rounding to the nearest cent.
 */
export function roundCheckoutDollarsToCents(dollars: number): number {
  const scaled = dollars * 200;
  const halfCents = Math.round(scaled);
  if (!Number.isFinite(scaled) || Math.abs(scaled - halfCents) > HALF_CENT_EPSILON) {
    return Math.round(dollars * 100) / 100;
  }
  if (halfCents % 2 === 0) {
    return halfCents / 2 / 100;
  }
  // Odd half-cent count: exactly half a cent. Round away from zero (up for prices).
  return (halfCents > 0 ? halfCents + 1 : halfCents - 1) / 2 / 100;
}

/** `$132` for whole dollars, `$21.12` otherwise (never `$21.1`). Half cents round up. */
export function formatCheckoutMoney(dollars: number): string {
  const rounded = roundCheckoutDollarsToCents(dollars);
  return Number.isInteger(rounded) ? WHOLE.format(rounded) : CENTS.format(rounded);
}
