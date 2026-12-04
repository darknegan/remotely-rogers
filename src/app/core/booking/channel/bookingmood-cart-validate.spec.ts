import { describe, expect, it } from 'vitest';

import { coerceCartValidateRows } from './bookingmood-cart-validate';

describe('coerceCartValidateRows (channel client)', () => {
  it('returns a bare array unchanged', () => {
    const rows = [{ id: 'item-1', valid: true }];
    expect(coerceCartValidateRows(rows)).toEqual(rows);
  });

  it('unwraps an items envelope', () => {
    const rows = coerceCartValidateRows({
      valid: true,
      items: [{ id: 'item-1', valid: true }],
    });
    expect(rows).toHaveLength(1);
    expect((rows[0] as { id: string }).id).toBe('item-1');
  });
});