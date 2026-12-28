import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { BookingApiService } from '../../core/services/booking-api.service';
import { CabinAvailability, GuestDetails } from '../../core/models/booking.models';
import {
  addDays,
  formatDateRangeLabel,
  parseDateKey,
  startOfDay,
  toDateKey,
} from '../../core/utils/date-utils';
import {
  loadBookingStatusToken,
  saveBookingStatusToken,
} from '../../core/booking/booking-status-token.store';
import { BookingStateService } from './booking-state.service';
import { useFrozenClock } from '../../testing/frozen-clock';

function sampleQuote(cabinId: number): CabinAvailability {
  return {
    cabinId,
    nightlyRate: 120,
    totalPrice: 240,
    currency: 'USD',
    available: true,
    days: { '2026-08-01': 'available', '2026-08-02': 'available' },
    dayRates: {},
    cleaningFee: 0,
    availabilityState: 'ok',
    bookingUrl: `https://example.com/cabins/${cabinId}`,
  };
}

// These specs use fixed December 2026 dates, and booking code treats days before "today" as past:
// freeze the clock before them so the specs do not expire (see testing/frozen-clock.ts).
useFrozenClock();

describe('BookingStateService booking write policy', () => {
  let service: BookingStateService;
  let fetchAvailability: ReturnType<typeof vi.fn>;
  let createCheckout: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchAvailability = vi.fn(() =>
      of({
        cabins: [sampleQuote(1)],
        bookingEnabled: false,
      }),
    );
    createCheckout = vi.fn(() =>
      of({
        reference: 'REF-1',
        paymentUrl: 'https://www.bookingmood.com/pay/test',
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability,
            createCheckout,
            getBookingStatus: vi.fn(),
            resetCheckoutIdempotencyKey: vi.fn(),
          },
        },
      ],
    });

    localStorage.clear();
    sessionStorage.clear();
    service = TestBed.inject(BookingStateService);
  });

  function seedCart(): void {
    const arrival = parseDateKey('2026-08-01');
    const departure = parseDateKey('2026-08-03');
    service.availabilityMap.set({ 1: sampleQuote(1) });
    service.replaceCabinSelections({
      1: { cabinId: 1, arrival, departure },
    });
  }

  it('does not treat unknown bookingEnabled as reservations-off when the cart is ready', () => {
    seedCart();
    expect(service.bookingEnabled()).toBeNull();
    expect(service.reservationsOff()).toBe(false);
    expect(service.checkoutBlockedByWorker()).toBe(false);
    expect(service.canContinue()).toBe(true);
    expect(service.canCheckout()).toBe(false);
  });

  it('blocks checkout only when availability explicitly returns bookingEnabled false', () => {
    seedCart();
    service.bookingEnabled.set(false);
    expect(service.reservationsOff()).toBe(true);
    expect(service.checkoutBlockedByWorker()).toBe(true);
    expect(service.canContinue()).toBe(true);
    expect(service.canCheckout()).toBe(false);
  });

  it('allows checkout when availability explicitly returns bookingEnabled true', () => {
    seedCart();
    service.bookingEnabled.set(true);
    expect(service.reservationsOff()).toBe(false);
    expect(service.canCheckout()).toBe(true);
  });

  it('keeps continue enabled while availability is loading', () => {
    seedCart();
    service.loading.set(true);
    expect(service.canContinue()).toBe(true);
  });

  it('prices available nights at $1 when Bookingmood sends no rate', () => {
    const quote = sampleQuote(1);
    quote.nightlyRate = 0;
    quote.days = { '2026-08-01': 'available', '2026-08-02': 'available' };
    service.availabilityMap.set({ 1: quote });
    service.replaceCabinSelections({
      1: {
        cabinId: 1,
        arrival: parseDateKey('2026-08-01'),
        departure: parseDateKey('2026-08-03'),
      },
    });

    expect(service.cartItems()[0].totalPrice).toBe(2);
  });

  it('leaves bookingEnabled unknown when API omits bookingEnabled', () => {
    fetchAvailability.mockReturnValue(
      of({
        cabins: [sampleQuote(1)],
      }),
    );

    const start = startOfDay(new Date());
    start.setDate(start.getDate() + 14);
    service.setViewStartDate(start);
    service.searchAvailability();

    expect(service.bookingEnabled()).toBeNull();
    expect(service.reservationsOff()).toBe(false);
    seedCart();
    expect(service.canContinue()).toBe(true);
  });

  it('sets bookingEnabled false only when the API sends false', () => {
    fetchAvailability.mockReturnValue(
      of({
        cabins: [sampleQuote(1)],
        bookingEnabled: false,
      }),
    );

    const start = startOfDay(new Date());
    start.setDate(start.getDate() + 14);
    service.setViewStartDate(start);
    service.searchAvailability();

    expect(service.bookingEnabled()).toBe(false);
    expect(service.reservationsOff()).toBe(true);
  });

  it('preserves bookingEnabled on availability errors', () => {
    fetchAvailability.mockReturnValue(throwError(() => new Error('network')));
    service.bookingEnabled.set(true);

    const start = startOfDay(new Date());
    start.setDate(start.getDate() + 14);
    service.setViewStartDate(start);
    service.searchAvailability();

    expect(service.bookingEnabled()).toBe(true);
    seedCart();
    expect(service.canContinue()).toBe(true);
  });

  it('does not call createCheckout when writes are disabled', () => {
    seedCart();
    const guest: GuestDetails = {
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
    };

    service.submitCheckout(guest);

    expect(createCheckout).not.toHaveBeenCalled();
  });

  it('sizes the calendar window to the fitted day count and refetches once', () => {
    const start = startOfDay(new Date());
    start.setDate(start.getDate() + 20);
    service.setViewStartDate(start);
    service.setViewDayCount(12);
    service.searchAvailability();

    expect(service.timelineDates()).toHaveLength(12);
    expect(fetchAvailability).toHaveBeenCalledTimes(1);

    service.setViewDayCount(18);
    expect(service.timelineDates()).toHaveLength(18);
    expect(fetchAvailability).toHaveBeenCalledTimes(2);

    service.setViewDayCount(18);
    expect(fetchAvailability).toHaveBeenCalledTimes(2);

    service.setViewDayCount(2);
    expect(service.viewDayCount()).toBe(7);
    expect(service.timelineDates()).toHaveLength(7);
  });

  it('does not add selections shorter than the minimum stay', () => {
    const quote = sampleQuote(1);
    quote.minNights = 2;
    quote.days = { '2026-12-07': 'available', '2026-12-08': 'available' };
    service.availabilityMap.set({ 1: quote });

    service.selectCell(1, parseDateKey('2026-12-07'));
    expect(service.cabinSelections()[1]).toBeUndefined();
    expect(service.selectionError()).toContain('Minimum stay');
  });

  it('legacy grid Dec 7 then Dec 8 stays a 1-night stay (second click is check-out)', () => {
    const quote = sampleQuote(1);
    quote.minNights = 1;
    quote.days = {
      '2026-12-07': 'available',
      '2026-12-08': 'available',
    };
    service.availabilityMap.set({ 1: quote });

    service.selectCell(1, parseDateKey('2026-12-07'));
    expect(toDateKey(service.getCabinSelection(1)!.departure)).toBe('2026-12-08');
    expect(service.cartItems()[0].nights).toBe(1);

    service.selectCell(1, parseDateKey('2026-12-08'));
    const selection = service.getCabinSelection(1);
    expect(toDateKey(selection!.arrival)).toBe('2026-12-07');
    expect(toDateKey(selection!.departure)).toBe('2026-12-08');
    expect(service.cartItems()[0].nights).toBe(1);
    expect(formatDateRangeLabel(selection!.arrival, selection!.departure)).toBe(
      'Dec 7 (1 night)',
    );
  });

  it('legacy grid Dec 7 then Dec 9 completes a 2-night stay', () => {
    const quote = sampleQuote(1);
    quote.minNights = 1;
    quote.days = {
      '2026-12-07': 'available',
      '2026-12-08': 'available',
      '2026-12-09': 'available',
    };
    service.availabilityMap.set({ 1: quote });

    service.selectCell(1, parseDateKey('2026-12-07'));
    expect(toDateKey(service.getCabinSelection(1)!.departure)).toBe('2026-12-08');

    service.selectCell(1, parseDateKey('2026-12-09'));
    const selection = service.getCabinSelection(1);
    expect(selection).toBeDefined();
    expect(toDateKey(selection!.arrival)).toBe('2026-12-07');
    expect(toDateKey(selection!.departure)).toBe('2026-12-09');
    expect(service.cartItems()[0].nights).toBe(2);
    expect(formatDateRangeLabel(selection!.arrival, selection!.departure)).toBe(
      'Dec 7 – Dec 9 (2 nights)',
    );
  });

  it('prices a 4-calendar-day selection (check-in D, check-out D+3) as 3 nights', () => {
    const quote = sampleQuote(1);
    quote.minNights = 1;
    quote.nightlyRate = 120;
    quote.cleaningFee = 0;
    quote.days = {
      '2026-12-10': 'available',
      '2026-12-11': 'available',
      '2026-12-12': 'available',
      '2026-12-13': 'available',
    };
    service.availabilityMap.set({ 1: quote });

    service.selectCell(1, parseDateKey('2026-12-10'));
    service.selectCell(1, parseDateKey('2026-12-13'));

    const selection = service.getCabinSelection(1);
    expect(toDateKey(selection!.arrival)).toBe('2026-12-10');
    expect(toDateKey(selection!.departure)).toBe('2026-12-13');
    expect(service.cartItems()[0].nights).toBe(3);
    expect(service.cartItems()[0].totalPrice).toBe(360);
    expect(formatDateRangeLabel(selection!.arrival, selection!.departure)).toBe(
      'Dec 10 – Dec 13 (3 nights)',
    );
  });

  it('prices a backward 4-calendar-day selection (Dec 13 then Dec 10) as 3 nights', () => {
    const quote = sampleQuote(1);
    quote.minNights = 1;
    quote.nightlyRate = 120;
    quote.cleaningFee = 0;
    quote.days = {
      '2026-12-10': 'available',
      '2026-12-11': 'available',
      '2026-12-12': 'available',
      '2026-12-13': 'available',
    };
    service.availabilityMap.set({ 1: quote });

    service.selectCell(1, parseDateKey('2026-12-13'));
    expect(toDateKey(service.getCabinSelection(1)!.arrival)).toBe('2026-12-13');
    expect(toDateKey(service.getCabinSelection(1)!.departure)).toBe('2026-12-14');

    service.selectCell(1, parseDateKey('2026-12-10'));

    const selection = service.getCabinSelection(1);
    expect(toDateKey(selection!.arrival)).toBe('2026-12-10');
    expect(toDateKey(selection!.departure)).toBe('2026-12-13');
    expect(service.cartItems()[0].nights).toBe(3);
    expect(service.cartItems()[0].totalPrice).toBe(360);
    expect(formatDateRangeLabel(selection!.arrival, selection!.departure)).toBe(
      'Dec 10 – Dec 13 (3 nights)',
    );
  });

  it('extends a completed stay by one night when the next check-out day is clicked', () => {
    const quote = sampleQuote(1);
    quote.minNights = 1;
    quote.nightlyRate = 120;
    quote.cleaningFee = 0;
    quote.days = {
      '2026-12-10': 'available',
      '2026-12-11': 'available',
      '2026-12-12': 'available',
      '2026-12-13': 'available',
      '2026-12-14': 'available',
    };
    service.availabilityMap.set({ 1: quote });

    service.selectCell(1, parseDateKey('2026-12-10'));
    service.selectCell(1, parseDateKey('2026-12-13'));
    expect(toDateKey(service.getCabinSelection(1)!.departure)).toBe('2026-12-13');
    expect(service.cartItems()[0].nights).toBe(3);

    service.selectCell(1, parseDateKey('2026-12-14'));

    const selection = service.getCabinSelection(1);
    expect(toDateKey(selection!.arrival)).toBe('2026-12-10');
    expect(toDateKey(selection!.departure)).toBe('2026-12-14');
    expect(service.cartItems()[0].nights).toBe(4);
    expect(service.cartItems()[0].totalPrice).toBe(480);
    expect(formatDateRangeLabel(selection!.arrival, selection!.departure)).toBe(
      'Dec 10 – Dec 14 (4 nights)',
    );
  });

  it('keeps a backward two-click on cabin 1 after a first click on cabin 2', () => {
    const days: CabinAvailability['days'] = {
      '2026-12-10': 'available',
      '2026-12-11': 'available',
      '2026-12-12': 'available',
      '2026-12-13': 'available',
    };
    const quote1 = sampleQuote(1);
    quote1.minNights = 1;
    quote1.nightlyRate = 120;
    quote1.cleaningFee = 0;
    quote1.days = { ...days };
    const quote2 = sampleQuote(2);
    quote2.minNights = 1;
    quote2.nightlyRate = 120;
    quote2.cleaningFee = 0;
    quote2.days = { ...days };
    service.availabilityMap.set({ 1: quote1, 2: quote2 });

    service.selectCell(1, parseDateKey('2026-12-13'));
    service.selectCell(2, parseDateKey('2026-12-13'));
    expect(toDateKey(service.getCabinSelection(2)!.arrival)).toBe('2026-12-13');
    expect(toDateKey(service.getCabinSelection(2)!.departure)).toBe('2026-12-14');

    service.selectCell(1, parseDateKey('2026-12-10'));

    const cabin1 = service.getCabinSelection(1);
    expect(toDateKey(cabin1!.arrival)).toBe('2026-12-10');
    expect(toDateKey(cabin1!.departure)).toBe('2026-12-13');
    const item1 = service.cartItems().find((item) => item.cabin.id === 1);
    expect(item1?.nights).toBe(3);
    expect(item1?.totalPrice).toBe(360);
    expect(formatDateRangeLabel(cabin1!.arrival, cabin1!.departure)).toBe(
      'Dec 10 – Dec 13 (3 nights)',
    );

    const cabin2 = service.getCabinSelection(2);
    expect(toDateKey(cabin2!.arrival)).toBe('2026-12-13');
    expect(toDateKey(cabin2!.departure)).toBe('2026-12-14');
    expect(service.cartItems().find((item) => item.cabin.id === 2)?.nights).toBe(1);
  });

  it('clears a first-click placeholder when revalidateSavedCart rebuilds the cart', () => {
    const days: CabinAvailability['days'] = {
      '2026-12-08': 'available',
      '2026-12-09': 'available',
      '2026-12-10': 'available',
      '2026-12-11': 'available',
    };
    const quote1 = sampleQuote(1);
    quote1.minNights = 1;
    quote1.nightlyRate = 120;
    quote1.cleaningFee = 0;
    quote1.days = { ...days };
    const quote2 = sampleQuote(2);
    quote2.minNights = 1;
    quote2.nightlyRate = 120;
    quote2.cleaningFee = 0;
    quote2.days = { ...days };
    service.availabilityMap.set({ 1: quote1, 2: quote2 });

    service.selectCell(1, parseDateKey('2026-12-10'));
    expect(toDateKey(service.getCabinSelection(1)!.departure)).toBe('2026-12-11');

    fetchAvailability.mockReturnValue(
      of({
        cabins: [quote1, quote2],
        bookingEnabled: true,
      }),
    );

    const done = vi.fn();
    service.revalidateSavedCart(done);
    expect(done).toHaveBeenCalled();
    expect(toDateKey(service.getCabinSelection(1)!.arrival)).toBe('2026-12-10');
    expect(toDateKey(service.getCabinSelection(1)!.departure)).toBe('2026-12-11');

    service.selectCell(2, parseDateKey('2026-12-10'));
    service.selectCell(1, parseDateKey('2026-12-08'));

    const cabin1 = service.getCabinSelection(1);
    expect(toDateKey(cabin1!.arrival)).toBe('2026-12-08');
    expect(toDateKey(cabin1!.departure)).toBe('2026-12-11');
    expect(service.cartItems().find((item) => item.cabin.id === 1)?.nights).toBe(3);
    expect(service.cartItems().find((item) => item.cabin.id === 1)?.totalPrice).toBe(360);
    expect(formatDateRangeLabel(cabin1!.arrival, cabin1!.departure)).toBe(
      'Dec 8 – Dec 11 (3 nights)',
    );
  });

  it('drops hydrated cart lines shorter than the minimum stay', () => {
    sessionStorage.setItem(
      'rr-group-booking-cart',
      JSON.stringify({
        guestCount: 2,
        cabinSelections: {
          '1': { cabinId: 1, arrival: '2026-08-01', departure: '2026-08-02' },
        },
        availabilityMap: { 1: { ...sampleQuote(1), minNights: 2 } },
      }),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability,
            createCheckout,
            getBookingStatus: vi.fn(),
            resetCheckoutIdempotencyKey: vi.fn(),
          },
        },
      ],
    });
    const hydrated = TestBed.inject(BookingStateService);
    expect(hydrated.cabinSelections()).toEqual({});
  });

  it('revalidateSavedCart drops stale lines that fail min-stay or availability', () => {
    const start = startOfDay(new Date());
    start.setDate(start.getDate() + 14);
    const departure = addDays(start, 3);
    service.replaceCabinSelections({
      1: { cabinId: 1, arrival: start, departure },
    });
    service.guestCount.set(4);
    service.cabinGuestCounts.set({ 1: 4 });

    fetchAvailability.mockReturnValue(
      of({
        cabins: [{ ...sampleQuote(1), available: false }],
        bookingEnabled: false,
      }),
    );

    const done = vi.fn();
    service.revalidateSavedCart(done);
    expect(done).toHaveBeenCalled();
    expect(service.cabinSelections()).toEqual({});
    expect(service.guestCount()).toBe(2);
  });

  it('calls createCheckout when API enabled booking and cart is ready', () => {
    fetchAvailability.mockReturnValue(
      of({
        cabins: [sampleQuote(1)],
        bookingEnabled: true,
      }),
    );

    const start = startOfDay(new Date());
    start.setDate(start.getDate() + 14);
    service.setViewStartDate(start);
    service.searchAvailability();
    seedCart();

    expect(service.canCheckout()).toBe(true);

    service.submitCheckout({
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
    });

    expect(createCheckout).toHaveBeenCalledTimes(1);
  });
});

