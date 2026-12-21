import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { environment } from '../../../../environments/environment';
import { BookingApiService } from '../../../core/services/booking-api.service';
import {
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_PRICING_UNAVAILABLE_MESSAGE,
} from '../../../core/booking/channel/booking-channel-guest-messages';
import { CheckoutTurnstileService } from '../../../core/booking/channel/checkout-turnstile.service';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import {
  BookingmoodChannelClient,
  BookingmoodChannelError,
} from '../../../core/booking/channel/bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { BookingStateService } from '../../group-booking/booking-state.service';
import { ChannelGuestForm } from './channel-guest-form';

const PRODUCT_ID = '936c1ff7-2900-410b-9ced-cc2cf6ec3b65';
const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';

const VALID_ROW = {
  id: 'item-1',
  valid: true,
  availabilityMatch: true,
  occupancyMatch: true,
  price: { currency: 'USD', subtotal: 13200, tax: 0, total: 13200, deposit: 0 },
};

@Component({ selector: 'app-blank-route', template: '', standalone: true })
class BlankRoute {}

const turnstileTokenSignal = signal('test-turnstile-token');

describe('ChannelGuestForm (combined details + payment step)', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<ChannelGuestForm>>;
  let state: BookingChannelStateService;
  let cartCheckoutSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    turnstileTokenSignal.set('test-turnstile-token');
    sessionStorage.clear();
    environment.bookingmoodChannelBookingEnabled = true;
    // Never reaches Bookingmood: checkout is always stubbed in this spec.
    cartCheckoutSpy = vi
      .spyOn(BookingmoodChannelClient.prototype, 'cartCheckout')
      .mockResolvedValue({ booking_id: 'booking-1' });
    vi.spyOn(BookingmoodChannelClient.prototype, 'validateCart').mockResolvedValue({
      items: [],
      cartValid: null,
    });
    TestBed.configureTestingModule({
      imports: [ChannelGuestForm],
      providers: [
        provideRouter([{ path: 'group-booking', component: BlankRoute }]),
        BookingChannelStateService,
        BookingStateService,
        {
          provide: CheckoutTurnstileService,
          useValue: {
            token: turnstileTokenSignal,
            errored: signal(false),
            ready: signal(true),
            mount: vi.fn().mockResolvedValue(undefined),
            reset: vi.fn(() => turnstileTokenSignal.set('test-turnstile-token')),
            destroy: vi.fn(),
          },
        },
        {
          provide: BookingApiService,
          useValue: {
            getConfig: () => CABIN_CONFIG,
            fetchAvailability: vi.fn(() => of({ cabins: [], bookingEnabled: true })),
            createCheckout: vi.fn(),
            getBookingStatus: vi.fn(),
          },
        },
      ],
    });
    state = TestBed.inject(BookingChannelStateService);
    state.channelPayload.set({
      channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: true },
      organization: { capacity_groups: [{ id: GROUP_ID }] },
      products: [
        {
          id: PRODUCT_ID,
          name: { default: 'Black Gum Getaway' },
          capacity: { [GROUP_ID]: { min: 1, max: 2 } },
          services: [
            { id: 'svc-name', type: 'name', label: { default: 'Name' } },
            { id: 'svc-email', type: 'email', label: { default: 'Email' } },
            { id: 'svc-phone', type: 'phone', label: { default: 'Phone' } },
          ],
        },
      ],
    });
    state.selectedProductIds.set([PRODUCT_ID]);
    state.seedOccupancy(PRODUCT_ID);
    const cabinId = Number(
      Object.entries(BOOKINGMOOD_PRODUCT_IDS).find(([, pid]) => pid === PRODUCT_ID)?.[0] ?? 1,
    );
    state.workerQuotesByCabinId.set({
      [cabinId]: {
        cabinId,
        totalPrice: 264,
        nightlyRate: 88,
        currency: 'USD',
        available: true,
        days: {
          '2026-12-07': 'available',
          '2026-12-08': 'available',
          '2026-12-09': 'available',
        },
        dayRates: {},
        cleaningFee: 75,
        availabilityState: 'ok',
      },
    });
    state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 10));
    state.rangeConflictError.set(null);
    state.validating.set(false);
    state.quoteLoading.set(false);
    fixture = TestBed.createComponent(ChannelGuestForm);
    fixture.detectChanges();
  });

  afterEach(() => {
    environment.bookingmoodChannelBookingEnabled = false;
    cartCheckoutSpy.mockRestore();
    sessionStorage.clear();
  });

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function continueButton(): HTMLButtonElement {
    return root().querySelector('button[type="submit"]') as HTMLButtonElement;
  }

  function markPricingValidated(): void {
    state.validatedItems.set([VALID_ROW]);
    state.cartValidateValid.set(true);
    state.validateError.set(null);
    state.rangeConflictError.set(null);
    fixture.detectChanges();
  }

  function fillForm(): void {
    const set = (id: string, value: string) => {
      const input = root().querySelector(`input[autocomplete="${id}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('name', 'Pat Guest');
    set('email', 'pat@example.com');
    set('tel', '555-0100');
    fixture.detectChanges();
  }

  it('renders the Turnstile host container', () => {
    expect(root().querySelector('[data-testid="checkout-turnstile"]')).toBeTruthy();
  });

  it('keeps Continue disabled until Turnstile provides a token', () => {
    fillForm();
    markPricingValidated();
    turnstileTokenSignal.set('');
    fixture.detectChanges();
    expect(continueButton().disabled).toBe(true);
    turnstileTokenSignal.set('test-turnstile-token');
    fixture.detectChanges();
    expect(continueButton().disabled).toBe(false);
  });

  it('renders only Name, Email and Phone (no address fields) and a Back to dates link', () => {
    expect(root().querySelector('input[autocomplete="name"]')).toBeTruthy();
    expect(root().querySelector('input[autocomplete="email"]')).toBeTruthy();
    expect(root().querySelector('input[autocomplete="tel"]')).toBeTruthy();
    expect(root().querySelectorAll('input').length).toBe(3);
    expect(
      root().querySelector('[autocomplete="street-address"], [formcontrolname="zip"], fieldset'),
    ).toBeNull();
    expect(root().textContent).toContain(
      '* Required. We use these to send your confirmation and check-in instructions.',
    );
    const back = root().querySelector('a.rr-guest__back') as HTMLAnchorElement;
    expect(back.getAttribute('href')).toBe('/group-booking');
    expect(back.textContent?.trim()).toBe('Back to dates');
    // Nothing has answered yet: the form is usable, the button waits for the price.
    expect(continueButton().textContent?.trim()).toBe('Checking price…');
    markPricingValidated();
    expect(continueButton().textContent?.trim()).toBe('Continue to secure payment');
  });

  it('renders the guest fields at first paint, before the channel payload has loaded', () => {
    state.channelPayload.set(null);
    fixture.detectChanges();
    expect(root().querySelectorAll('input').length).toBe(3);
    const labels = Array.from(root().querySelectorAll('label')).map((l) => l.textContent?.trim());
    expect(labels).toEqual(['Name *', 'Email *', 'Phone *']);
  });

  it('never renders card fields', () => {
    markPricingValidated();
    expect(root().querySelector('input[autocomplete^="cc-"], iframe')).toBeNull();
  });

  it('keeps Continue disabled until pricing is validated, even with a valid form', () => {
    fillForm();
    expect(continueButton().disabled).toBe(true);
    markPricingValidated();
    expect(continueButton().disabled).toBe(false);
  });

  it('keeps Continue disabled while the form is invalid, even with validated pricing', () => {
    markPricingValidated();
    expect(continueButton().disabled).toBe(true);
    fillForm();
    expect(continueButton().disabled).toBe(false);
    const email = root().querySelector('input[autocomplete="email"]') as HTMLInputElement;
    email.value = 'not-an-email';
    email.dispatchEvent(new Event('input'));
    email.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(continueButton().disabled).toBe(true);
    expect(root().querySelector('#rr-guest-email-help')?.textContent).toContain('valid email');
  });

  it('keeps Continue disabled when pricing is not ready (min stay) even if validate said ok', () => {
    fillForm();
    markPricingValidated();
    state.rangeConflictError.set('Those nights are reserved.');
    fixture.detectChanges();
    expect(continueButton().disabled).toBe(true);
  });

  it('loading/validating: spinner, "Checking price…" and the live-price note', () => {
    fillForm();
    state.validating.set(true);
    fixture.detectChanges();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('loading');
    expect(continueButton().disabled).toBe(true);
    expect(continueButton().textContent?.trim()).toBe('Checking price…');
    expect(continueButton().querySelector('.rr-guest__spin')).toBeTruthy();
    expect(root().querySelector('.rr-guest__note')?.textContent).toContain(
      'Confirming live price and availability',
    );
  });

  it('ready: Continue is active with the Stripe note', () => {
    fillForm();
    markPricingValidated();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('ready');
    expect(continueButton().disabled).toBe(false);
    expect(root().querySelector('.rr-guest__note')?.textContent).toContain(
      "You'll enter your card on Stripe's secure page.",
    );
  });

  it('price failed: Continue disabled and no Stripe note', () => {
    fillForm();
    state.validating.set(false);
    state.validateError.set(GUEST_PRICING_UNAVAILABLE_MESSAGE);
    fixture.detectChanges();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('price-failed');
    expect(continueButton().disabled).toBe(true);
    expect(continueButton().textContent?.trim()).toBe('Continue to secure payment');
    expect(root().querySelector('.rr-guest__note')).toBeNull();
  });

  it('starts checkout once with the entered guest values and ignores a second submit', async () => {
    let resolveCheckout!: (value: { booking_id: string }) => void;
    cartCheckoutSpy.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCheckout = resolve;
        }),
    );
    fillForm();
    markPricingValidated();

    const form = root().querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(cartCheckoutSpy).toHaveBeenCalledTimes(1);
    const items = cartCheckoutSpy.mock.calls[0]![1] as { form_values: Record<string, unknown> }[];
    expect(items[0]!.form_values).toEqual({
      'svc-name': 'Pat Guest',
      'svc-email': 'pat@example.com',
      'svc-phone': '555-0100',
    });
    expect(state.checkingOut()).toBe(true);

    // Handoff state: read-only fields, busy button, Back disabled.
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('handoff');
    expect(continueButton().disabled).toBe(true);
    expect(continueButton().classList).toContain('is-busy');
    expect(continueButton().textContent?.trim()).toBe('Taking you to secure payment…');
    const inputs = Array.from(root().querySelectorAll('input'));
    expect(inputs.every((input) => input.readOnly)).toBe(true);
    expect(root().querySelector('a.rr-guest__back')).toBeNull();
    expect((root().querySelector('button.rr-guest__back') as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(root().querySelector('.rr-guest__note')?.textContent).toContain(
      "Please don't close this tab or press Back.",
    );

    resolveCheckout({ booking_id: 'booking-1' });
    await vi.waitFor(() => expect(state.bookingId()).toBe('booking-1'));
  });

  it('maps values onto whatever service ids the channel uses, by service type', async () => {
    fillForm();
    state.channelPayload.update((payload) => ({
      ...payload!,
      products: payload!.products.map((product) => ({
        ...product,
        services: [
          { id: 'other-phone', type: 'phone', label: { default: 'Mobile' } },
          { id: 'other-name', type: 'name', label: { default: 'Full name' } },
          { id: 'other-email', type: 'email', label: { default: 'Email' } },
        ],
      })),
    }));
    markPricingValidated();
    expect(Array.from(root().querySelectorAll('label')).map((l) => l.textContent?.trim())).toEqual([
      'Full name *',
      'Email *',
      'Mobile *',
    ]);
    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const items = cartCheckoutSpy.mock.calls[0]![1] as { form_values: Record<string, unknown> }[];
    expect(items[0]!.form_values).toEqual({
      'other-name': 'Pat Guest',
      'other-email': 'pat@example.com',
      'other-phone': '555-0100',
    });
  });

  it('checkout failed: primary "Try again" replaces Continue, with no raw error details', async () => {
    cartCheckoutSpy.mockRejectedValue(
      new BookingmoodChannelError(400, 'invalid_body', 'Bad request'),
    );
    fillForm();
    markPricingValidated();

    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(state.checkoutError()).toBe(GUEST_CHECKOUT_START_FAILED_MESSAGE));
    fixture.detectChanges();

    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('checkout-failed');
    expect(continueButton().disabled).toBe(false);
    expect(continueButton().textContent?.trim()).toBe('Try again');
    expect(root().textContent).not.toContain('HTTP 400');
    expect(root().textContent).not.toContain('Details:');
    expect(root().textContent).not.toContain('second booking');
    expect(Array.from(root().querySelectorAll('input')).some((input) => input.readOnly)).toBe(
      false,
    );
  });

  it('never shows HTTP diagnostics or "Details:" text to the guest when checkout fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    cartCheckoutSpy.mockRejectedValue(new BookingmoodChannelError(400, 'BM400', 'schema mismatch'));
    fillForm();
    markPricingValidated();

    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(state.checkoutError()).not.toBeNull());
    fixture.detectChanges();

    const text = root().textContent ?? '';
    expect(text).not.toContain('Details:');
    expect(text).not.toContain('HTTP');
    expect(text).not.toContain('BM400');
    expect(console.error).toHaveBeenCalledWith('bookingmood_checkout_failed', 'HTTP 400 BM400');
  });

  it('does not call checkout when submitted with invalid pricing', () => {
    fillForm();
    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('not bookable: disabled and never calls checkout when the group cart reports booking off', () => {
    TestBed.inject(BookingStateService).bookingEnabled.set(false);
    fillForm();
    markPricingValidated();
    fixture.detectChanges();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('not-bookable');
    expect(continueButton().disabled).toBe(true);
    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('not bookable: disabled when the channel payload says bookable: false', () => {
    fillForm();
    markPricingValidated();
    state.channelPayload.update((payload) => ({
      ...payload!,
      channel: { ...payload!.channel, bookable: false },
    }));
    fixture.detectChanges();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('not-bookable');
    expect(continueButton().disabled).toBe(true);
    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('not bookable: a channel_not_bookable answer from cart validate disables Continue', async () => {
    vi.mocked(BookingmoodChannelClient.prototype.validateCart).mockRejectedValue(
      new BookingmoodChannelError(
        403,
        'channel_not_bookable',
        "This channel doesn't accept bookings",
      ),
    );
    fillForm();
    state.validateCart();
    await vi.waitFor(() => expect(state.channelNotBookable()).toBe(true));
    fixture.detectChanges();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('not-bookable');
    expect(continueButton().disabled).toBe(true);
  });

  it('marks Name, Email and Phone as aria-required', () => {
    for (const id of ['rr-guest-name', 'rr-guest-email', 'rr-guest-phone']) {
      expect(root().querySelector(`#${id}`)?.getAttribute('aria-required')).toBe('true');
    }
  });

  it('focuses the first invalid field on submit', () => {
    markPricingValidated();
    const name = root().querySelector('#rr-guest-name') as HTMLInputElement;
    const focus = vi.spyOn(name, 'focus');
    (root().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(focus).toHaveBeenCalled();
    expect(cartCheckoutSpy).not.toHaveBeenCalled();
  });

  it('S4: Back to dates clears a stale checkoutError', () => {
    state.checkoutError.set("We couldn't confirm whether your booking was started.");
    fixture.detectChanges();
    expect(root().querySelector('form')?.getAttribute('data-state')).toBe('checkout-failed');
    (root().querySelector('a.rr-guest__back') as HTMLAnchorElement).click();
    fixture.detectChanges();
    expect(state.checkoutError()).toBeNull();
  });
});
