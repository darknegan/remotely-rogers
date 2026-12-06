import { describe, expect, it } from 'vitest';

import { buildCartKey } from './booking-channel-cart-key';
import { BookingmoodCartItemRequest } from './bookingmood-channel.types';

function item(overrides: Partial<BookingmoodCartItemRequest> = {}): BookingmoodCartItemRequest {
  return {
    id: 'item-1',
    product_id: 'p-1',
    interval: { start: '2026-12-07', end: '2026-12-10' },
    occupancy: { g: 2 },
    form_values: { name: 'Pat Guest', email: 'pat@example.com', phone: '555-0100' },
    ...overrides,
  };
}

describe('buildCartKey', () => {
  it('is stable for the same cart', () => {
    expect(buildCartKey([item()])).toBe(buildCartKey([item()]));
  });

  it('ignores key order and surrounding whitespace in form values', () => {
    const reordered = item({
      form_values: { phone: '555-0100 ', email: ' pat@example.com', name: 'Pat Guest' },
    });
    expect(buildCartKey([reordered])).toBe(buildCartKey([item()]));
  });

  it.each([
    ['name', { name: 'Someone Else' }],
    ['email', { email: 'other@example.com' }],
    ['phone', { phone: '555-9999' }],
  ])('changes when the guest %s changes', (_label, change) => {
    const changed = item({ form_values: { ...item().form_values, ...change } });
    expect(buildCartKey([changed])).not.toBe(buildCartKey([item()]));
  });

  it('changes with product, dates or occupancy', () => {
    const base = buildCartKey([item()]);
    expect(buildCartKey([item({ product_id: 'p-2' })])).not.toBe(base);
    expect(buildCartKey([item({ interval: { start: '2026-12-08', end: '2026-12-10' } })])).not.toBe(
      base,
    );
    expect(buildCartKey([item({ occupancy: { g: 1 } })])).not.toBe(base);
  });

  it('does not contain guest details in clear text (it is persisted)', () => {
    const key = buildCartKey([item()]);
    expect(key).not.toContain('Pat');
    expect(key).not.toContain('pat@example.com');
    expect(key).not.toContain('555');
  });
});
