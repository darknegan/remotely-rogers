import { describe, expect, it } from 'vitest';

import { RC_POPOVER_VIEWPORT_MARGIN, shiftToFitPopoverInViewport } from './range-calendar-viewport';

describe('shiftToFitPopoverInViewport', () => {
  const header = 78;
  const margin = RC_POPOVER_VIEWPORT_MARGIN;
  const vh = 900;

  it('returns 0 when the popover already fits', () => {
    expect(shiftToFitPopoverInViewport({ top: 200, bottom: 800 }, vh, header)).toBe(0);
  });

  it('shifts up when the bottom overflows the viewport', () => {
    expect(shiftToFitPopoverInViewport({ top: 400, bottom: 950 }, vh, header, margin)).toBe(
      950 - (vh - margin),
    );
  });

  it('does not shift above the sticky header band', () => {
    const top = header + margin;
    expect(shiftToFitPopoverInViewport({ top, bottom: 950 }, vh, header, margin)).toBe(0);
    const tall = { top: 120, bottom: 980 };
    const shift = shiftToFitPopoverInViewport(tall, vh, header, margin);
    expect(tall.top - shift).toBeGreaterThanOrEqual(header + margin);
  });
});