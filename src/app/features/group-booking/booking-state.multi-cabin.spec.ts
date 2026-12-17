import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject, of } from 'rxjs';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { BookingApiService } from '../../core/services/booking-api.service';
import { CabinAvailability } from '../../core/models/booking.models';
import { eachNight, parseDateKey, toDateKey } from '../../core/utils/date-utils';
import { BookingStateService } from './booking-state.service';
import { useFrozenClock } from '../../testing/frozen-clock';

/** Days the fake Worker reports as booked, per cabin. */
type Booked = Record<number, string[]>;

/** Like the real Worker: only the nights inside the requested [arrival, departure) window. */
function windowQuote(
  cabinId: number,
  arrival: string,
  departure: string,
  booked: string[] = [],
  extra: Partial<CabinAvailability> = {},
): CabinAvailability {
  const days: CabinAvailability['days'] = {};
  for (const night of eachNight(parseDateKey(arrival), parseDateKey(departure))) {
    const key = toDateKey(night);
    days[key] = booked.includes(key) ? 'booked' : 'available';
  }
  return {
    cabinId,
    nightlyRate: 120,
    totalPrice: 0,
    currency: 'USD',
    // Whole-window flag, as the Worker reports it: false if any night in the window is taken.
    available: Object.values(days).every((status) => status === 'available'),
    days,
    dayRates: {},
    cleaningFee: 0,
    minNights: 1,
    availabilityState: 'ok',
    bookingUrl: `https://example.com/cabins/${cabinId}`,
    ...extra,
  };
}

// These specs use fixed December 2026 dates, and booking code treats days before "today" as past:
// freeze the clock before them so the specs do not expire (see testing/frozen-clock.ts).
useFrozenClock();

