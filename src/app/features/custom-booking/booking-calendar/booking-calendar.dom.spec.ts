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
import { stubChannelFetch } from '../../../testing/stub-network';
import { useFrozenClock } from '../../../testing/frozen-clock';

function dayButton(fixture: ComponentFixture<BookingCalendar>, day: number): HTMLButtonElement {
  const match = [...fixture.nativeElement.querySelectorAll('button.rr-cal-day')].find(
    (node) =>
      !node.classList.contains('rr-cal-day--muted') &&
      (node as HTMLButtonElement).textContent?.trim() === String(day),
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

// These specs use fixed December 2026 dates, and booking code treats days before "today" as past:
// freeze the clock before them so the specs do not expire (see testing/frozen-clock.ts).
useFrozenClock();

describe('BookingCalendar DOM Dec 10 → Dec 24 (Black Gum Worker)', () => {
  stubChannelFetch();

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
    const workerQuotes: Record<number, ReturnType<typeof blackGumDec2026WorkerQuote>> = {};
    for (let cabinId = 1; cabinId <= 6; cabinId++) {
      workerQuotes[cabinId] = { ...blackGumDec2026WorkerQuote(), cabinId };
    }
    state.workerQuotesByCabinId.set(workerQuotes);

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
        expect(state.checkIn()?.getDate()).toBe(23);
        expect(state.checkOut()).toBeNull();
        expect(state.summaryNightsLabel()).toBe('Select check-out');
      }

      dayButton(fixture, 10).click();
      fixture.detectChanges();
      expect(state.checkIn()?.getDate()).toBe(10);
      expect(state.checkOut()).toBeNull();
      expect(state.summaryNightsLabel()).toBe('Select check-out');
      expect(dayButton(fixture, 10).classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
      expect(state.sharedRangeLabel()).toContain('Select check-out');

      if (!scenario.blackGumSelected) {
        return;
      }

      const checkoutButton = dayButton(fixture, 24);
      expect(checkoutButton.disabled).toBe(false);
      checkoutButton.click();
      fixture.detectChanges();

      expect(state.checkOut()?.getDate()).toBe(24);
      expect(state.rangeConflictError()).toBeNull();
      expect(state.nights()).toBe(14);
      expect(checkoutButton.classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
    });
  }

  it('completes a 1-night stay via check-in then the next calendar day', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.clearDateSelection();
    fixture.detectChanges();

    dayButton(fixture, 10).click();
    fixture.detectChanges();
    dayButton(fixture, 11).click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.checkOut()?.getDate()).toBe(11);
    expect(state.nights()).toBe(1);
    expect(state.minStayError()).toBeNull();
    expect(state.rangeConflictError()).toBeNull();
  });

  it('starts a clean check-in after a refused range on the next DOM click', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.clearDateSelection();
    fixture.detectChanges();

    dayButton(fixture, 23).click();
    fixture.detectChanges();
    dayButton(fixture, 26).click();
    fixture.detectChanges();

    dayButton(fixture, 10).click();
    fixture.detectChanges();

    expect(state.rangeConflictError()).toBeNull();
    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.checkOut()).toBeNull();
    expect(dayButton(fixture, 10).classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
    expect(dayButton(fixture, 11).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
  });

  it('does not start check-in on a reserved night after a completed range', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.setDates(new Date(2026, 11, 10), new Date(2026, 11, 17));
    fixture.detectChanges();

    fixture.componentInstance.pickDay(new Date(2026, 11, 24));
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.checkOut()?.getDate()).toBe(17);
  });

  it('after a refused range, completes check-out on the first reserved night via DOM click', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.clearDateSelection();
    fixture.detectChanges();

    dayButton(fixture, 23).click();
    fixture.detectChanges();
    dayButton(fixture, 26).click();
    fixture.detectChanges();
    expect(state.rangeConflictError()).toBe(RESERVED_STAY_RANGE_NOTICE);

    dayButton(fixture, 24).click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(23);
    expect(state.checkOut()?.getDate()).toBe(24);
    expect(state.rangeConflictError()).toBeNull();
  });

  it('does not start check-in on a night blocked for every cabin when none are selected', () => {
    state.selectedProductIds.set([]);
    fixture.detectChanges();

    fixture.componentInstance.pickDay(new Date(2026, 11, 24));
    fixture.detectChanges();

    expect(state.checkIn()).toBeNull();
    expect(state.calendarBlockDayMap()['2026-12-24']).toBe('reserved');
  });

  it('still refuses a stay that spans reserved nights', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.beginDateSelection(new Date(2026, 11, 23));
    fixture.detectChanges();

    const ok = state.completeStayRange(new Date(2026, 11, 26));
    expect(ok).toBe(false);
    expect(state.checkIn()?.getDate()).toBe(23);
    expect(state.checkOut()).toBeNull();
    expect(state.rangeConflictError()).toBe(RESERVED_STAY_RANGE_NOTICE);
  });

  it('after a completed stay, DOM completes Dec 10 → Dec 24 check-out on first reserved night', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.clearDateSelection();
    fixture.detectChanges();

    dayButton(fixture, 7).click();
    fixture.detectChanges();
    dayButton(fixture, 9).click();
    fixture.detectChanges();
    expect(state.checkOut()?.getDate()).toBe(9);

    dayButton(fixture, 10).click();
    fixture.detectChanges();
    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.checkOut()).toBeNull();

    const checkout = dayButton(fixture, 24);
    expect(checkout.disabled).toBe(false);
    checkout.click();
    fixture.detectChanges();

    expect(state.checkOut()?.getDate()).toBe(24);
    expect(state.nights()).toBe(14);
    expect(state.rangeConflictError()).toBeNull();
  });

  it('Dec 7–9 then refused Dec 23–26 then completes Dec 14–16 via DOM clicks', () => {
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);
    state.clearDateSelection();
    fixture.detectChanges();

    dayButton(fixture, 7).click();
    fixture.detectChanges();
    dayButton(fixture, 9).click();
    fixture.detectChanges();
    expect(state.checkOut()?.getDate()).toBe(9);

    dayButton(fixture, 23).click();
    fixture.detectChanges();
    dayButton(fixture, 26).click();
    fixture.detectChanges();
    expect(state.rangeConflictError()).toBe(RESERVED_STAY_RANGE_NOTICE);
    expect(state.checkIn()?.getDate()).toBe(23);
    expect(state.checkOut()).toBeNull();

    dayButton(fixture, 14).click();
    fixture.detectChanges();
    expect(state.checkIn()?.getDate()).toBe(14);
    expect(state.checkOut()).toBeNull();
    expect(state.summaryNightsLabel()).toBe('Select check-out');
    expect(state.rangeConflictError()).toBeNull();

    dayButton(fixture, 16).click();
    fixture.detectChanges();
    expect(state.checkIn()?.getDate()).toBe(14);
    expect(state.checkOut()?.getDate()).toBe(16);
    expect(state.rangeConflictError()).toBeNull();
    expect(state.nights()).toBe(2);
  });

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
    expect(state.summaryNightsLabel()).toBe('Select check-out');
    expect(dayButton(fixture, 11).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
    expect(dayButton(fixture, 13).classList.contains('rr-cal-day--selected-endpoint')).toBe(false);
    expect(dayButton(fixture, 12).classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
  });
});