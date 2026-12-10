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
import {
  BookingmoodCartItemRequest,
  BookingmoodCartValidateItem,
} from '../../../core/booking/channel/bookingmood-channel.types';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomCheckoutSummary } from './custom-checkout-summary';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
const CABIN_1 = CABIN_CONFIG.cabins[0]!;
const CABIN_2 = CABIN_CONFIG.cabins[1]!;
/** Mock ids: the live Bookingmood cleaning / pet services and tax are not created yet. */
const PET_ID = 'svc-pet-mock';
const CLEANING_ID = 'svc-cleaning-mock';
const SERVICES = [
  { id: 'svc-name', type: 'name', label: { default: 'Name' } },
  { id: 'svc-email', type: 'email', label: { default: 'Email' } },
  { id: 'svc-phone', type: 'phone', label: { default: 'Phone' } },
  { id: CLEANING_ID, type: 'fee', label: { default: 'Cleaning fee' }, tax_ids: ['tax-mock'] },
  { id: PET_ID, type: 'checkbox', label: { default: 'Bringing a pet?' }, tax_ids: ['tax-mock'] },
];

function product(cabinId: number, name: string) {
  return {
    id: BOOKINGMOOD_PRODUCT_IDS[cabinId]!,
    name: { default: name },
    capacity: { [GROUP_ID]: { min: 1, max: 4 } },
    services: SERVICES,
  };
}

/** Mocked validate: $140 rent + $75 cleaning per cabin, + $50 with a pet; 9.5% tax in cents. */
function mockValidate(items: BookingmoodCartItemRequest[], withLines = true) {
  return {
    cartValid: true,
    items: items.map((item): BookingmoodCartValidateItem => {
      const pet = item.form_values[PET_ID] === true;
      const subtotal = 14000 + 7500 + (pet ? 5000 : 0);
      const tax = Math.round(subtotal * 0.095);
      return {
        id: item.id,
        valid: true,
        availabilityMatch: true,
        occupancyMatch: true,
        price: {
          currency: 'USD',
          deposit: 0,
          subtotal,
          tax,
          total: subtotal + tax,
          lines: withLines
            ? [
                { amount: 14000, fee_type: 'fee', item_type: 'rent', name: { default: 'Rent' } },
                {
                  amount: 7500,
                  item_type: 'service',
                  name: { default: 'Cleaning fee' },
                  service_id: CLEANING_ID,
                },
                ...(pet
                  ? [
                      {
                        amount: 5000,
                        item_type: 'service',
                        name: { default: 'Pet fee' },
                        service_id: PET_ID,
                      },
                    ]
                  : []),
              ]
            : [],
        },
      };
    }),
  };
}

function workerCabins() {
  return CABIN_CONFIG.cabins.map((cabin) => ({
    cabinId: cabin.id,
    nightlyRate: 140,
    totalPrice: 140,
    currency: 'USD',
    available: true,
    days: { '2026-12-07': 'available', '2026-12-08': 'available' },
    dayRates: { '2026-12-07': { price: 140, minStay: 1 } },
    minNights: 1,
    cleaningFee: 0,
    availabilityState: 'ok',
  }));
}

@Component({ selector: 'app-blank-route', template: '', standalone: true })
class BlankRoute {}

