export const RC_POPOVER_VIEWPORT_MARGIN = 12;

/** Pixels to translate a popover up so it stays below the header and inside the viewport. */
export function shiftToFitPopoverInViewport(
  rect: Pick<DOMRect, 'top' | 'bottom'>,
  viewportHeight: number,
  headerOffset: number,
  margin = RC_POPOVER_VIEWPORT_MARGIN,
): number {
  let shift = 0;
  if (rect.bottom > viewportHeight - margin) {
    shift = rect.bottom - (viewportHeight - margin);
  }
  const topAfter = rect.top - shift;
  const minTop = headerOffset + margin;
  if (topAfter < minTop) {
    shift = rect.top - minTop;
  }
  return Math.max(0, shift);
}