describe('BookingStateService with several cabins on different dates', () => {
  let service: BookingStateService;
  let fetchAvailability: ReturnType<typeof vi.fn>;
  let booked: Booked;
  /** Extra Worker fields per cabin on the revalidation response (min stay by arrival). */
  let quoteExtras: Record<number, Partial<CabinAvailability>>;

  const click = (cabinId: number, key: string) => service.selectCell(cabinId, parseDateKey(key));
  const stay = (cabinId: number) => {
    const selection = service.getCabinSelection(cabinId);
    return selection ? `${toDateKey(selection.arrival)}→${toDateKey(selection.departure)}` : null;
  };

  /** The cart keeps per-cabin guest counts that add up to the party size. */
  const twoGuestsPerCabin = (...cabinIds: number[]) => {
    service.cabinGuestCounts.set(Object.fromEntries(cabinIds.map((id) => [id, 2])));
    service.guestCount.set(cabinIds.length * 2);
  };

  beforeEach(() => {
    booked = {};
    quoteExtras = {};
    fetchAvailability = vi.fn((params: { arrival: string; departure: string }) =>
      of({
        cabins: CABIN_CONFIG.cabins.map((cabin) =>
          windowQuote(
            cabin.id,
            params.arrival,
            params.departure,
            booked[cabin.id],
            quoteExtras[cabin.id],
          ),
        ),
        bookingEnabled: true,
      }),
    );
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability,
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
            resetCheckoutIdempotencyKey: vi.fn(),
          },
        },
      ],
    });
    service = TestBed.inject(BookingStateService);
    // The grid has the whole month loaded while the guest picks stays.
    service.availabilityMap.set(
      Object.fromEntries(
        CABIN_CONFIG.cabins.map((cabin) => [
          cabin.id,
          windowQuote(cabin.id, '2026-12-01', '2027-01-01'),
        ]),
      ),
    );
    fetchAvailability.mockClear();
  });

  afterEach(() => sessionStorage.clear());

  // Cabin ids 1, 2 and 3 exist in the shipped catalogue.
  it('adding a stay for another cabin never changes the stays already picked (cell clicks)', () => {
    click(2, '2026-12-10');
    click(2, '2026-12-14');
    expect(stay(2)).toBe('2026-12-10→2026-12-14');

    click(1, '2026-12-12');
    click(1, '2026-12-15');
    click(3, '2026-12-11');

    expect(stay(2)).toBe('2026-12-10→2026-12-14');
    expect(stay(1)).toBe('2026-12-12→2026-12-15');
    expect(stay(3)).toBe('2026-12-11→2026-12-12');
  });

  it('review: keeps every cabin when the stays have different night counts', () => {
    click(1, '2026-12-10');
    click(1, '2026-12-14'); // 4 nights
    click(2, '2026-12-11');
    click(2, '2026-12-13'); // 2 nights
    click(3, '2026-12-12');
    click(3, '2026-12-17'); // 5 nights
    expect(service.cartItems().map((item) => item.nights)).toEqual([4, 2, 5]);
    twoGuestsPerCabin(1, 2, 3);

    const done = vi.fn();
    service.revalidateSavedCart(done);

    expect(done).toHaveBeenCalledTimes(1);
    expect(stay(1)).toBe('2026-12-10→2026-12-14');
    expect(stay(2)).toBe('2026-12-11→2026-12-13');
    expect(stay(3)).toBe('2026-12-12→2026-12-17');
    expect(service.cartItems().map((item) => item.nights)).toEqual([4, 2, 5]);
    expect(service.savedCartAdjusted()).toBe(false);
  });

  it('review: a multi-night stay on a higher cabin id survives adding a cabin with a lower id', () => {
    click(3, '2026-12-10');
    click(3, '2026-12-15'); // cabin A: 5 nights
    click(1, '2026-12-12');
    click(1, '2026-12-14'); // cabin B added later, lower id, different stay

    service.revalidateSavedCart();

    expect(stay(3)).toBe('2026-12-10→2026-12-15');
    expect(stay(1)).toBe('2026-12-12→2026-12-14');
    expect(service.cartItems().map((item) => item.nights)).toEqual([2, 5]);
  });

  it('review: asks the Worker once, for the window that covers every stay', () => {
    click(1, '2026-12-10');
    click(1, '2026-12-14');
    click(2, '2026-12-16');
    click(2, '2026-12-19');

    service.revalidateSavedCart();

    expect(fetchAvailability).toHaveBeenCalledTimes(1);
    expect(fetchAvailability.mock.calls[0]![0]).toMatchObject({
      arrival: '2026-12-10',
      departure: '2026-12-19',
    });
  });

  it('review: drops only the cabin whose own nights are taken, not the other stays', () => {
    click(1, '2026-12-10');
    click(1, '2026-12-13');
    click(2, '2026-12-14');
    click(2, '2026-12-17');
    booked[2] = ['2026-12-15'];

    service.revalidateSavedCart();

    expect(stay(1)).toBe('2026-12-10→2026-12-13');
    expect(stay(2)).toBeNull();
    expect(service.savedCartAdjusted()).toBe(true);
  });

  it('review: a taken night outside a stay does not drop that cabin', () => {
    click(1, '2026-12-10');
    click(1, '2026-12-12');
    click(2, '2026-12-14');
    click(2, '2026-12-16');
    twoGuestsPerCabin(1, 2);
    // Cabin 1 is booked on Dec 15, inside the covering window but outside its own stay.
    booked[1] = ['2026-12-15'];

    service.revalidateSavedCart();

    expect(stay(1)).toBe('2026-12-10→2026-12-12');
    expect(stay(2)).toBe('2026-12-14→2026-12-16');
    expect(service.savedCartAdjusted()).toBe(false);
  });

  describe('minimum stay', () => {
    it("judges each cabin against the rule for its own arrival, not the window's first arrival", () => {
      click(1, '2026-12-10');
      click(1, '2026-12-13'); // 3 nights, meets cabin 1's rule
      click(2, '2026-12-16');
      click(2, '2026-12-18'); // 2 nights, meets cabin 2's rule at Dec 16
      twoGuestsPerCabin(1, 2);
      // The Worker's quote-level minimum is the one for the first arrival (Dec 10): 3 nights.
      quoteExtras[1] = { minNights: 3, dayRates: { '2026-12-10': { price: 120, minStay: 3 } } };
      quoteExtras[2] = { minNights: 3, dayRates: { '2026-12-16': { price: 120, minStay: 2 } } };

      service.revalidateSavedCart();

      expect(stay(1)).toBe('2026-12-10→2026-12-13');
      expect(stay(2)).toBe('2026-12-16→2026-12-18');
      expect(service.savedCartAdjusted()).toBe(false);
    });

    it('drops a later cabin whose own arrival needs more nights than it has', () => {
      click(1, '2026-12-10');
      click(1, '2026-12-12'); // 2 nights; Dec 10 only needs 2
      click(2, '2026-12-16');
      click(2, '2026-12-18'); // 2 nights; Dec 16 needs 4
      twoGuestsPerCabin(1, 2);
      quoteExtras[1] = { minNights: 2, dayRates: { '2026-12-10': { price: 120, minStay: 2 } } };
      quoteExtras[2] = { minNights: 2, dayRates: { '2026-12-16': { price: 120, minStay: 4 } } };

      service.revalidateSavedCart();

      expect(stay(1)).toBe('2026-12-10→2026-12-12');
      expect(stay(2)).toBeNull();
      expect(service.savedCartAdjusted()).toBe(true);
    });
  });

  describe('overlapping revalidations', () => {
    type Response = { cabins: CabinAvailability[]; bookingEnabled: boolean };
    const respond = (arrival: string, departure: string): Response => ({
      cabins: CABIN_CONFIG.cabins.map((cabin) => windowQuote(cabin.id, arrival, departure)),
      bookingEnabled: true,
    });

    it('a slow response for an older cart cannot bring back a cabin dropped since', () => {
      click(1, '2026-12-10');
      click(1, '2026-12-12');
      click(2, '2026-12-14');
      click(2, '2026-12-16');
      twoGuestsPerCabin(1, 2);

      const first = new Subject<Response>();
      const second = new Subject<Response>();
      fetchAvailability.mockReturnValueOnce(first).mockReturnValueOnce(second);

      const firstDone = vi.fn();
      const secondDone = vi.fn();
      service.revalidateSavedCart(firstDone); // sees both cabins, still in flight
      service.clearCabinSelection(2);
      twoGuestsPerCabin(1);
      service.revalidateSavedCart(secondDone); // sees cabin 1 only

      second.next(respond('2026-12-10', '2026-12-12'));
      second.complete();
      expect(stay(1)).toBe('2026-12-10→2026-12-12');
      expect(stay(2)).toBeNull();
      expect(secondDone).toHaveBeenCalledTimes(1);

      // The first response lands late, with a window that covers both cabins.
      first.next(respond('2026-12-10', '2026-12-16'));
      first.complete();

      expect(stay(2)).toBeNull();
      expect(stay(1)).toBe('2026-12-10→2026-12-12');
      expect(service.guestCount()).toBe(2);
      // Callers waiting on the stale call are still released.
      expect(firstDone).toHaveBeenCalledTimes(1);
    });

    it('a failure of an older request cannot empty a cart a newer one confirmed', () => {
      click(1, '2026-12-10');
      click(1, '2026-12-12');
      twoGuestsPerCabin(1);

      const first = new Subject<Response>();
      fetchAvailability
        .mockReturnValueOnce(first)
        .mockReturnValueOnce(of(respond('2026-12-10', '2026-12-12')));

      const firstDone = vi.fn();
      service.revalidateSavedCart(firstDone);
      service.revalidateSavedCart();
      first.error(new Error('network'));

      expect(stay(1)).toBe('2026-12-10→2026-12-12');
      expect(firstDone).toHaveBeenCalledTimes(1);
    });
  });
});
