/** Recorded Bookingmood public channel responses (Dec 4 2026, channel b36240bc-…). */

export const RECORDED_BM400_MISSING_COUPON_CODES_BODY = {
  code: 'BM400',
  details:
    '✖ Invalid input: expected array, received undefined\n  → at coupon_codes',
  hint: null,
  message: "The request doesn't match the endpoint's schema",
} as const;

const RECORDED_RENT_LINE = {
  amount: 13200,
  fee_type: 'fee',
  item_type: 'rent',
  name: { default: 'Rent' },
  quantity: 1,
} as const;

const RECORDED_CABIN_PRICE = {
  currency: 'USD',
  deposit: 0,
  lines: [RECORDED_RENT_LINE],
  subtotal: 13200,
  tax: 0,
  total: 13200,
} as const;

/** `POST …/cart/validate` with `coupon_codes: []` but `occupancy: {}` on each item. */
export const RECORDED_VALIDATE_EMPTY_OCCUPANCY_BODY = {
  items: [
    {
      availabilityMatch: true,
      id: 'item-1',
      occupancyMatch: false,
      price: RECORDED_CABIN_PRICE,
      valid: false,
    },
    {
      availabilityMatch: true,
      id: 'item-2',
      occupancyMatch: false,
      price: RECORDED_CABIN_PRICE,
      valid: false,
    },
  ],
  valid: false,
} as const;

/** Black Gum + Dogwood, Dec 7–8 2026, one guest per cabin. */
export const RECORDED_VALIDATE_SUCCESS_BODY = {
  items: [
    {
      availabilityMatch: true,
      id: 'item-1',
      occupancyMatch: true,
      price: RECORDED_CABIN_PRICE,
      valid: true,
    },
    {
      availabilityMatch: true,
      id: 'item-2',
      occupancyMatch: true,
      price: RECORDED_CABIN_PRICE,
      valid: true,
    },
  ],
  valid: true,
} as const;