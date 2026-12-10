import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { blackGumDec2026WorkerQuote } from '../booking-calendar/black-gum-dec-2026.worker-fixture';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomGroupBooking } from './custom-group-booking';
import { stubChannelFetch } from '../../../testing/stub-network';
import { useFrozenClock } from '../../../testing/frozen-clock';

function dayButton(fixture: ComponentFixture<CustomGroupBooking>, day: number): HTMLButtonElement {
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

// These specs use fixed December 2026 dates, and booking code treats days before "today" as past:
// freeze the clock before them so the specs do not expire (see testing/frozen-clock.ts).
useFrozenClock();

describe('CustomGroupBooking DOM (sidebar + calendar)', () => {
  stubChannelFetch();

  let state: BookingChannelStateService;
  let fixture: ComponentFixture<CustomGroupBooking>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CustomGroupBooking],
      providers: [
        BookingChannelStateService,
        BookingStateService,
        provideRouter([]),
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [blackGumDec2026WorkerQuote()], bookingEnabled: false })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    state = TestBed.inject(BookingChannelStateService);
    state.calendarMonth.set(new Date(2026, 11, 1));
    state.calendarDataReady.set(true);
    state.loading.set(false);
    state.workerQuotesByCabinId.set({ 1: blackGumDec2026WorkerQuote() });
    state.selectedProductIds.set([BOOKINGMOOD_PRODUCT_IDS[1]!]);

    fixture = TestBed.createComponent(CustomGroupBooking);
    fixture.detectChanges();
  });

  it('registers check-in after a refused range before Dec 10 → Dec 24 (sidebar + DOM)', () => {
    dayButton(fixture, 23).click();
    fixture.detectChanges();
    dayButton(fixture, 26).click();
    fixture.detectChanges();

    const asideBefore = fixture.nativeElement.querySelector('.rr-custom-group__summary');
    expect(asideBefore?.textContent).toContain('Select check-out');

    dayButton(fixture, 10).click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.summaryNightsLabel()).toBe('Select check-out');
    expect(dayButton(fixture, 10).classList.contains('rr-cal-day--selected-endpoint')).toBe(true);
    expect(fixture.nativeElement.querySelector('.rr-custom-group__summary')?.textContent).toContain(
      'Select check-out',
    );
    expect(fixture.nativeElement.querySelector('.rr-cabin-pick-hint')?.textContent).toContain(
      'Pick dates to choose cabins',
    );

    dayButton(fixture, 24).click();
    fixture.detectChanges();

    expect(state.checkOut()?.getDate()).toBe(24);
    expect(state.nights()).toBe(14);
    expect(fixture.nativeElement.querySelector('.rr-custom-group__summary')?.textContent).toContain(
      '14 nights',
    );
  });
});