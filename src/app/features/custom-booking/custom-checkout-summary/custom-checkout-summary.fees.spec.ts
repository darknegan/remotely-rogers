import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { environment } from '../../../../environments/environment';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import {
  CHECKOUT_PRICE_CHANGED_TITLE,
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_PRICE_CHANGED_MESSAGE,
} from '../../../core/booking/channel/booking-channel-guest-messages';
import { CheckoutTurnstileService } from '../../../core/booking/channel/checkout-turnstile.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { BookingmoodCartItemRequest } from '../../../core/booking/channel/bookingmood-channel.types';
import { BookingApiService } from '../../../core/services/booking-api.service';
import {
  MOCK_CLEANING_SERVICE_ID,
  MOCK_PET_SERVICE_ID,
  mockValidateWithFees,
} from '../../../testing/mock-cart-validate-fees';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomCheckoutSummary } from './custom-checkout-summary';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
const CABIN_1 = CABIN_CONFIG.cabins[0]!;
const CABIN_2 = CABIN_CONFIG.cabins[1]!;
const PET_ID = MOCK_PET_SERVICE_ID;
const CLEANING_ID = MOCK_CLEANING_SERVICE_ID;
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

/** Mocked validate: the recorded 2-night rent line + $75 cleaning (+ $50 pet) per cabin; see the helper. */
function mockValidate(items: BookingmoodCartItemRequest[], withLines = true) {
  const answer = mockValidateWithFees(items);
  if (!withLines) {
    for (const item of answer.items) {
      item.price!.lines = [];
    }
  }
  return answer;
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

const checkoutTurnstileToken = signal('test-turnstile-token');

describe('CustomCheckoutSummary cleaning fee, per-cabin pet fee and tax', () => {
  const useCustomBookingComponents = environment.useCustomBookingComponents;
  let validateSpy: ReturnType<typeof vi.spyOn>;
  let cartCheckoutSpy: ReturnType<typeof vi.spyOn>;
  let withLines: boolean;

  beforeEach(() => {
    sessionStorage.clear();
    checkoutTurnstileToken.set('test-turnstile-token');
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
          provide: CheckoutTurnstileService,
          useValue: {
            token: checkoutTurnstileToken,
            errored: signal(false),
            ready: signal(true),
            mount: vi.fn().mockResolvedValue(undefined),
            reset: vi.fn(() => checkoutTurnstileToken.set('test-turnstile-token')),
            destroy: vi.fn(),
          },
        },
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
    const departure = new Date(2026, 11, 9);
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
    expect(prices).toEqual(['$264', '$264']);
    // Two nights per cabin (13200 × 2) + 7500 cleaning = 33900 cents each, tax 2 × 3221 as Bookingmood returned it.
    expect(summaryLines(el)).toEqual([
      ['Nightly subtotal · 2 cabins', '$528'],
      ['Cleaning fee × 2', '$150'],
      ['Tax', '$64.42'],
    ]);
    expect(total(el)).toBe('$742.42');
    expect(desktopCard(el).textContent).not.toContain('Taxes & fees');
  });

  it('falls back to subtotal, "Taxes & fees" and total when Bookingmood returns no lines', async () => {
    withLines = false;
    const { el } = await render();
    expect(summaryLines(el)).toEqual([
      ['Subtotal · 2 cabins', '$678'],
      ['Taxes & fees', '$64.42'],
    ]);
    expect(total(el)).toBe('$742.42');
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

    // 33900 + 38900 cents; tax 3221 + 3696 cents.
    expect(summaryLines(el)).toEqual([
      ['Nightly subtotal · 2 cabins', '$528'],
      ['Cleaning fee × 2', '$150'],
      ['Pet fee', '$50'],
      ['Tax', '$69.17'],
    ]);
    expect(total(el)).toBe('$797.17');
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

  it('rows always add up: the card sums to its total, in cents', async () => {
    const { el } = await render();
    const money = (text: string | undefined) =>
      Math.round(Number(text!.replace(/[$,]/g, '')) * 100);
    const rows = summaryLines(el).map(([, value]) => money(value));
    expect(rows.reduce((sum, cents) => sum + cents, 0)).toBe(money(total(el)));
  });

  it('falls back, with no fee rows, when Bookingmood returns a line the card does not know (a coupon)', async () => {
    validateSpy.mockImplementation(
      async (_channelId: string, items: BookingmoodCartItemRequest[]) => {
        const answer = mockValidate(items);
        for (const item of answer.items) {
          item.price!.lines!.push({
            amount: -6400,
            fee_type: 'fee',
            item_type: 'coupon',
            name: { default: 'Coupon' },
            quantity: 1,
          });
          item.price!.subtotal -= 6400;
          item.price!.total -= 6400;
        }
        return answer as never;
      },
    );
    const { el } = await render();
    expect(summaryLines(el).map(([label]) => label)).toEqual([
      'Subtotal · 2 cabins',
      'Taxes & fees',
    ]);
    expect(desktopCard(el).textContent).not.toContain('Coupon');
    expect(el.querySelector('[data-testid="fee-line"]')).toBeNull();
  });

  it('the price-changed notice is not followed by "Call us at"', async () => {
    const { el, fixture, channel } = await render();
    channel.checkoutError.set(GUEST_PRICE_CHANGED_MESSAGE);
    fixture.detectChanges();
    const callout = el.querySelector('.rr-co-callout--warn') as HTMLElement;
    expect(callout.querySelector('h4')?.textContent?.trim()).toBe(CHECKOUT_PRICE_CHANGED_TITLE);
    expect(callout.textContent).toContain(GUEST_PRICE_CHANGED_MESSAGE);
    expect(callout.textContent).not.toContain('Call us');
    expect(callout.querySelector('a')).toBeNull();
  });

  it('other checkout errors still end with the phone number', async () => {
    const { el, fixture, channel } = await render();
    channel.checkoutError.set(GUEST_CHECKOUT_START_FAILED_MESSAGE);
    fixture.detectChanges();
    const callout = el.querySelector('.rr-co-callout--warn') as HTMLElement;
    expect(callout.textContent).toContain('Call us at');
    expect(callout.querySelector('a[href^="tel:"]')).toBeTruthy();
  });
});
