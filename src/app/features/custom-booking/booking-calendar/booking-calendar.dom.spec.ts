import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { RESERVED_STAY_RANGE_NOTICE } from '../../../core/booking/channel/booking-channel-calendar';
import { blackGumDec2026WorkerQuote } from './black-gum-dec-2026.worker-fixture';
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

function clickDec10Dec24(fixture: ComponentFixture<BookingCalendar>): void {
  dayButton(fixture, 10).click();
  fixture.detectChanges();
  dayButton(fixture, 24).click();
  fixture.detectChanges();
}

describe('BookingCalendar DOM Dec 10 → Dec 24 (Black Gum Worker)', () => {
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
    state.workerQuotesByCabinId.set({ 1: blackGumDec2026WorkerQuote() });

    fixture = TestBed.createComponent(BookingCalendar);
  });

  const scenarios = [
    { label: 'fresh load', blackGumSelected: true, afterRefusedRange: false },
    { label: 'after refused Dec 23–26', blackGumSelected: true, afterRefusedRange: true },
    { label: 'fresh load, no cabin selected', blackGumSelected: false, afterRefusedRange: false },
    { label: 'after refused range, no cabin selected', blackGumSelected: false, afterRefusedRange: true },
  ] as const;

  for (const scenario of scenarios) {
    it(`${scenario.label}: DOM completes Dec 10 → Dec 24 check-out`, () => {
      state.selectedProductIds.set(
        scenario.blackGumSelected ? [BOOKINGMOOD_PRODUCT_IDS[1]!] : [],
      );
      state.clearDateSelection();
      fixture.detectChanges();

      if (scenario.afterRefusedRange) {
        dayButton(fixture, 23).click();
        fixture.detectChanges();
        dayButton(fixture, 26).click();
        fixture.detectChanges();
        expect(state.rangeConflictError()).toBe(RESERVED_STAY_RANGE_NOTICE);
        expect(state.checkIn()).toBeNull();
        expect(state.checkOut()).toBeNull();
        expect(state.summaryNightsLabel()).toBe('0 nights');
      }

      dayButton(fixture, 10).click();
      fixture.detectChanges();
      expect(state.checkIn()?.getDate()).toBe(10);
      expect(state.checkOut()).toBeNull();
      expect(state.summaryNightsLabel()).toBe('Pick check-out');

      const checkoutButton = dayButton(fixture, 24);
      expect(checkoutButton.disabled).toBe(false);
      checkoutButton.click();
      fixture.detectChanges();

      expect(state.checkOut()?.getDate()).toBe(24);
      expect(state.rangeConflictError()).toBeNull();
      expect(state.nights()).toBe(14);
      if (scenario.blackGumSelected) {
        expect(checkoutButton.classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
      }
    });
  }

  it('starts a clean selection after a full range without styling the following day as check-out', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.setDates(new Date(2026, 11, 10), new Date(2026, 11, 17));
    fixture.detectChanges();

    expect(state.nights()).toBeGreaterThan(0);

    const newCheckIn = dayButton(fixture, 12);
    newCheckIn.click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(12);
    expect(state.checkOut()).toBeNull();
    expect(state.summaryNightsLabel()).toBe('Pick check-out');
    expect(dayButton(fixture, 11).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
    expect(dayButton(fixture, 13).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
    expect(dayButton(fixture, 12).classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
  });
});