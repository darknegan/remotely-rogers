import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { environment } from '../../../../environments/environment';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { eachNight, parseDateKey, toDateKey } from '../../../core/utils/date-utils';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomCheckoutSummary } from './custom-checkout-summary';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
const CABIN_1 = CABIN_CONFIG.cabins[0]!;
const CABIN_2 = CABIN_CONFIG.cabins[1]!;

function product(cabinId: number, name: string) {
  return {
    id: BOOKINGMOOD_PRODUCT_IDS[cabinId]!,
    name: { default: name },
    capacity: { [GROUP_ID]: { min: 1, max: 4 } },
    services: [],
  };
}

/** Like the Worker: nights inside the requested window only, all open. */
function workerCabins(arrival: string, departure: string) {
  const days: Record<string, 'available'> = {};
  for (const night of eachNight(parseDateKey(arrival), parseDateKey(departure))) {
    days[toDateKey(night)] = 'available';
  }
  return CABIN_CONFIG.cabins.map((cabin) => ({
    cabinId: cabin.id,
    nightlyRate: 140,
    totalPrice: 140,
    currency: 'USD',
    available: true,
    days,
    dayRates: {},
    minNights: 1,
    cleaningFee: 0,
    availabilityState: 'ok',
  }));
}

@Component({ selector: 'app-blank-route', template: '', standalone: true })
class BlankRoute {}

/** The review page runs the real cart revalidation here (the neighbouring spec stubs it out). */
describe('CustomCheckoutSummary with cabins on different stays', () => {
  const useCustomBookingComponents = environment.useCustomBookingComponents;
  let validateSpy: ReturnType<typeof vi.spyOn>;
  let cartCheckoutSpy: ReturnType<typeof vi.spyOn>;
  let payBookingSpy: ReturnType<typeof vi.spyOn>;
  let fetchAvailability: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    environment.bookingmoodChannelBookingEnabled = true;
    environment.useCustomBookingComponents = true;
    vi.spyOn(BookingmoodChannelClient.prototype, 'getChannel').mockImplementation(
      async () =>
        ({
          channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: true },
          organization: { capacity_groups: [{ id: GROUP_ID }] },
          products: [product(CABIN_1.id, 'Black Gum Getaway'), product(CABIN_2.id, 'Dogwood Den')],
        }) as never,
    );
    validateSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'validateCart')
      .mockImplementation(() => new Promise(() => undefined));
    // Never reaches Bookingmood: checkout and pay are stubbed and asserted untouched.
    cartCheckoutSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'cartCheckout')
      .mockImplementation(() => new Promise(() => undefined));
    payBookingSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'payBooking')
      .mockRejectedValue(new Error('blocked'));
    fetchAvailability = vi.fn((params: { arrival: string; departure: string }) =>
      of({ cabins: workerCabins(params.arrival, params.departure), bookingEnabled: true }),
    );
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
    environment.useCustomBookingComponents = useCustomBookingComponents;
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  async function renderReview() {
    await TestBed.configureTestingModule({
      imports: [CustomCheckoutSummary],
      providers: [
        BookingChannelStateService,
        BookingStateService,
        provideRouter([{ path: 'group-booking', component: BlankRoute }]),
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
    }).compileComponents();

    const group = TestBed.inject(BookingStateService);
    group.replaceCabinSelections({
      [CABIN_1.id]: {
        cabinId: CABIN_1.id,
        arrival: parseDateKey('2026-12-10'),
        departure: parseDateKey('2026-12-14'), // 4 nights
      },
      [CABIN_2.id]: {
        cabinId: CABIN_2.id,
        arrival: parseDateKey('2026-12-11'),
        departure: parseDateKey('2026-12-13'), // 2 nights
      },
    });
    group.guestCount.set(4);
    group.cabinGuestCounts.set({ [CABIN_1.id]: 2, [CABIN_2.id]: 2 });

    const fixture = TestBed.createComponent(CustomCheckoutSummary);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      group,
      channel: TestBed.inject(BookingChannelStateService),
      el: fixture.nativeElement as HTMLElement,
    };
  }

  it('keeps every cabin in the "Your stay" summary with its own dates and nights', async () => {
    const { group, el } = await renderReview();

    expect(Object.keys(group.cabinSelections()).map(Number)).toEqual([CABIN_1.id, CABIN_2.id]);
    expect(group.savedCartAdjusted()).toBe(false);

    const card = el.querySelector('.rr-co__aside app-checkout-stay-summary') as HTMLElement;
    expect(card.querySelectorAll('.rr-co-sum__cab')).toHaveLength(2);
    expect(
      Array.from(card.querySelectorAll('[data-testid="cabin-stay"]')).map((node) =>
        node.textContent?.trim(),
      ),
    ).toEqual(['Dec 10 – Dec 14 (4 nights)', 'Dec 11 – Dec 13 (2 nights)']);
    expect(card.querySelector('.rr-co-sum__dates')?.textContent).toContain('dates vary by cabin');
    expect(card.textContent).toContain('2 cabins');
  });

  it("sends each cabin's own dates to cart validate, and never starts checkout", async () => {
    const { channel } = await renderReview();

    expect(channel.buildCartItems().map((item) => [item.product_id, item.interval])).toEqual([
      [BOOKINGMOOD_PRODUCT_IDS[CABIN_1.id], { start: '2026-12-10', end: '2026-12-14' }],
      [BOOKINGMOOD_PRODUCT_IDS[CABIN_2.id], { start: '2026-12-11', end: '2026-12-13' }],
    ]);
    expect(validateSpy).toHaveBeenCalled();
    const sent = validateSpy.mock.calls.at(-1)![1] as Array<{ interval: unknown }>;
    expect(sent.map((item) => item.interval)).toEqual([
      { start: '2026-12-10', end: '2026-12-14' },
      { start: '2026-12-11', end: '2026-12-13' },
    ]);
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
    expect(payBookingSpy).not.toHaveBeenCalled();
  });
});
