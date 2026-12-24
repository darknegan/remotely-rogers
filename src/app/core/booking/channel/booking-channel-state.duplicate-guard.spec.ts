import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BookingApiService } from '../../services/booking-api.service';
import {
  GUEST_CHECKOUT_START_FAILED_MESSAGE,
  GUEST_CHECKOUT_UNCONFIRMED_MESSAGE,
  GUEST_CONTACT_PHONE,
} from './booking-channel-guest-messages';
import { PENDING_BOOKING_STORAGE_KEY } from './booking-channel-pending-booking.store';
import { BookingChannelStateService } from './booking-channel-state.service';
import { BookingmoodChannelClient, BookingmoodChannelError } from './bookingmood-channel-client';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from './bookingmood-channel-allowlist';
import { RECORDED_VALIDATE_SUCCESS_BODY } from './bookingmood-cart-validate-fixtures';
import { parseCartValidateResponse } from './bookingmood-cart-validate';
import { BookingmoodFormService } from './bookingmood-channel.types';

const PRODUCT_ID = '936c1ff7-2900-410b-9ced-cc2cf6ec3b65';
const GROUP_ID = 'f8558449-6548-4559-8f5d-31448942969d';
const SECRET = 'SECRET-s3cr3t-value';
const STRIPE_URL = 'https://checkout.stripe.com/c/pay/cs_test_1';
const CONTACT = {
  'svc-name': 'Pat Guest',
  'svc-email': 'pat@example.com',
  'svc-phone': '555-0100',
};

const SERVICES = [
  { id: 'svc-name', type: 'name' },
  { id: 'svc-email', type: 'email' },
  { id: 'svc-phone', type: 'phone' },
] as BookingmoodFormService[];

function createState(): BookingChannelStateService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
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
  });
  const state = TestBed.inject(BookingChannelStateService);
  state.channelPayload.set({
    channel: { id: DEV_BOOKINGMOOD_CHANNEL_ID, bookable: true },
    organization: { capacity_groups: [{ id: GROUP_ID }] },
    products: [
      {
        id: PRODUCT_ID,
        name: { default: 'Black Gum Getaway' },
        capacity: { [GROUP_ID]: { min: 1, max: 2 } },
        services: SERVICES,
      },
    ],
  });
  state.setDates(new Date(2026, 11, 7), new Date(2026, 11, 10));
  state.selectedProductIds.set([PRODUCT_ID]);
  state.seedOccupancy(PRODUCT_ID);
  const success = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
  state.validatedItems.set(success.items.slice(0, 1));
  state.cartValidateValid.set(success.cartValid);
  state.validateError.set(null);
  state.rangeConflictError.set(null);
  return state;
}

function pageShow(persisted: boolean): void {
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
}

function allLoggedText(spy: ReturnType<typeof vi.spyOn>): string {
  return JSON.stringify(spy.mock.calls);
}