describe('BookingStateService booking status token', () => {
  let service: BookingStateService;
  let getBookingStatus: ReturnType<typeof vi.fn>;
  let createCheckout: ReturnType<typeof vi.fn>;
  const assignSpy = vi.fn();

  beforeEach(() => {
    getBookingStatus = vi.fn(() =>
      of({
        reference: 'REF-99',
        paymentRecorded: true,
        bookingConfirmed: false,
        cancelled: false,
        updatedAt: new Date().toISOString(),
        verified: true,
      }),
    );
    createCheckout = vi.fn(() =>
      of({
        reference: 'REF-99',
        statusToken: 'worker-status-secret',
        paymentUrl: 'https://www.bookingmood.com/pay/test',
      }),
    );

    vi.stubGlobal('location', { ...window.location, assign: assignSpy });

    TestBed.configureTestingModule({
      providers: [
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled: true })),
            createCheckout,
            getBookingStatus,
            resetCheckoutIdempotencyKey: vi.fn(),
          },
        },
      ],
    });

    sessionStorage.clear();
    service = TestBed.inject(BookingStateService);
    assignSpy.mockClear();
  });

  it('persists statusToken in sessionStorage before payment redirect (not in the URL)', () => {
    service.availabilityMap.set({ 1: sampleQuote(1) });
    service.replaceCabinSelections({
      1: {
        cabinId: 1,
        arrival: parseDateKey('2026-08-01'),
        departure: parseDateKey('2026-08-03'),
      },
    });
    service.bookingEnabled.set(true);

    service.submitCheckout({
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
    });

    expect(assignSpy).toHaveBeenCalled();
    expect(loadBookingStatusToken('REF-99')).toBe('worker-status-secret');
  });

  it('loads status from sessionStorage by reference after an external redirect', () => {
    saveBookingStatusToken('REF-99', 'stored-token');
    service.loadCheckoutReference('REF-99');
    expect(getBookingStatus).toHaveBeenCalledWith('REF-99', 'stored-token');
  });

  it('shows a friendly error when sessionStorage has no token for the reference', () => {
    service.loadCheckoutReference('REF-UNKNOWN');
    expect(getBookingStatus).not.toHaveBeenCalled();
    expect(service.checkoutError()).toMatch(/could not verify/i);
  });
});
