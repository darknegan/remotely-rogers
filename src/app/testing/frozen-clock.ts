import { afterAll, beforeAll, vi } from 'vitest';

/**
 * Sunday Dec 6 2026, 10:00 local: before every date the December 2026 booking specs use (the
 * earliest is Dec 7), and the instant other specs already freeze at.
 */
export const FROZEN_BEFORE_DEC_2026_STAYS = new Date(2026, 11, 6, 10);

/**
 * Freezes `Date` (not timers, promises or `requestAnimationFrame`) for every test of the spec file
 * that calls it, then restores the real clock. Booking code refuses stays that start "in the past",
 * so specs built on fixed December 2026 dates would fail once those dates pass; with the clock
 * frozen they behave the same on any day. Call it at the top level of the spec file.
 *
 * Caveat: the freeze is not stacked. `vi.useRealTimers()` always goes back to the REAL clock, not
 * to the frozen Dec 6, even when it only undoes a later `vi.useFakeTimers()`. So a spec in a frozen
 * file that calls `vi.useFakeTimers()` and then `vi.useRealTimers()` (for example to fake timers in
 * one test) silently loses the freeze, and every later test in that file runs on today's date.
 *
 * To re-freeze after `vi.useRealTimers()`, set the frozen instant again:
 *   vi.useFakeTimers({ toFake: ['Date'], now: FROZEN_BEFORE_DEC_2026_STAYS });
 * or, if timers are still faked and only the date must be restored, `vi.setSystemTime(...)` with
 * that instant. Prefer restoring timers in an `afterEach` that then re-freezes this way.
 */
export function useFrozenClock(now: Date = FROZEN_BEFORE_DEC_2026_STAYS): void {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'], now });
  });
  afterAll(() => {
    vi.useRealTimers();
  });
}