describe('BookingChannelStateService duplicate-booking guard', () => {
  let state: BookingChannelStateService;
  let checkout: ReturnType<typeof vi.spyOn>;
  let pay: ReturnType<typeof vi.spyOn>;
  let cancel: ReturnType<typeof vi.spyOn>;
  let getBooking: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let assign: ReturnType<typeof vi.fn>;
  let nowMs: number;
  const originalLocation = window.location;

  beforeEach(() => {
    sessionStorage.clear();
    environment.bookingmoodChannelBookingEnabled = true;
    nowMs = Date.UTC(2026, 11, 6, 12, 0, 0);
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);
    assign = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, assign },
    });
    checkout = vi.spyOn(BookingmoodChannelClient.prototype, 'cartCheckout');
    pay = vi.spyOn(BookingmoodChannelClient.prototype, 'payBooking');
    cancel = vi.spyOn(BookingmoodChannelClient.prototype, 'cancelBooking');
    // Default lookup: an unpaid booking. Never reaches the network.
    getBooking = vi
      .spyOn(BookingmoodChannelClient.prototype, 'getBooking')
      .mockResolvedValue({ id: 'b-1', status: 'pending' });
    // Specs must never reach the network.
    vi.spyOn(BookingmoodChannelClient.prototype, 'validateCart').mockRejectedValue(
      new Error('offline'),
    );
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    state = createState();
    state.formValues.set(CONTACT);
  });

  afterEach(() => {
    sessionStorage.clear();
    environment.bookingmoodChannelBookingEnabled = false;
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    vi.restoreAllMocks();
  });

  function bookWithoutRedirect(
    overrides: Partial<{ booking_id: string; secret: string; reference: string }> = {},
  ): void {
    checkout.mockResolvedValueOnce({
      booking_id: 'b-1',
      secret: SECRET,
      reference: '260010',
      payment_expiry_timestamp: Math.floor((nowMs + 30 * 60_000) / 1000),
      payment_url: 'https://evil.example.com/pay',
      ...overrides,
    });
  }

  describe('1. no new checkout POST while a booking is stored', () => {
    it('does not send an idempotency header or key with checkout (Bookingmood documents none)', async () => {
      const fetchSpy = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ booking_id: 'b', payment_url: null }), { status: 201 }),
        );
      checkout.mockRestore();
      await new BookingmoodChannelClient(fetchSpy).cartCheckout(
        DEV_BOOKINGMOOD_CHANNEL_ID,
        [],
        'test-turnstile-token',
      );
      const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
      const headerNames = Object.keys(init.headers as Record<string, string>).map((n) =>
        n.toLowerCase(),
      );
      expect(headerNames.filter((name) => name.includes('idempot'))).toEqual([]);
      expect(String(init.body)).not.toMatch(/idempot/i);
    });

    it('a retry after a failed payment link reuses /pay and never POSTs checkout again', async () => {
      bookWithoutRedirect();
      pay.mockRejectedValueOnce(new BookingmoodChannelError(500, 'http_500', 'x'));
      pay.mockResolvedValueOnce({ payment_url: STRIPE_URL });

      await state.proceedToPayment('test-turnstile-token');
      await state.proceedToPayment('test-turnstile-token');
      await state.proceedToPayment('test-turnstile-token');

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith(STRIPE_URL);
    });

    it('treats a timeout as "booking may exist": no POST during the cooldown, one retry after it', async () => {
      checkout.mockRejectedValueOnce(
        new BookingmoodChannelError(0, 'request_timeout', 'timed out'),
      );

      await state.proceedToPayment('test-turnstile-token');
      expect(state.checkoutError()).toBe(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);
      expect(state.checkingOut()).toBe(false);

      nowMs += 10_000;
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.checkoutError()).toBe(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);

      nowMs += 60_000;
      checkout.mockResolvedValueOnce({
        booking_id: 'b-late',
        secret: SECRET,
        payment_url: STRIPE_URL,
      });
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(2);
      expect(assign).toHaveBeenCalledWith(STRIPE_URL);
    });

    it('also treats a dropped network and a 5xx as unconfirmed', async () => {
      checkout.mockRejectedValueOnce(new BookingmoodChannelError(0, 'network_error', 'offline'));
      await state.proceedToPayment('test-turnstile-token');
      expect(state.checkoutError()).toBe(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);

      sessionStorage.clear();
      state = createState();
      state.formValues.set(CONTACT);
      checkout.mockRejectedValueOnce(new BookingmoodChannelError(503, 'http_503', 'busy'));
      await state.proceedToPayment('test-turnstile-token');
      expect(state.checkoutError()).toBe(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);
    });

    it('lets the guest retry at once after a definite refusal (HTTP 400)', async () => {
      checkout.mockRejectedValueOnce(new BookingmoodChannelError(400, 'checkout_failed', 'nope'));
      await state.proceedToPayment('test-turnstile-token');
      expect(state.checkoutError()).toBe(GUEST_CHECKOUT_START_FAILED_MESSAGE);

      checkout.mockResolvedValueOnce({
        booking_id: 'b-2',
        secret: SECRET,
        payment_url: STRIPE_URL,
      });
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(2);
    });

    it('forgets the booking when /pay says it is no longer pending, without POSTing in the same click', async () => {
      bookWithoutRedirect();
      pay.mockRejectedValueOnce(new BookingmoodChannelError(409, 'booking_not_pending', 'paid'));
      await state.proceedToPayment('test-turnstile-token'); // creates b-1, bad link
      await state.proceedToPayment('test-turnstile-token'); // /pay -> 409

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBeNull();
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
      expect(state.checkoutError()).toContain('no longer waiting for payment');

      checkout.mockResolvedValueOnce({
        booking_id: 'b-new',
        secret: 's-new',
        payment_url: STRIPE_URL,
      });
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(2);
    });
  });

  describe('2. already-booked check keys on booking_id alone', () => {
    it('blocks a second checkout when the response carried no secret', async () => {
      checkout.mockResolvedValueOnce({
        booking_id: 'b-nosecret',
        reference: '260077',
        payment_url: null,
      });

      await state.proceedToPayment('test-turnstile-token');
      await state.proceedToPayment('test-turnstile-token');

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(pay).not.toHaveBeenCalled();
      expect(state.bookingId()).toBe('b-nosecret');
      expect(state.checkoutError()).toContain('260077');
      expect(state.checkoutError()).toContain('will not be booked twice');
    });
  });

  describe('3. changed stay or contact details never create a silent duplicate', () => {
    beforeEach(async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(1);
    });

    it('re-using the same details reuses the stored booking', async () => {
      pay.mockResolvedValueOnce({ payment_url: STRIPE_URL });
      await state.continueToPayment({ ...CONTACT }, 'test-turnstile-token');

      expect(cancel).not.toHaveBeenCalled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(pay).toHaveBeenCalledWith('b-1', SECRET);
    });

    it('changed contact details cancel the unpaid booking first, then book with the new details', async () => {
      cancel.mockResolvedValueOnce(undefined);
      checkout.mockResolvedValueOnce({ booking_id: 'b-2', secret: 's-2', payment_url: STRIPE_URL });

      await state.continueToPayment({ ...CONTACT, 'svc-email': 'new@example.com' }, 'test-turnstile-token');

      expect(cancel).toHaveBeenCalledWith('b-1', SECRET);
      expect(checkout).toHaveBeenCalledTimes(2);
      const body = checkout.mock.calls[1]?.[1] as { form_values: Record<string, string> }[];
      expect(body[0]?.form_values['svc-email']).toBe('new@example.com');
      expect(state.bookingId()).toBe('b-2');
      expect(assign).toHaveBeenCalledWith(STRIPE_URL);
    });

    it('does not book again when the old booking cannot be cancelled', async () => {
      cancel.mockRejectedValueOnce(new BookingmoodChannelError(500, 'http_500', 'x'));

      await state.continueToPayment({ ...CONTACT, 'svc-phone': '555-9999' }, 'test-turnstile-token');

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBe('b-1');
      expect(state.checkoutError()).toContain('260010');
      expect(state.checkoutError()).toContain('will not be booked twice');
      expect(state.checkingOut()).toBe(false);
    });

    it('does not book again in the same click when the old booking is already paid or gone', async () => {
      cancel.mockRejectedValueOnce(new BookingmoodChannelError(409, 'booking_not_pending', 'x'));

      await state.continueToPayment({ ...CONTACT, 'svc-name': 'Someone Else' }, 'test-turnstile-token');

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBeNull();
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
      expect(state.checkoutError()).toContain('no longer waiting for payment');
    });

    it('changed dates are handled the same way as changed contact details', async () => {
      cancel.mockResolvedValueOnce(undefined);
      checkout.mockResolvedValueOnce({ booking_id: 'b-3', secret: 's-3', payment_url: STRIPE_URL });
      state.checkIn.set(new Date(2026, 11, 8));
      const revalidated = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
      state.validatedItems.set(revalidated.items.slice(0, 1));
      state.cartValidateValid.set(revalidated.cartValid);
      state.validateError.set(null);
      state.rangeConflictError.set(null);

      await state.proceedToPayment('test-turnstile-token');

      expect(cancel).toHaveBeenCalledTimes(1);
      expect(checkout).toHaveBeenCalledTimes(2);
    });

    it('a second change racing the first cannot double-POST (single flight)', async () => {
      let release!: () => void;
      cancel.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );
      checkout.mockResolvedValueOnce({ booking_id: 'b-2', secret: 's-2', payment_url: STRIPE_URL });

      const first = state.continueToPayment({ ...CONTACT, 'svc-email': 'a@example.com' }, 'test-turnstile-token');
      const second = state.continueToPayment({ ...CONTACT, 'svc-email': 'b@example.com' }, 'test-turnstile-token');
      await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
      release();
      await Promise.all([first, second]);

      expect(cancel).toHaveBeenCalledTimes(1);
      expect(checkout).toHaveBeenCalledTimes(2);
    });
  });

  describe('4. the in-progress booking survives a reload (sessionStorage)', () => {
    it('stores id, reference, expiry, cart key and secret for the in-progress booking only', async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');

      const stored = JSON.parse(
        sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY) ?? 'null',
      ) as Record<string, unknown>;
      expect(stored).toMatchObject({
        bookingId: 'b-1',
        reference: '260010',
        secret: SECRET,
        channelId: DEV_BOOKINGMOOD_CHANNEL_ID,
      });
      expect(typeof stored['cartKey']).toBe('string');
      expect(stored['expiresAt']).toBe(nowMs + 30 * 60_000);
      expect(JSON.stringify(stored)).not.toContain('pat@example.com');
      expect(JSON.stringify(stored)).not.toContain('Pat Guest');
    });

    it('a reload plus Continue reopens payment instead of booking again', async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');

      state = createState(); // simulates a reload: fresh service, same tab storage
      state.formValues.set(CONTACT);
      expect(state.bookingId()).toBe('b-1');
      expect(state.bookingReference()).toBe('260010');

      pay.mockResolvedValueOnce({ payment_url: STRIPE_URL });
      await state.proceedToPayment('test-turnstile-token');

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(pay).toHaveBeenCalledWith('b-1', SECRET);
      expect(assign).toHaveBeenCalledWith(STRIPE_URL);
    });

    it('drops an expired stored booking (and its secret) on load, allowing a fresh checkout', async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');

      nowMs += 30 * 60_000 + 6 * 60_000; // past expiry plus the clock-skew grace
      state = createState();
      state.formValues.set(CONTACT);

      expect(state.bookingId()).toBeNull();
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();

      checkout.mockResolvedValueOnce({
        booking_id: 'b-fresh',
        secret: 's-f',
        payment_url: STRIPE_URL,
      });
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(2);
    });

    it('ignores a stored booking from another channel and a corrupt record', async () => {
      sessionStorage.setItem(
        PENDING_BOOKING_STORAGE_KEY,
        JSON.stringify({
          channelId: 'other-channel',
          bookingId: 'b-x',
          cartKey: 'k',
          secret: 's',
          createdAt: nowMs,
          reference: null,
          expiresAt: null,
        }),
      );
      expect(createState().bookingId()).toBeNull();
      sessionStorage.setItem(PENDING_BOOKING_STORAGE_KEY, '{not json');
      expect(createState().bookingId()).toBeNull();
    });

    it('keeps the in-memory booking guard when sessionStorage is unavailable', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      bookWithoutRedirect({ reference: '260010' });
      // Payment link creation is stubbed: this spec must never reach the pay endpoint.
      pay.mockRejectedValue(new BookingmoodChannelError(500, 'http_500', 'x'));
      await state.proceedToPayment('test-turnstile-token');
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(1);
      setItem.mockRestore();
    });

    it.each(['paid', 'cancelled', 'expired'])(
      'clears the stored secret when the booking status turns out to be %s',
      async (status) => {
        bookWithoutRedirect();
        await state.proceedToPayment('test-turnstile-token');
        getBooking.mockResolvedValueOnce({ id: 'b-1', status });

        state.loadBookingStatus('b-1', SECRET);
        await vi.waitFor(() => expect(state.bookingId()).toBeNull());

        expect(state.bookingSecret()).toBeNull();
        expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
      },
    );

    it('keeps the stored booking while its status is still waiting for payment', async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');
      getBooking.mockResolvedValueOnce({ id: 'b-1', status: 'pending' });

      state.loadBookingStatus('b-1', SECRET);
      await vi.waitFor(() => expect(state.step()).toBe('status'));

      expect(state.bookingId()).toBe('b-1');
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).not.toBeNull();
    });

    it('clears the stored booking when Bookingmood no longer knows it', async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');
      getBooking.mockRejectedValueOnce(new BookingmoodChannelError(404, 'booking_not_found', 'x'));

      state.loadBookingStatus('b-1', SECRET);
      await vi.waitFor(() => expect(state.bookingId()).toBeNull());
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
    });

    it('never puts the secret in logs or guest-facing text', async () => {
      bookWithoutRedirect();
      pay.mockRejectedValueOnce(new Error(`boom for ${SECRET}`));
      await state.proceedToPayment('test-turnstile-token');
      await state.proceedToPayment('test-turnstile-token');
      cancel.mockRejectedValueOnce(new Error(`cancel failed ${SECRET}`));
      await state.continueToPayment({ ...CONTACT, 'svc-email': 'z@example.com' }, 'test-turnstile-token');

      expect(allLoggedText(consoleError)).not.toContain(SECRET);
      expect(state.checkoutError() ?? '').not.toContain(SECRET);
      expect(state.checkoutError() ?? '').not.toContain('HTTP');
      expect('checkoutErrorDetail' in state).toBe(false);
    });
  });

  describe('5. returning from Stripe (pageshow / bfcache)', () => {
    it('resets the stuck button on a bfcache restore and keeps the booking for /pay', async () => {
      checkout.mockResolvedValueOnce({
        booking_id: 'b-1',
        secret: SECRET,
        payment_url: STRIPE_URL,
      });
      await state.proceedToPayment('test-turnstile-token');
      expect(assign).toHaveBeenCalledWith(STRIPE_URL);
      expect(state.checkingOut()).toBe(true);

      pageShow(true);

      expect(state.checkingOut()).toBe(false);
      expect(state.bookingId()).toBe('b-1');

      pay.mockResolvedValueOnce({ payment_url: STRIPE_URL });
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(pay).toHaveBeenCalledWith('b-1', SECRET);
    });

    it('resets a button left spinning even when the event is not flagged persisted', async () => {
      checkout.mockResolvedValueOnce({
        booking_id: 'b-1',
        secret: SECRET,
        payment_url: STRIPE_URL,
      });
      await state.proceedToPayment('test-turnstile-token');
      pageShow(false);
      expect(state.checkingOut()).toBe(false);
    });

    it('ignores pageshow while a checkout request is not in flight', () => {
      const before = state.checkoutError();
      pageShow(false);
      expect(state.checkingOut()).toBe(false);
      expect(state.checkoutError()).toBe(before);
    });

    it('stops listening once the service is destroyed', async () => {
      const remove = vi.spyOn(window, 'removeEventListener');
      TestBed.resetTestingModule();
      expect(remove).toHaveBeenCalledWith('pageshow', expect.any(Function));
    });
  });

  describe('review fix 1: a paid booking is never cancelled', () => {
    async function bookThenReloadAndChangeStay(): Promise<void> {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(1);
      // Paid on Stripe, then a fresh load of the same tab: new service, storage still holds the record.
      state = createState();
      state.formValues.set(CONTACT);
      expect(state.bookingId()).toBe('b-1');
      state.checkIn.set(new Date(2026, 11, 8));
      const revalidated = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
      state.validatedItems.set(revalidated.items.slice(0, 1));
      state.cartValidateValid.set(revalidated.cartValid);
      state.validateError.set(null);
      state.rangeConflictError.set(null);
    }

    it.each(['paid', 'confirmed', 'PAID'])(
      'looks the booking up, sees %s, forgets it and does not cancel or book',
      async (status) => {
        await bookThenReloadAndChangeStay();
        getBooking.mockResolvedValueOnce({ id: 'b-1', status });

        await state.proceedToPayment('test-turnstile-token');

        expect(getBooking).toHaveBeenCalledWith('b-1', SECRET);
        expect(cancel).not.toHaveBeenCalled();
        expect(checkout).toHaveBeenCalledTimes(1);
        expect(state.bookingId()).toBeNull();
        expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
        expect(state.checkoutError()).toContain('already been paid');
        expect(state.checkoutError()).toContain(GUEST_CONTACT_PHONE);
        expect(state.checkingOut()).toBe(false);
      },
    );

    it('treats any payment marked paid as paid even when the status still says pending', async () => {
      await bookThenReloadAndChangeStay();
      getBooking.mockResolvedValueOnce({
        id: 'b-1',
        status: 'pending',
        payments: [{ status: 'due' }, { status: 'paid' }],
      });

      await state.proceedToPayment('test-turnstile-token');

      expect(cancel).not.toHaveBeenCalled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBeNull();
    });

    it('cancels only after the lookup says the booking is pending, then books the new stay', async () => {
      await bookThenReloadAndChangeStay();
      cancel.mockResolvedValueOnce(undefined);
      checkout.mockResolvedValueOnce({ booking_id: 'b-2', secret: 's-2', payment_url: STRIPE_URL });

      await state.proceedToPayment('test-turnstile-token');

      expect(getBooking).toHaveBeenCalledTimes(1);
      expect(cancel).toHaveBeenCalledWith('b-1', SECRET);
      expect(getBooking.mock.invocationCallOrder[0]).toBeLessThan(
        cancel.mock.invocationCallOrder[0] ?? 0,
      );
      expect(checkout).toHaveBeenCalledTimes(2);
      expect(state.bookingId()).toBe('b-2');
    });

    it.each(['cancelled', 'expired', 'failed'])(
      'does not cancel or book when the booking is already %s',
      async (status) => {
        await bookThenReloadAndChangeStay();
        getBooking.mockResolvedValueOnce({ id: 'b-1', status });

        await state.proceedToPayment('test-turnstile-token');

        expect(cancel).not.toHaveBeenCalled();
        expect(checkout).toHaveBeenCalledTimes(1);
        expect(state.bookingId()).toBeNull();
        expect(state.checkoutError()).toContain('no longer waiting for payment');
      },
    );

    it.each([
      ['a server error', new BookingmoodChannelError(500, 'http_500', 'x')],
      ['a timeout', new BookingmoodChannelError(0, 'request_timeout', 'x')],
      ['a rate limit', new BookingmoodChannelError(429, 'rate_limited', 'x')],
      ['an unexpected error', new Error('boom')],
    ])('fails closed when the lookup fails with %s', async (_label, failure) => {
      await bookThenReloadAndChangeStay();
      getBooking.mockRejectedValueOnce(failure);

      await state.proceedToPayment('test-turnstile-token');

      expect(cancel).not.toHaveBeenCalled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBe('b-1'); // still guarded
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).not.toBeNull();
      expect(state.checkoutError()).toContain(GUEST_CONTACT_PHONE);
      expect(state.checkoutError()).toContain('will not be booked twice');
      expect(state.checkingOut()).toBe(false);
    });

    it.each([
      ['an unknown status', { id: 'b-1', status: 'on_hold_for_review' }],
      ['no status', { id: 'b-1' }],
      ['a non-string status', { id: 'b-1', status: 7 }],
      ['an empty response', null],
    ])('fails closed when the lookup returns %s', async (_label, record) => {
      await bookThenReloadAndChangeStay();
      getBooking.mockResolvedValueOnce(record as never);

      await state.proceedToPayment('test-turnstile-token');

      expect(cancel).not.toHaveBeenCalled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBe('b-1');
      expect(state.checkoutError()).toContain(GUEST_CONTACT_PHONE);
    });

    it('fails closed without a secret: no lookup, no cancel, no POST', async () => {
      checkout.mockResolvedValueOnce({ booking_id: 'b-nosecret', payment_url: null });
      await state.proceedToPayment('test-turnstile-token');
      state.checkIn.set(new Date(2026, 11, 8));
      const revalidated = parseCartValidateResponse(RECORDED_VALIDATE_SUCCESS_BODY);
      state.validatedItems.set(revalidated.items.slice(0, 1));
      state.cartValidateValid.set(revalidated.cartValid);
      state.validateError.set(null);
      state.rangeConflictError.set(null);

      await state.proceedToPayment('test-turnstile-token');

      expect(getBooking).not.toHaveBeenCalled();
      expect(cancel).not.toHaveBeenCalled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.checkoutError()).toContain(GUEST_CONTACT_PHONE);
    });

    it('keeps the secret out of logs on a failed lookup', async () => {
      await bookThenReloadAndChangeStay();
      getBooking.mockRejectedValueOnce(new Error(`failed for ${SECRET}`));
      await state.proceedToPayment('test-turnstile-token');
      expect(allLoggedText(consoleError)).not.toContain(SECRET);
      expect(state.checkoutError() ?? '').not.toContain(SECRET);
    });
  });

  describe('review fix 2: gone-booking detection matches plain HTTP 404 and 409', () => {
    beforeEach(async () => {
      bookWithoutRedirect();
      await state.proceedToPayment('test-turnstile-token');
    });

    it.each([
      [404, 'http_404'],
      [409, 'conflict'],
      [404, 'something_else'],
    ])('/pay answering %s (%s) forgets the booking and does not POST', async (status, code) => {
      pay.mockRejectedValueOnce(new BookingmoodChannelError(status, code, 'x'));

      await state.proceedToPayment('test-turnstile-token');

      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBeNull();
      expect(sessionStorage.getItem(PENDING_BOOKING_STORAGE_KEY)).toBeNull();
      expect(state.checkoutError()).toContain('no longer waiting for payment');
    });

    it('a 409 with an unknown code from /cancel forgets the booking without booking again', async () => {
      cancel.mockRejectedValueOnce(new BookingmoodChannelError(409, 'conflict', 'x'));
      await state.continueToPayment({ ...CONTACT, 'svc-name': 'Someone Else' }, 'test-turnstile-token');
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBeNull();
    });

    it('a plain 404 from the pre-cancel lookup forgets the booking without cancelling or booking', async () => {
      getBooking.mockRejectedValueOnce(new BookingmoodChannelError(404, 'http_404', 'x'));
      await state.continueToPayment({ ...CONTACT, 'svc-name': 'Someone Else' }, 'test-turnstile-token');
      expect(cancel).not.toHaveBeenCalled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(state.bookingId()).toBeNull();
    });

    it('a plain 404 on the status page clears the stored booking', async () => {
      getBooking.mockRejectedValueOnce(new BookingmoodChannelError(404, 'http_404', 'x'));
      state.loadBookingStatus('b-1', SECRET);
      await vi.waitFor(() => expect(state.bookingId()).toBeNull());
    });

    it('other statuses do not count as gone (a 500 from /pay keeps the booking)', async () => {
      pay.mockRejectedValueOnce(new BookingmoodChannelError(500, 'http_500', 'x'));
      await state.proceedToPayment('test-turnstile-token');
      expect(state.bookingId()).toBe('b-1');
      expect(state.checkoutError()).toContain('will not be booked twice');
    });
  });

  describe('review fix 3: the unknown-outcome message does not promise an email', () => {
    it('says we may have saved the booking, to wait a minute and to call', () => {
      const text = GUEST_CHECKOUT_UNCONFIRMED_MESSAGE;
      expect(text).not.toMatch(/e-?mail/i);
      expect(text).toContain('may have saved');
      expect(text).toContain('wait a minute');
      expect(text).toContain('479-440-5011');
    });

    it('is what the guest sees after a timed-out checkout, and no guest message mentions email', async () => {
      checkout.mockRejectedValueOnce(new BookingmoodChannelError(0, 'request_timeout', 'x'));
      await state.proceedToPayment('test-turnstile-token');
      expect(state.checkoutError()).toBe(GUEST_CHECKOUT_UNCONFIRMED_MESSAGE);
      const messages = await import('./booking-channel-guest-messages');
      for (const [name, value] of Object.entries(messages)) {
        // The redesign's "Online booking unavailable" notice says "Call or email us". It is not a
        // booking-outcome message and never promises a confirmation email, so it is exempt.
        if (name === 'CHECKOUT_NOT_BOOKABLE_BODY') {
          expect(String(value)).toContain('Call or email us');
          continue;
        }
        const text =
          typeof value === 'function' ? (value as (r: string | null) => string)('1') : value;
        expect(String(text)).not.toMatch(/e-?mail/i);
      }
    });
  });
});
