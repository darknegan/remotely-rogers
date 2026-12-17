/**
 * Live `POST …/channels/b36240bc-…/cart/validate` response, Dec 11 2026, copied unchanged from the
 * one approved price check (nothing was booked). Two cabins: Black Gum Getaway for 2 nights with the
 * "Bringing a pet?" checkbox ticked, and Dogwood Den for 3 nights without it. Cleaning ($75) is on
 * both cabins, the pet fee ($50) only on the first, and tax is 9.5% of rent + cleaning + pet.
 * `price.tax` and `price.total` are in HALF cents (3695.5, 42595.5, 4474.5, 51574.5). The fee lines
 * carry no `service_id`; they are recognised by `item_type: 'fee'`. The response holds no ids or
 * tokens beyond the cart item ids `item-1` / `item-2`.
 */
export const LIVE_VALIDATE_FEES_TAX_BODY = {
  items: [
    {
      availabilityMatch: true,
      id: 'item-1',
      occupancyMatch: true,
      price: {
        currency: 'USD',
        deposit: 0,
        lines: [
          {
            amount: 13200,
            fee_type: 'fee',
            item_type: 'rent',
            name: {
              default: 'Rent',
            },
            quantity: 2,
          },
          {
            amount: 7500,
            fee_type: 'fee',
            item_type: 'fee',
            name: {
              default: 'Cleaning Fee',
            },
            quantity: 1,
          },
          {
            amount: 5000,
            fee_type: 'fee',
            item_type: 'fee',
            name: {
              default: 'Bringing a pet?',
            },
            quantity: 1,
          },
        ],
        subtotal: 38900,
        tax: 3695.5,
        total: 42595.5,
      },
      valid: true,
    },
    {
      availabilityMatch: true,
      id: 'item-2',
      occupancyMatch: true,
      price: {
        currency: 'USD',
        deposit: 0,
        lines: [
          {
            amount: 13200,
            fee_type: 'fee',
            item_type: 'rent',
            name: {
              default: 'Rent',
            },
            quantity: 3,
          },
          {
            amount: 7500,
            fee_type: 'fee',
            item_type: 'fee',
            name: {
              default: 'Cleaning Fee',
            },
            quantity: 1,
          },
        ],
        subtotal: 47100,
        tax: 4474.5,
        total: 51574.5,
      },
      valid: true,
    },
  ],
  valid: true,
} as const;