describe('CustomCheckoutSummary cleaning fee, per-cabin pet fee and tax', () => {
  const useCustomBookingComponents = environment.useCustomBookingComponents;
  let validateSpy: ReturnType<typeof vi.spyOn>;
  let cartCheckoutSpy: ReturnType<typeof vi.spyOn>;
  let withLines: boolean;

  beforeEach(() => {
    sessionStorage.clear();
    withLines = true;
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
      .mockImplementation(
        async (_channelId: string, items: BookingmoodCartItemRequest[]) =>
          mockValidate(items, withLines) as never,
      );
    // Never reaches Bookingmood: checkout stays in flight, pay is refused.
    cartCheckoutSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'cartCheckout')
      .mockImplementation(() => new Promise(() => undefined));
    vi.spyOn(BookingmoodChannelClient.prototype, 'payBooking').mockRejectedValue(
      new Error('blocked'),
    );
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
    environment.useCustomBookingComponents = useCustomBookingComponents;
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  async function render(petServiceId = '') {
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
            fetchAvailability: vi.fn(() => of({ cabins: workerCabins(), bookingEnabled: true })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const channel = TestBed.inject(BookingChannelStateService);
    channel.petServiceId.set(petServiceId);
    const group = TestBed.inject(BookingStateService);
    vi.spyOn(group, 'revalidateSavedCart').mockImplementation((done) => done?.());
    group.bookingEnabled.set(true);
    const arrival = new Date(2026, 11, 7);
    const departure = new Date(2026, 11, 8);
    group.replaceCabinSelections({
      [CABIN_1.id]: { cabinId: CABIN_1.id, arrival, departure },
      [CABIN_2.id]: { cabinId: CABIN_2.id, arrival, departure },
    });
    group.cabinGuestCounts.set({ [CABIN_1.id]: 2, [CABIN_2.id]: 2 });
    const fixture = TestBed.createComponent(CustomCheckoutSummary);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(channel.hasValidatedPricing()).toBe(true));
    fixture.detectChanges();
    return { fixture, channel, el: fixture.nativeElement as HTMLElement };
  }

  const desktopCard = (el: HTMLElement) =>
    el.querySelector('.rr-co__aside app-checkout-stay-summary') as HTMLElement;

  function summaryLines(el: HTMLElement): (string | undefined)[][] {
    return Array.from(desktopCard(el).querySelectorAll('.rr-co-sum__ln')).map((row) =>
      Array.from(row.children).map((cell) => cell.textContent?.trim()),
    );
  }

  const total = (el: HTMLElement) =>
    desktopCard(el).querySelector('.rr-co-sum__tot')?.textContent?.trim();

  const petBoxes = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLInputElement>('.rr-guest__pet input[type="checkbox"]'));

  it('renders nightly subtotal, cleaning × cabins, tax and total from the mocked lines', async () => {
    const { el } = await render();
    const prices = Array.from(desktopCard(el).querySelectorAll('.rr-co-sum__price')).map((p) =>
      p.textContent?.trim(),
    );
    expect(prices).toEqual(['$140', '$140']);
    // 2 × 21500 cents, tax 2 × 2043 cents (as Bookingmood returned it).
    expect(summaryLines(el)).toEqual([
      ['Nightly subtotal · 2 cabins', '$280'],
      ['Cleaning fee × 2', '$150'],
      ['Tax', '$40.86'],
    ]);
    expect(total(el)).toBe('$470.86');
    expect(desktopCard(el).textContent).not.toContain('Taxes & fees');
  });

  it('falls back to subtotal, "Taxes & fees" and total when Bookingmood returns no lines', async () => {
    withLines = false;
    const { el } = await render();
    expect(summaryLines(el)).toEqual([
      ['Subtotal · 2 cabins', '$430'],
      ['Taxes & fees', '$40.86'],
    ]);
    expect(total(el)).toBe('$470.86');
    expect(el.querySelector('[data-testid="fee-line"], [data-testid="tax-line"]')).toBeNull();
  });

  it('hides the pet option when no pet service id is configured (production today)', async () => {
    const { el } = await render('');
    expect(el.querySelector('[data-testid="pet-options"]')).toBeNull();
    expect(petBoxes(el)).toEqual([]);
    for (const call of validateSpy.mock.calls) {
      for (const item of call[1] as BookingmoodCartItemRequest[]) {
        expect(item.form_values[PET_ID]).toBeUndefined();
      }
    }
  });

  it('per-cabin pet box re-validates and adds the pet fee for that cabin only', async () => {
    const { el, fixture, channel } = await render(PET_ID);
    const boxes = petBoxes(el);
    expect(boxes.length).toBe(2);
    expect(
      Array.from(el.querySelectorAll('.rr-guest__pet label')).map((l) =>
        l.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Bringing a pet? Black Gum Getaway', 'Bringing a pet? Dogwood Den']);
    validateSpy.mockClear();

    boxes[1]!.checked = true;
    boxes[1]!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(validateSpy).toHaveBeenCalledTimes(1);
    const sent = validateSpy.mock.calls[0]![1] as BookingmoodCartItemRequest[];
    expect(sent.map((item) => item.form_values[PET_ID])).toEqual([undefined, true]);
    await vi.waitFor(() => expect(channel.hasValidatedPricing()).toBe(true));
    fixture.detectChanges();

    // 21500 + 26500 cents; tax 2043 + 2518 cents.
    expect(summaryLines(el)).toEqual([
      ['Nightly subtotal · 2 cabins', '$280'],
      ['Cleaning fee × 2', '$150'],
      ['Pet fee', '$50'],
      ['Tax', '$45.61'],
    ]);
    expect(total(el)).toBe('$525.61');
  });

  it('submitting sends checkout the same form_values that were validated', async () => {
    const { el, fixture, channel } = await render(PET_ID);
    const box = petBoxes(el)[0]!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(channel.hasValidatedPricing()).toBe(true));
    fixture.detectChanges();

    const set = (selector: string, value: string) => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('#rr-guest-name', 'Pat Guest');
    set('#rr-guest-email', 'pat@example.com');
    set('#rr-guest-phone', '555-0100');
    fixture.detectChanges();
    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();

    await vi.waitFor(() => expect(cartCheckoutSpy).toHaveBeenCalledTimes(1));
    const validated = validateSpy.mock.calls.at(-1)![1] as BookingmoodCartItemRequest[];
    const checkedOut = cartCheckoutSpy.mock.calls[0]![1] as BookingmoodCartItemRequest[];
    expect(checkedOut.map((item) => item.form_values)).toEqual(
      validated.map((item) => item.form_values),
    );
    expect(checkedOut[0]!.form_values).toEqual({
      'svc-name': 'Pat Guest',
      'svc-email': 'pat@example.com',
      'svc-phone': '555-0100',
      [PET_ID]: true,
    });
    expect(checkedOut[1]!.form_values[PET_ID]).toBeUndefined();
  });
});
