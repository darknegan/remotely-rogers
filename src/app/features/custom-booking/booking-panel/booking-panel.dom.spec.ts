import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, delay } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { RESERVED_STAY_RANGE_NOTICE } from '../../../core/booking/channel/booking-channel-calendar';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { blackGumDec2026WorkerQuote } from '../booking-calendar/black-gum-dec-2026.worker-fixture';
import { BookingPanel } from './booking-panel';
import { stubChannelFetch } from '../../../testing/stub-network';
import { useFrozenClock } from '../../../testing/frozen-clock';

const BLACK_GUM_PRODUCT_ID = BOOKINGMOOD_PRODUCT_IDS[1]!;

function dayButton(fixture: ComponentFixture<BookingPanel>, day: number): HTMLButtonElement {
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

describe('BookingPanel DOM (cabin sidebar)', () => {
  stubChannelFetch();

  let state: BookingChannelStateService;
  let fixture: ComponentFixture<BookingPanel>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BookingPanel],
      providers: [
        BookingChannelStateService,
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() =>
              of({ cabins: [blackGumDec2026WorkerQuote()], bookingEnabled: false, minStayVerified: true }),
            ),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    })
      .overrideComponent(BookingPanel, { set: { providers: [] } })
      .compileComponents();

    state = TestBed.inject(BookingChannelStateService);
    vi.spyOn(state, 'loadChannel').mockImplementation(() => {
      state.calendarDataReady.set(true);
      state.loading.set(false);
    });
    state.calendarMonth.set(new Date(2026, 11, 1));
    state.workerQuotesByCabinId.set({ 1: blackGumDec2026WorkerQuote() });
    state.channelPayload.set({
      channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: false },
      organization: {
        capacity_groups: [{ id: 'capacity-main', name: { default: 'Guests' }, max: 4, min: 1 }],
      },
      products: [
        {
          id: BLACK_GUM_PRODUCT_ID,
          cabinId: 1,
          name: { default: 'Black Gum Getaway' },
          capacity: { 'capacity-main': { min: 1, max: 4 } },
          services: [],
        },
      ],
      availability: [],
    } as never);

    fixture = TestBed.createComponent(BookingPanel);
    fixture.componentRef.setInput('cabinId', 1);
    fixture.componentRef.setInput('nightlyFrom', 132);
    state.setSingleProductForCabin(1);
    state.seedOccupancy(BLACK_GUM_PRODUCT_ID);
    state.calendarDataReady.set(true);
    state.loading.set(false);
    fixture.detectChanges();
  });

  it('shows reserved-range notice after refused Dec 23–26 DOM clicks', () => {
    dayButton(fixture, 23).click();
    fixture.detectChanges();
    dayButton(fixture, 26).click();
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(RESERVED_STAY_RANGE_NOTICE);
    expect(state.checkOut()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Select check-out');
  });

  it('after refused range, completes Dec 14–16 via DOM clicks', () => {
    dayButton(fixture, 23).click();
    fixture.detectChanges();
    dayButton(fixture, 26).click();
    fixture.detectChanges();

    dayButton(fixture, 14).click();
    fixture.detectChanges();
    expect(state.checkIn()?.getDate()).toBe(14);
    expect(state.rangeConflictError()).toBeNull();

    dayButton(fixture, 16).click();
    fixture.detectChanges();
    expect(state.checkOut()?.getDate()).toBe(16);
    expect(state.nights()).toBe(2);
  });

  it('completes Dec 10 → Dec 24 check-out on first reserved night after prior completed stay', () => {
    dayButton(fixture, 7).click();
    fixture.detectChanges();
    dayButton(fixture, 9).click();
    fixture.detectChanges();
    expect(state.checkOut()?.getDate()).toBe(9);

    dayButton(fixture, 10).click();
    fixture.detectChanges();
    const checkout = dayButton(fixture, 24);
    expect(checkout.disabled).toBe(false);
    checkout.click();
    fixture.detectChanges();

    expect(state.checkIn()?.getDate()).toBe(10);
    expect(state.checkOut()?.getDate()).toBe(24);
    expect(state.rangeConflictError()).toBeNull();
  });
});