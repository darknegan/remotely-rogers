import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { environment } from '../../../../environments/environment';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import {
  CHECKOUT_ALREADY_PAID_TITLE,
  CHECKOUT_CHECK_FAILED_TITLE,
  CHECKOUT_FAILED_TITLE,
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_CHECKOUT_UNCONFIRMED_MESSAGE,
  guestBookingAlreadyPaidMessage,
  guestBookingCheckFailedMessage,
  guestBookingNoLongerPendingMessage,
  guestBookingReleaseFailedMessage,
  guestPaymentLinkFailedMessage,
} from '../../../core/booking/channel/booking-channel-guest-messages';
import { CheckoutTurnstileService } from '../../../core/booking/channel/checkout-turnstile.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { BookingmoodChannelClient } from '../../../core/booking/channel/bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { BookingmoodCartValidateItem } from '../../../core/booking/channel/bookingmood-channel.types';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { CustomCheckoutSummary } from './custom-checkout-summary';

const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
const CABIN_1 = CABIN_CONFIG.cabins[0]!;
const CABIN_2 = CABIN_CONFIG.cabins[1]!;
const SERVICES = [
  { id: 'svc-name', type: 'name', label: { default: 'Name' } },
  { id: 'svc-email', type: 'email', label: { default: 'Email' } },
  { id: 'svc-phone', type: 'phone', label: { default: 'Phone' } },
];

function product(cabinId: number, name: string) {
  return {
    id: BOOKINGMOOD_PRODUCT_IDS[cabinId]!,
    name: { default: name },
    capacity: { [GROUP_ID]: { min: 1, max: 4 } },
    services: SERVICES,
  };
}

/** Deliberately not the mock's example figures: the card must show whatever validate returns. */
const VALIDATED: BookingmoodCartValidateItem[] = [
  {
    id: 'item-1',
    valid: true,
    availabilityMatch: true,
    occupancyMatch: true,
    price: { currency: 'USD', subtotal: 14700, tax: 1029, total: 15729, deposit: 0 },
  },
  {
    id: 'item-2',
    valid: true,
    availabilityMatch: true,
    occupancyMatch: true,
    price: { currency: 'USD', subtotal: 15500, tax: 1085, total: 16585, deposit: 0 },
  },
];

/** Worker availability for the stay: every cabin open on Dec 7, 2026. */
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

