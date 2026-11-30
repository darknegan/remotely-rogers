import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { BookingCalendar } from './booking-calendar';

function dayButton(fixture: ComponentFixture<BookingCalendar>, day: number): HTMLButtonElement {
  const match = [...fixture.nativeElement.querySelectorAll('button.rr-cal-day')].find(
    (node) => (node as HTMLButtonElement).textContent?.trim() === String(day),
  );
  if (!match) {
    throw new Error(`No calendar day button for ${day}`);
  }
  return match as HTMLButtonElement;
}

describe('BookingCalendar DOM', () => {
  let state: BookingChannelStateService;
  let fixture: ComponentFixture<BookingCalendar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BookingCalendar],
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled: false })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    state = TestBed.inject(BookingChannelStateService);
    state.calendarMonth.set(new Date(2026, 11, 1));
    state.calendarDataReady.set(true);
    state.workerQuotesByCabinId.set({
      1: {
        cabinId: 1,
        nightlyRate: 132,
        totalPrice: 396,
        currency: 'USD',
        available: true,
        days: (() => {
          const days: Record<string, 'available' | 'booked'> = {
            '2026-12-24': 'booked',
            '2026-12-25': 'booked',
          };
          for (let day = 10; day <= 23; day++) {
            days[`2026-12-${String(day).padStart(2, '0')}`] = 'available';
          }
          return days;
        })(),
        dayRates: {},
        cleaningFee: 0,
      },
    });
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);

    fixture = TestBed.createComponent(BookingCalendar);
    fixture.detectChanges();
  });

  it('enables the first Worker-reserved day as check-out and completes the range in the DOM', () => {
    const checkInButton = dayButton(fixture, 10);
    checkInButton.click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.checkOut()).toBeNull();

    const checkoutButton = dayButton(fixture, 24);
    expect(checkoutButton.disabled).toBe(false);
    expect(checkoutButton.classList.contains('rr-cal-day--reserved')).toBe(true);

    const blockedLater = dayButton(fixture, 25);
    expect(blockedLater.disabled).toBe(true);

    checkoutButton.click();
    fixture.detectChanges();

    expect(state.checkOut()?.getDate()).toBe(24);
    expect(state.rangeConflictError()).toBeNull();
    expect(checkoutButton.classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
  });

  it('starts a clean selection after a full range without styling the following day as check-out', () => {
    state.setDates(new Date(2026, 11, 10), new Date(2026, 11, 17));
    fixture.detectChanges();

    expect(state.nights()).toBeGreaterThan(0);

    const newCheckIn = dayButton(fixture, 12);
    newCheckIn.click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(12);
    expect(state.checkOut()).toBeNull();
    expect(dayButton(fixture, 11).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
    expect(dayButton(fixture, 13).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
    expect(dayButton(fixture, 12).classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
  });
});