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

/**
 * The validate item recorded for a TWO-night stay (Dec 7-9 2026, black gum, read-only
 * `/cart-validate`, captured Nov 27 2026): `amount` is the price of one night and `quantity` is the
 * number of nights, so the rent is 13200 × 2 = 26400 = `subtotal` = `total`. A copy of
 * `responseBody[0]` of `workers/booking-calendar/src/fixtures/bookingmood-cart-validate-dec-2026-raw.json`;
 * the Worker suite fails if the two drift apart.
 */
export const RECORDED_VALIDATE_TWO_NIGHT_ITEM = {
  availabilityMatch: true,
  id: 'quote-1',
  occupancyMatch: true,
  price: {
    currency: 'USD',
    deposit: 0,
    lines: [
      {
        amount: 13200,
        fee_type: 'fee',
        item_type: 'rent',
        name: { default: 'Rent' },
        quantity: 2,
      },
    ],
    subtotal: 26400,
    tax: 0,
    total: 26400,
  },
  valid: true,
} as const;
