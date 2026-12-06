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

/** `$132` for whole dollars, `$21.12` otherwise (never `$21.1`). */
export function formatCheckoutMoney(dollars: number): string {
  const rounded = Math.round(dollars * 100) / 100;
  return Number.isInteger(rounded) ? WHOLE.format(rounded) : CENTS.format(rounded);
}
