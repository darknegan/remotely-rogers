import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { CabinAvailability, DayStatus } from '../../models/booking.models';
import { BookingApiService } from '../../services/booking-api.service';
import { eachNight, formatDateRangeLabel, parseDateKey, toDateKey } from '../../utils/date-utils';
import { BOOKINGMOOD_PRODUCT_IDS } from '../bookingmood-products';
import { BookingChannelStateService } from './booking-channel-state.service';

const P1 = BOOKINGMOOD_PRODUCT_IDS[1]!;
const P2 = BOOKINGMOOD_PRODUCT_IDS[2]!;
const P3 = BOOKINGMOOD_PRODUCT_IDS[3]!;

/** A Worker row with the given open nights, optionally a per-arrival minimum stay. */
function row(
  cabinId: number,
  from: string,
  to: string,
  extra: Partial<CabinAvailability> = {},
): CabinAvailability {
  const days: Record<string, DayStatus> = {};
  for (const night of eachNight(parseDateKey(from), parseDateKey(to))) {
    days[toDateKey(night)] = 'available';
  }
  return {
    cabinId,
    nightlyRate: 120,
    totalPrice: 360,
    currency: 'USD',
    available: true,
    days,
    dayRates: {},
    cleaningFee: 0,
    ...extra,
  };
}