describe('CustomCheckoutSummary (combined details + review page, six designed states)', () => {
  const useCustomBookingComponents = environment.useCustomBookingComponents;
  let bookingEnabled: boolean;
  let channelBookable: boolean;
  let cartCheckoutSpy: ReturnType<typeof vi.spyOn>;
  let validateSpy: ReturnType<typeof vi.spyOn>;
  let payBookingSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sessionStorage.clear();
    checkoutTurnstileToken.set('test-turnstile-token');
    bookingEnabled = true;
    channelBookable = true;
    environment.bookingmoodChannelBookingEnabled = true;
    environment.useCustomBookingComponents = true;
    vi.spyOn(BookingmoodChannelClient.prototype, 'getChannel').mockImplementation(
      async () =>
        ({
          channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: channelBookable },
          organization: { capacity_groups: [{ id: GROUP_ID }] },
          products: [product(CABIN_1.id, 'Black Gum Getaway'), product(CABIN_2.id, 'Dogwood Den')],
        }) as never,
    );
    // Validate stays in flight unless a test resolves it.
    validateSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'validateCart')
      .mockImplementation(() => new Promise(() => undefined));
    // Never reaches Bookingmood: checkout / pay are always stubbed here.
    cartCheckoutSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'cartCheckout')
      .mockImplementation(() => new Promise(() => undefined));
    payBookingSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'payBooking')
      .mockRejectedValue(new Error('blocked'));
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
    environment.useCustomBookingComponents = useCustomBookingComponents;
    vi.restoreAllMocks();
    // BookingStateService persists the seeded cart; don't leak it into other specs.
    sessionStorage.clear();
  });

  async function render() {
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
            fetchAvailability: vi.fn(() => of({ cabins: workerCabins(), bookingEnabled })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const group = TestBed.inject(BookingStateService);
    // Keep the seeded cart: the real revalidation would drop it against an empty availability response.
    vi.spyOn(group, 'revalidateSavedCart').mockImplementation((done) => done?.());
    group.bookingEnabled.set(bookingEnabled);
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
    fixture.detectChanges();
    const channel = TestBed.inject(BookingChannelStateService);
    return { fixture, channel, el: fixture.nativeElement as HTMLElement };
  }

  function stateOf(el: HTMLElement): string | null {
    return el.querySelector('section.rr-co')?.getAttribute('data-state') ?? null;
  }

  function submitButton(el: HTMLElement): HTMLButtonElement {
    return el.querySelector('button[type="submit"]') as HTMLButtonElement;
  }

  function desktopCard(el: HTMLElement): HTMLElement {
    return el.querySelector('.rr-co__aside app-checkout-stay-summary') as HTMLElement;
  }

  function steps(el: HTMLElement) {
    return Array.from(el.querySelectorAll('.rr-booking-progress__step')).map((li) => ({
      label: li.querySelector('.rr-booking-progress__label')?.childNodes[0]?.textContent?.trim(),
      active: li.classList.contains('is-active'),
      done: li.classList.contains('is-done'),
    }));
  }

  function fillForm(el: HTMLElement, fixture: { detectChanges(): void }) {
    const set = (selector: string, value: string) => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('#rr-guest-name', 'Pat Guest');
    set('#rr-guest-email', 'pat@example.com');
    set('#rr-guest-phone', '555-0100');
    fixture.detectChanges();
  }

  async function renderValidated() {
    validateSpy.mockResolvedValue({ items: VALIDATED, cartValid: true });
    const view = await render();
    await vi.waitFor(() => expect(view.channel.hasValidatedPricing()).toBe(true));
    view.fixture.detectChanges();
    return view;
  }

  it('loading/validating: form renders immediately, prices are skeletons, Continue reads "Checking price…"', async () => {
    const { el, channel } = await render();
    expect(channel.validating()).toBe(true);
    expect(stateOf(el)).toBe('loading');
    expect(el.querySelectorAll('.rr-guest input').length).toBe(3);
    expect(el.querySelector('.rr-co__eyebrow')?.textContent?.trim()).toBe(
      'Step 2 of 4 · Your details',
    );
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Almost there');
    expect(steps(el).map((s) => s.label)).toEqual(['Dates', 'Details', 'Review', 'Payment']);
    expect(steps(el)[1]).toMatchObject({ active: true });
    expect(steps(el)[0]).toMatchObject({ done: true });

    const card = desktopCard(el);
    expect(card.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(card.querySelectorAll('.rr-sk').length).toBeGreaterThan(0);
    expect(card.querySelector('.rr-co-sum__dates')?.textContent?.trim()).toBe(
      'Mon, Dec 7, 2026 · 1 night',
    );
    expect(card.textContent).toContain('Check-in 3:00 PM · Check-out 11:00 AM · 4 guests');
    expect(card.querySelector('.rr-co-sum__price, .rr-co-sum__v, .rr-co-sum__tot')).toBeNull();

    expect(submitButton(el).disabled).toBe(true);
    expect(submitButton(el).textContent?.trim()).toBe('Checking price…');
    expect(el.textContent).toContain('Confirming live price and availability');
  });

  it('ready: shows the real validated cabin prices, subtotal, taxes and total, and enables Continue', async () => {
    const { el, fixture } = await renderValidated();
    fillForm(el, fixture);
    expect(stateOf(el)).toBe('ready');
    expect(el.querySelector('.rr-co__eyebrow')?.textContent?.trim()).toBe('Step 3 of 4 · Review');
    expect(steps(el)[2]).toMatchObject({ active: true });

    const card = desktopCard(el);
    const prices = Array.from(card.querySelectorAll('.rr-co-sum__price')).map((p) =>
      p.textContent?.trim(),
    );
    expect(prices).toEqual(['$147', '$155']);
    const lines = Array.from(card.querySelectorAll('.rr-co-sum__ln')).map((row) =>
      Array.from(row.children).map((cell) => cell.textContent?.trim()),
    );
    expect(lines).toEqual([
      ['Subtotal · 2 cabins', '$302'],
      ['Taxes & fees', '$21.14'],
    ]);
    expect(card.querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('$323.14');
    // Never the mock's example figures.
    expect(el.textContent).not.toContain('$285.12');
    expect(el.textContent).not.toContain('$21.12');

    expect(submitButton(el).disabled).toBe(false);
    expect(submitButton(el).textContent?.trim()).toBe('Continue to secure payment');
    expect(el.textContent).toContain("You'll enter your card on Stripe's secure page.");
    expect(el.textContent).toContain('Paid securely through Stripe — we never see your card');
    expect(el.querySelector('input[autocomplete^="cc-"], iframe')).toBeNull();
  });

  it('ready: hides the taxes row when validate returns no taxes or fees', async () => {
    validateSpy.mockResolvedValue({
      items: VALIDATED.map((row) => ({
        ...row,
        price: { ...row.price!, tax: 0, total: row.price!.subtotal },
      })),
      cartValid: true,
    });
    const { el, channel, fixture } = await render();
    await vi.waitFor(() => expect(channel.hasValidatedPricing()).toBe(true));
    fixture.detectChanges();
    const card = desktopCard(el);
    expect(card.textContent).not.toContain('Taxes & fees');
    expect(card.querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('$302');
  });

  it('mobile summary: collapsed card with "+1" badge and a breakdown toggle', async () => {
    const { el, fixture } = await renderValidated();
    const msum = el.querySelector('.rr-co__msum') as HTMLElement;
    expect(msum.querySelector('.rr-co-msum__badge')?.textContent?.trim()).toBe('+1');
    expect(msum.querySelector('.rr-co-msum__names')?.textContent?.trim()).toBe(
      'Black Gum Getaway + Dogwood Den',
    );
    expect(msum.querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('$323.14');
    const toggle = msum.querySelector('.rr-co-msum__toggle') as HTMLButtonElement;
    expect(toggle.textContent).toContain('View breakdown');
    expect(msum.querySelector('.rr-co-sum__price')).toBeNull();
    expect(toggle.getAttribute('aria-controls')).toBe('rr-co-msum-breakdown');
    const breakdown = msum.querySelector('#rr-co-msum-breakdown') as HTMLElement;
    expect(breakdown).toBeTruthy();
    expect(breakdown.hasAttribute('hidden')).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('Hide breakdown');
    expect(breakdown.hasAttribute('hidden')).toBe(false);
    expect(msum.querySelectorAll('.rr-co-sum__price').length).toBe(2);
  });

  it('price failed (valid: false): warning callout, dashes, Continue disabled, Try again re-runs validate only', async () => {
    validateSpy.mockResolvedValue({
      items: VALIDATED.map((row) => ({ ...row, valid: false })),
      cartValid: false,
    });
    const { el, channel, fixture } = await render();
    await vi.waitFor(() => expect(channel.validating()).toBe(false));
    fixture.detectChanges();
    fillForm(el, fixture);

    expect(stateOf(el)).toBe('price-failed');
    const callout = el.querySelector('.rr-co-callout--warn') as HTMLElement;
    expect(callout.textContent).toContain("We couldn't load a price for this stay.");
    expect(callout.textContent).toContain(
      'Your details are saved. Try again, or call us at 479-440-5011.',
    );
    const card = desktopCard(el);
    expect(card.querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('—');
    expect(card.querySelector('.rr-co-sum__tot-row.is-dashed')).toBeTruthy();
    expect(card.textContent).not.toContain('$1');
    expect(submitButton(el).disabled).toBe(true);
    expect(el.textContent).not.toContain('Paid securely through Stripe');

    const retry = vi.spyOn(channel, 'retryPricingLoad');
    validateSpy.mockClear();
    (callout.querySelector('button') as HTMLButtonElement).click();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(validateSpy).toHaveBeenCalledTimes(1);
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('price failed when the channel itself cannot load: Try again reloads the channel, never checkout', async () => {
    vi.mocked(BookingmoodChannelClient.prototype.getChannel).mockRejectedValue(
      new Error('offline'),
    );
    const { el, channel, fixture } = await render();
    await vi.waitFor(() => expect(channel.error()).not.toBeNull());
    fixture.detectChanges();
    expect(stateOf(el)).toBe('price-failed');
    const load = vi.spyOn(channel, 'loadChannel');
    (el.querySelector('.rr-co-callout--warn button') as HTMLButtonElement).click();
    expect(load).toHaveBeenCalledTimes(1);
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('not bookable (reservations off): brass notice, prices in full, Continue disabled and checkout never called', async () => {
    bookingEnabled = false;
    validateSpy.mockResolvedValue({ items: VALIDATED, cartValid: true });
    const { el, channel, fixture } = await render();
    await vi.waitFor(() => expect(channel.hasValidatedPricing()).toBe(true));
    fixture.detectChanges();
    fillForm(el, fixture);

    expect(stateOf(el)).toBe('not-bookable');
    const callout = el.querySelector('.rr-co-callout') as HTMLElement;
    expect(callout.classList).not.toContain('rr-co-callout--warn');
    expect(callout.textContent).toContain('Online booking unavailable');
    expect(callout.textContent).toContain('479-440-5011');
    expect(callout.textContent).toContain('Jeff@remotelyrogers.com');
    expect(desktopCard(el).querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('$323.14');
    expect(submitButton(el).disabled).toBe(true);
    expect(el.textContent).not.toContain('Paid securely through Stripe');
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('not bookable (channel bookable: false): same notice, checkout never called', async () => {
    channelBookable = false;
    const { el, fixture } = await renderValidated();
    fillForm(el, fixture);
    expect(stateOf(el)).toBe('not-bookable');
    expect(submitButton(el).disabled).toBe(true);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('handoff (checkingOut): "Heading to payment", Stripe callout, Payment step, read-only fields, one checkout call', async () => {
    const { el, fixture } = await renderValidated();
    fillForm(el, fixture);
    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(stateOf(el)).toBe('handoff');

    // The details were typed after the price was validated, so the exact checkout payload is
    // validated once more first; checkout follows once that validate confirms the same total.
    await vi.waitFor(() => expect(cartCheckoutSpy).toHaveBeenCalledTimes(1));
    fixture.detectChanges();
    expect(cartCheckoutSpy.mock.calls[0]![1]).toEqual(validateSpy.mock.calls.at(-1)![1]);
    expect(stateOf(el)).toBe('handoff');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Heading to payment');
    expect(el.querySelector('.rr-co__eyebrow')?.textContent?.trim()).toBe('Step 4 of 4 · Payment');
    expect(steps(el)[3]).toMatchObject({ active: true });
    expect(
      steps(el)
        .slice(0, 3)
        .every((s) => s.done),
    ).toBe(true);
    const callout = el.querySelector('.rr-co-callout--handoff') as HTMLElement;
    expect(callout.textContent).toContain('Taking you to Stripe');
    expect(callout.textContent).toContain(
      "You'll finish payment on Stripe's secure page in a moment.",
    );
    expect(submitButton(el).textContent?.trim()).toBe('Taking you to secure payment…');
    expect(submitButton(el).disabled).toBe(true);
    expect(
      Array.from(el.querySelectorAll('.rr-guest input')).every(
        (i) => (i as HTMLInputElement).readOnly,
      ),
    ).toBe(true);
    expect(desktopCard(el).querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('$323.14');
  });

  it('checkout failed: safer fallback copy (no "second booking" claim), primary Try again, prices shown', async () => {
    cartCheckoutSpy.mockRejectedValue(new Error('network'));
    const { el, channel, fixture } = await renderValidated();
    fillForm(el, fixture);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await vi.waitFor(() =>
      expect(channel.checkoutError()).toBe(GUEST_CHECKOUT_START_FAILED_MESSAGE),
    );
    fixture.detectChanges();

    expect(stateOf(el)).toBe('checkout-failed');
    const callout = el.querySelector('.rr-co-callout--warn') as HTMLElement;
    expect(callout.getAttribute('role')).toBe('alert');
    expect(callout.textContent).toContain("We couldn't start your payment.");
    expect(callout.textContent).toContain(GUEST_CHECKOUT_START_FAILED_MESSAGE);
    expect(callout.textContent).not.toContain(
      "You haven't been charged yet. If this keeps happening, call us at",
    );
    expect(el.textContent).not.toContain('Details:');
    expect(submitButton(el).textContent?.trim()).toBe('Try again');
    expect(submitButton(el).disabled).toBe(false);
    expect(desktopCard(el).querySelector('.rr-co-sum__tot')?.textContent?.trim()).toBe('$323.14');
    expect(payBookingSpy).not.toHaveBeenCalled();
  });

  it('checkout failed after a booking exists: Try again reuses the booking and never re-POSTs checkout', async () => {
    cartCheckoutSpy.mockResolvedValue({
      booking_id: 'b-1',
      secret: 's-1',
      reference: 'RR-42',
      payment_url: 'https://evil.example/pay',
    });
    const { el, channel, fixture } = await renderValidated();
    fillForm(el, fixture);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(channel.checkoutError()).not.toBeNull());
    fixture.detectChanges();
    expect(stateOf(el)).toBe('checkout-failed');
    expect(el.querySelector('.rr-co-callout--warn')?.textContent).toContain(
      'Your booking reference is RR-42.',
    );

    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(payBookingSpy).toHaveBeenCalledTimes(1));
    expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the cancellation policy as a clearly marked placeholder', async () => {
    const { el } = await render();
    const placeholder = el.querySelector('[data-placeholder="cancellation-policy"]');
    expect(placeholder?.textContent?.trim()).toBe(
      'Cancellations at least 48 hours before check-in receive a full refund; cancellations within 48 hours of check-in are charged one night.',
    );
  });

  it('B1: the checkout-failed callout renders every #55 checkoutError message (role=alert)', async () => {
    const { el, channel, fixture } = await renderValidated();
    const messages = [
      GUEST_CHECKOUT_UNCONFIRMED_MESSAGE,
      guestBookingNoLongerPendingMessage('RR-99'),
      guestBookingAlreadyPaidMessage('RR-99'),
      guestBookingReleaseFailedMessage('RR-99'),
      guestBookingCheckFailedMessage('RR-99'),
      guestPaymentLinkFailedMessage('RR-99'),
      GUEST_CHECKOUT_START_FAILED_MESSAGE,
    ];
    for (const message of messages) {
      channel.checkoutError.set(message);
      fixture.detectChanges();
      expect(stateOf(el)).toBe('checkout-failed');
      const callout = el.querySelector('.rr-co-callout--warn') as HTMLElement;
      expect(callout.getAttribute('role')).toBe('alert');
      // The phone number is rendered as a link, so compare the text with whitespace collapsed.
      expect(callout.textContent?.replace(/\s+/g, ' ')).toContain(message);
      expect(callout.textContent).not.toContain(
        "You haven't been charged yet. If this keeps happening, call us at",
      );
    }
  });

  it('title varies: already-paid and check-failed get their own, everything else keeps the default', async () => {
    const { el, channel, fixture } = await renderValidated();
    const title = () => el.querySelector('.rr-co-callout--warn h4')?.textContent?.trim();
    const cases: [string, string][] = [
      [guestBookingAlreadyPaidMessage('RR-99'), CHECKOUT_ALREADY_PAID_TITLE],
      [guestBookingAlreadyPaidMessage(null), CHECKOUT_ALREADY_PAID_TITLE],
      [guestBookingCheckFailedMessage('RR-99'), CHECKOUT_CHECK_FAILED_TITLE],
      [guestBookingCheckFailedMessage(null), CHECKOUT_CHECK_FAILED_TITLE],
      [GUEST_CHECKOUT_UNCONFIRMED_MESSAGE, CHECKOUT_FAILED_TITLE],
      [guestBookingNoLongerPendingMessage('RR-99'), CHECKOUT_FAILED_TITLE],
      [guestBookingReleaseFailedMessage('RR-99'), CHECKOUT_FAILED_TITLE],
      [GUEST_CHECKOUT_START_FAILED_MESSAGE, CHECKOUT_FAILED_TITLE],
    ];
    for (const [message, expected] of cases) {
      channel.checkoutError.set(message);
      fixture.detectChanges();
      expect(title()).toBe(expected);
    }
  });

  it('shows the tel: link even when checkoutError is set, whether or not the message has the number', async () => {
    const { el, channel, fixture } = await renderValidated();
    for (const message of [
      GUEST_CHECKOUT_START_FAILED_MESSAGE, // no number in the text
      GUEST_CHECKOUT_UNCONFIRMED_MESSAGE, // number inline
      guestBookingAlreadyPaidMessage('RR-99'),
    ]) {
      channel.checkoutError.set(message);
      fixture.detectChanges();
      const links = el.querySelectorAll('.rr-co-callout--warn a[href="tel:4794405011"]');
      expect(links.length).toBe(1);
      expect(links[0]!.textContent?.trim()).toBe('479-440-5011');
    }
  });

  it('B1: falls back to the safer line only when checkoutError is empty, and keeps the reference line', async () => {
    const { el, channel, fixture } = await renderValidated();
    channel.bookingReference.set('RR-7');
    channel.checkoutError.set('');
    fixture.detectChanges();
    expect(stateOf(el)).toBe('checkout-failed');
    const text = el.querySelector('.rr-co-callout--warn')?.textContent ?? '';
    expect(el.querySelector('.rr-co-callout--warn')?.getAttribute('role')).toBe('alert');
    expect(text).toContain(
      "You haven't been charged yet. If this keeps happening, call us at 479-440-5011.",
    );
    expect(text).toContain('Your booking reference is RR-7.');
  });

  it('S3: canContinueToPayment is false when the channel is not bookable', async () => {
    const { el, channel, fixture } = await renderValidated();
    fillForm(el, fixture);
    expect(channel.canContinueToPayment()).toBe(true);
    channel.channelPayload.update((payload) => ({
      ...payload!,
      channel: { ...payload!.channel, bookable: false },
    }));
    fixture.detectChanges();
    expect(channel.canContinueToPayment()).toBe(false);
    expect(stateOf(el)).toBe('not-bookable');
    expect(submitButton(el).disabled).toBe(true);
    channel.channelPayload.update((payload) => ({
      ...payload!,
      channel: { ...payload!.channel, bookable: true },
    }));
    channel.channelNotBookable.set(true);
    fixture.detectChanges();
    expect(channel.canContinueToPayment()).toBe(false);
    expect(stateOf(el)).toBe('not-bookable');
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('S4: loading the page or going Back to dates clears a stale checkoutError so it cannot override loading', async () => {
    validateSpy.mockResolvedValue({ items: VALIDATED, cartValid: true });
    const { el, channel, fixture } = await renderValidated();
    channel.checkoutError.set(
      "We couldn't confirm whether your booking was started. We may have saved it.",
    );
    fixture.detectChanges();
    expect(stateOf(el)).toBe('checkout-failed');

    validateSpy.mockImplementation(() => new Promise(() => undefined));
    channel.loadChannel();
    fixture.detectChanges();
    expect(channel.checkoutError()).toBeNull();
    expect(stateOf(el)).toBe('loading');

    await vi.waitFor(() => expect(channel.channelPayload()).not.toBeNull());
    channel.checkoutError.set('stale checkout error');
    fixture.detectChanges();
    expect(stateOf(el)).toBe('checkout-failed');
    (el.querySelector('a.rr-guest__back') as HTMLAnchorElement).click();
    fixture.detectChanges();
    expect(channel.checkoutError()).toBeNull();
    expect(stateOf(el)).not.toBe('checkout-failed');
  });

  it('S5: retryPricingLoad resets channelNotBookable', async () => {
    const { el, channel, fixture } = await renderValidated();
    fillForm(el, fixture);
    channel.channelNotBookable.set(true);
    fixture.detectChanges();
    expect(stateOf(el)).toBe('not-bookable');
    validateSpy.mockImplementation(() => new Promise(() => undefined));
    channel.retryPricingLoad();
    fixture.detectChanges();
    expect(channel.channelNotBookable()).toBe(false);
    expect(stateOf(el)).toBe('loading');
  });

  it('restores focus after Try again on a price failure', async () => {
    validateSpy.mockResolvedValue({
      items: VALIDATED.map((row) => ({ ...row, valid: false })),
      cartValid: false,
    });
    const { el, channel, fixture } = await render();
    await vi.waitFor(() => expect(channel.validating()).toBe(false));
    fixture.detectChanges();
    const button = el.querySelector('.rr-co-callout__btn') as HTMLButtonElement;
    expect(button).toBeTruthy();
    const name = el.querySelector('#rr-guest-name') as HTMLInputElement;
    const focus = vi.spyOn(name, 'focus');
    validateSpy.mockImplementation(() => new Promise(() => undefined));
    button.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(focus).toHaveBeenCalled());
  });
});
