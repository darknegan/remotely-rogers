import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { CabinAvailability } from '../../models/booking.models';
import { BookingApiService } from '../../services/booking-api.service';
import { BookingChannelStateService } from './booking-channel-state.service';

type Reply = { cabins: CabinAvailability[]; bookingEnabled: boolean; minStayVerified: boolean };

function row(price: number, minNights: number, day: string): CabinAvailability {
  return {
    cabinId: 1,
    nightlyRate: price,
    totalPrice: price,
    currency: 'USD',
    available: true,
    days: { [day]: 'available' },
    dayRates: { [day]: { price, minStay: minNights } },
    minNights,
    cleaningFee: 0,
    availabilityState: 'ok',
    bookingUrl: '',
  };
}

const reply = (cabins: CabinAvailability[]): Reply => ({
  cabins,
  bookingEnabled: false,
  minStayVerified: true,
});

describe('BookingChannelStateService.refreshWorkerCalendarWindow ordering', () => {
  let state: BookingChannelStateService;
  let pending: Subject<Reply>[];
  const fetchAvailability = vi.fn();

  beforeEach(() => {
    pending = [];
    fetchAvailability.mockReset();
    fetchAvailability.mockImplementation(() => {
      const subject = new Subject<Reply>();
      pending.push(subject);
      return subject.asObservable();
    });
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
  });

  it('an earlier window answering last cannot overwrite the newer month (prices, min-stay)', () => {
    const settled: string[] = [];
    state.calendarMonth.set(new Date(2026, 11, 1));
    state.refreshWorkerCalendarWindow(() => settled.push('dec'));
    state.calendarMonth.set(new Date(2027, 0, 1));
    state.refreshWorkerCalendarWindow(() => settled.push('jan'));
    expect(fetchAvailability.mock.calls.map(([request]) => request.arrival)).toEqual([
      '2026-12-01',
      '2027-01-01',
    ]);

    const [dec, jan] = pending;
    jan!.next(reply([row(150, 2, '2027-01-10')]));
    dec!.next(reply([row(999, 7, '2026-12-10')]));

    const stored = state.workerQuotesByCabinId()[1]!;
    expect(stored.minNights).toBe(2);
    expect(stored.dayRates?.['2027-01-10']?.price).toBe(150);
    expect(stored.dayRates?.['2026-12-10']).toBeUndefined();
    // Callers waiting on either request still settle (loading flags must clear).
    expect(settled.sort()).toEqual(['dec', 'jan']);
  });

  it('in-order responses are stored as before', () => {
    state.calendarMonth.set(new Date(2026, 11, 1));
    state.refreshWorkerCalendarWindow();
    pending[0]!.next(reply([row(132, 1, '2026-12-10')]));
    expect(state.workerQuotesByCabinId()[1]?.dayRates?.['2026-12-10']?.price).toBe(132);

    state.calendarMonth.set(new Date(2027, 0, 1));
    state.refreshWorkerCalendarWindow();
    pending[1]!.next(reply([row(150, 2, '2027-01-10')]));
    expect(state.workerQuotesByCabinId()[1]?.dayRates?.['2027-01-10']?.price).toBe(150);
  });
});