describe('BookingChannelStateService with cabins on different stays', () => {
  let state: BookingChannelStateService;
  let fetchAvailability: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Nothing may leave the process: cart validate gets a stubbed refusal.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify({ error: 'stubbed in spec' }), { status: 403 }),
      ),
    );
    // The Worker answers a shared-range request with only that window's nights, like the real one.
    fetchAvailability = vi.fn((params: { arrival: string; departure: string }) =>
      of({
        cabins: [1, 2, 3].map((id) => row(id, params.arrival, params.departure)),
        bookingEnabled: true,
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability,
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    state = TestBed.inject(BookingChannelStateService);
    state.calendarMonth.set(new Date(2026, 11, 1));
    // The calendar window the page loaded: the whole month, all open.
    state.workerQuotesByCabinId.set({
      1: row(1, '2026-12-01', '2027-01-01'),
      2: row(2, '2026-12-01', '2027-01-01'),
      3: row(3, '2026-12-01', '2027-01-01'),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function pickMixedStays(): void {
    // Cabin 1 is the shared range (Dec 10-14); cabin 2 stays later (Dec 16-18).
    state.selectedProductIds.set([P1, P2]);
    state.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-14'), {
      [P1]: { checkIn: parseDateKey('2026-12-10'), checkOut: parseDateKey('2026-12-14') },
      [P2]: { checkIn: parseDateKey('2026-12-16'), checkOut: parseDateKey('2026-12-18') },
    });
    fetchAvailability.mockClear();
  }

  describe('shared-range quote', () => {
    it('is not requested when stays differ', () => {
      pickMixedStays();

      state.refreshWorkerQuotes();

      expect(fetchAvailability).not.toHaveBeenCalled();
      expect(state.quoteLoading()).toBe(false);
      expect(state.workerQuotesByProduct()).toEqual({});
    });

    it('is not requested when the dates are set before any cabin is selected (the first sync)', () => {
      // syncChannelFromGroupBooking sets the dates first and the cabins after.
      expect(state.selectedProductIds()).toEqual([]);

      state.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-14'), {
        [P1]: { checkIn: parseDateKey('2026-12-10'), checkOut: parseDateKey('2026-12-14') },
        [P2]: { checkIn: parseDateKey('2026-12-16'), checkOut: parseDateKey('2026-12-18') },
      });
      state.selectedProductIds.set([P1, P2]);

      expect(fetchAvailability).not.toHaveBeenCalled();
      // Cabin 2's calendar still has its December nights, so a later toggle finds no false conflict.
      expect(state.workerQuotesByCabinId()[2]!.days['2026-12-17']).toBe('available');
      state.toggleProductSelection(P3);
      expect(state.rangeConflictError()).toBeNull();
    });

    it("leaves every cabin's calendar days alone, so toggling a cabin raises no false conflict", () => {
      pickMixedStays();

      state.toggleProductSelection(P3);

      expect(fetchAvailability).not.toHaveBeenCalled();
      expect(state.workerQuotesByCabinId()[2]!.days['2026-12-17']).toBe('available');
      expect(state.rangeConflictError()).toBeNull();
    });

    it('is still requested for the usual one-range booking', () => {
      state.selectedProductIds.set([P1, P2]);
      state.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-14'));

      expect(fetchAvailability).toHaveBeenCalledTimes(1);
      expect(fetchAvailability.mock.calls[0]![0]).toMatchObject({
        arrival: '2026-12-10',
        departure: '2026-12-14',
      });
    });
  });

  describe('minimum stay', () => {
    it('holds each cabin to the rule for its own check-in', () => {
      // Quote-level minimums are the rule for the window's first arrival (3 nights); cabin 2 checks
      // in later, where the night rule is 2.
      state.workerQuotesByCabinId.set({
        1: row(1, '2026-12-01', '2027-01-01', {
          minNights: 3,
          dayRates: { '2026-12-10': { price: 120, minStay: 3 } },
        }),
        2: row(2, '2026-12-01', '2027-01-01', {
          minNights: 3,
          dayRates: { '2026-12-16': { price: 120, minStay: 2 } },
        }),
      });
      state.selectedProductIds.set([P1, P2]);
      state.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-13'), {
        [P1]: { checkIn: parseDateKey('2026-12-10'), checkOut: parseDateKey('2026-12-13') },
        [P2]: { checkIn: parseDateKey('2026-12-16'), checkOut: parseDateKey('2026-12-18') },
      });

      expect(state.minStayError()).toBeNull();
    });

    it('still flags a cabin that is short for its own check-in', () => {
      state.workerQuotesByCabinId.set({
        1: row(1, '2026-12-01', '2027-01-01', { minNights: 2 }),
        2: row(2, '2026-12-01', '2027-01-01', {
          minNights: 2,
          dayRates: { '2026-12-16': { price: 120, minStay: 4 } },
        }),
      });
      state.selectedProductIds.set([P1, P2]);
      state.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-12'), {
        [P1]: { checkIn: parseDateKey('2026-12-10'), checkOut: parseDateKey('2026-12-12') },
        [P2]: { checkIn: parseDateKey('2026-12-16'), checkOut: parseDateKey('2026-12-18') },
      });

      expect(state.minStayError()).toBe('Minimum stay is 4 nights.');
    });

    it('uses the rule for the shared check-in, not the quote-level one, for a single range', () => {
      state.selectedProductIds.set([P1]);
      state.setDates(parseDateKey('2026-12-10'), parseDateKey('2026-12-12'));
      // The quote the Worker returned for that window (set after, as setDates requests a fresh one).
      state.workerQuotesByCabinId.set({
        1: row(1, '2026-12-01', '2027-01-01', {
          minNights: 4,
          dayRates: { '2026-12-10': { price: 120, minStay: 2 } },
        }),
      });

      expect(state.effectiveMinNights()).toBe(2);
      expect(state.minStayError()).toBeNull();
    });
  });

  describe('range labels', () => {
    const stays = {
      [P1]: { checkIn: parseDateKey('2026-12-10'), checkOut: parseDateKey('2026-12-14') },
      [P2]: { checkIn: parseDateKey('2026-12-16'), checkOut: parseDateKey('2026-12-18') },
    };
    const pick = () => {
      state.selectedProductIds.set([P1, P2]);
      state.setDates(stays[P1].checkIn, stays[P1].checkOut, { [P2]: stays[P2] });
    };

    it("names every cabin's range and night count while stays differ", () => {
      pick();
      const first = formatDateRangeLabel(stays[P1].checkIn, stays[P1].checkOut);
      const second = formatDateRangeLabel(stays[P2].checkIn, stays[P2].checkOut);

      expect(state.sharedRangeLabel()).toBe(`${first} · ${second}`);
      expect(state.summaryNightsLabel()).toBe('2–4 nights');
    });

    it('moves the shared range to a remaining cabin when the cabin that owned it is dropped', () => {
      pick();

      state.toggleProductSelection(P1);

      expect(state.selectedProductIds()).toEqual([P2]);
      expect(state.checkIn()).toEqual(stays[P2].checkIn);
      expect(state.checkOut()).toEqual(stays[P2].checkOut);
      expect(state.productStays()).toEqual({});
      expect(state.sharedRangeLabel()).toBe(
        formatDateRangeLabel(stays[P2].checkIn, stays[P2].checkOut),
      );
      expect(state.summaryNightsLabel()).toBe('2 nights');
    });

    it("forgets the dropped cabin's own stay and keeps the others as they were", () => {
      pick();

      state.toggleProductSelection(P2);

      expect(state.productStays()).toEqual({});
      expect(state.checkIn()).toEqual(stays[P1].checkIn);
      expect(state.checkOut()).toEqual(stays[P1].checkOut);
      expect(state.sharedRangeLabel()).toBe(
        formatDateRangeLabel(stays[P1].checkIn, stays[P1].checkOut),
      );
    });

    it('keeps differing cabins on their own stays when a third is dropped', () => {
      state.selectedProductIds.set([P1, P2, P3]);
      state.setDates(stays[P1].checkIn, stays[P1].checkOut, { [P2]: stays[P2] });

      state.toggleProductSelection(P3);

      expect(state.stayFor(P1)).toEqual(stays[P1]);
      expect(state.stayFor(P2)).toEqual(stays[P2]);
    });
  });
});
