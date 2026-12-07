import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CABIN_CONFIG } from '../../../../environments/cabin-config';
import { BOOKINGMOOD_PRODUCT_IDS } from '../../../core/booking/bookingmood-products';
import { RESERVED_STAY_RANGE_NOTICE } from '../../../core/booking/channel/booking-channel-calendar';
import { BookingChannelStateService } from '../../../core/booking/channel/booking-channel-state.service';
import { DEV_BOOKINGMOOD_CHANNEL_ID } from '../../../core/booking/channel/bookingmood-channel-allowlist';
import { CABIN_LISTINGS } from '../../../core/content/cabin-catalog';
import { CabinAvailability } from '../../../core/models/booking.models';
import { SearchState } from '../../../core/search/search-state.service';
import { BookingApiService } from '../../../core/services/booking-api.service';
import { blackGumDec2026WorkerQuote } from '../../custom-booking/booking-calendar/black-gum-dec-2026.worker-fixture';
import { CabinBookingCard } from './cabin-booking-card';
import {
  AVAILABILITY_UNAVAILABLE_NOTE,
  CabinBookingSource,
  ChannelCabinBookingSource,
  STAY_QUOTE_DEBOUNCE_MS,
  SearchCabinBookingSource,
} from './cabin-booking-source';

const BLACK_GUM = CABIN_LISTINGS.find((cabin) => cabin.id === 1)!;
const BLACK_GUM_PRODUCT_ID = BOOKINGMOOD_PRODUCT_IDS[1]!;
const d = (day: number, month = 11, year = 2026) => new Date(year, month, day);

/** Day rates for every night of Dec 2026 – Jan 2027 (the two visible months). */
function decJanRates(price = 132): CabinAvailability['dayRates'] {
  const rates: NonNullable<CabinAvailability['dayRates']> = {};
  for (const [month, year] of [
    [11, 2026],
    [0, 2027],
  ] as const) {
    const count = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= count; day++) {
      rates[`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`] = {
        price,
        minStay: 1,
      };
    }
  }
  return rates;
}

function helpers(root: HTMLElement, fixture: ComponentFixture<CabinBookingCard>) {
  const day = (key: string) => {
    const button = root.querySelector<HTMLButtonElement>(`button[data-date="${key}"]`);
    if (!button) throw new Error(`missing ${key}`);
    return button;
  };
  const apply = () =>
    [...root.querySelectorAll<HTMLButtonElement>('.rr-rcal-btn--primary')].find((b) =>
      /Apply/.test(b.textContent ?? ''),
    )!;
  const openFrom = (field: 'check-in' | 'check-out') => {
    root.querySelector<HTMLButtonElement>(`.rr-cd-dt[data-field="${field}"]`)!.click();
    fixture.detectChanges();
  };
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      day(key).click();
      fixture.detectChanges();
    }
  };
  return { day, apply, openFrom, pick };
}

describe('CabinBookingCard + channel booking state (custom booking components)', () => {
  let state: BookingChannelStateService;
  let fixture: ComponentFixture<CabinBookingCard>;
  let root: HTMLElement;
  let ui: ReturnType<typeof helpers>;
  let validateCart: ReturnType<typeof vi.spyOn>;
  let fetchAvailability: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 10) });
    fetchAvailability = vi.fn(() =>
      of({ cabins: [blackGumDec2026WorkerQuote()], bookingEnabled: false, minStayVerified: true }),
    );
    await TestBed.configureTestingModule({
      imports: [CabinBookingCard],
      providers: [
        provideRouter([]),
        BookingChannelStateService,
        { provide: CabinBookingSource, useClass: ChannelCabinBookingSource },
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

    state = TestBed.inject(BookingChannelStateService);
    vi.spyOn(state, 'loadChannel').mockImplementation(() => {
      state.calendarDataReady.set(true);
      state.loading.set(false);
    });
    vi.spyOn(state, 'refreshAvailability').mockImplementation(() => {});
    // No network: cart validation is the service's own concern and is covered by its specs.
    validateCart = vi.spyOn(state, 'validateCart').mockImplementation(() => {});
    state.calendarMonth.set(d(1));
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

    TestBed.inject(CabinBookingSource).connect(BLACK_GUM);
    state.seedOccupancy(BLACK_GUM_PRODUCT_ID);
    state.calendarDataReady.set(true);
    state.loading.set(false);

    fixture = TestBed.createComponent(CabinBookingCard);
    fixture.componentRef.setInput('nightlyFrom', 132);
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
    ui = helpers(root, fixture);
  });

  afterEach(() => {
    root.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('connects the page cabin as the single product and loads two months', () => {
    expect(state.singleProductId()).toBe(BLACK_GUM_PRODUCT_ID);
    expect(state.calendarWindowMonths()).toBe(2);
    fetchAvailability.mockClear();
    state.refreshWorkerCalendarWindow();
    expect(fetchAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ arrival: '2026-12-01', departure: '2027-02-01' }),
    );
  });

  it('opens the two-month picker from Check-in with Worker-reserved nights unavailable', () => {
    ui.openFrom('check-in');
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(
      root.querySelector('.rr-cd-dt[data-field="check-in"]')?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(root.querySelectorAll('[role="grid"]')).toHaveLength(2);
    expect(ui.day('2026-12-24').getAttribute('aria-disabled')).toBe('true');
    expect(ui.day('2026-12-14').getAttribute('aria-disabled')).toBeNull();
  });

  it('marks both date fields as picker triggers and fills them live from the draft', () => {
    const checkIn = () => root.querySelector<HTMLElement>('.rr-cd-dt[data-field="check-in"]')!;
    const checkOut = () => root.querySelector<HTMLElement>('.rr-cd-dt[data-field="check-out"]')!;
    expect(checkIn().hasAttribute('data-rcal-trigger')).toBe(true);
    expect(checkOut().hasAttribute('data-rcal-trigger')).toBe(true);

    ui.openFrom('check-in');
    expect(checkIn().classList).toContain('is-active');
    ui.pick('2026-12-14');
    // Check-in shows the pick before Apply; the outline moves to Check-out. Nothing is committed yet.
    expect(checkIn().textContent).toContain('Mon, Dec 14');
    expect(checkIn().classList).not.toContain('is-active');
    expect(checkOut().classList).toContain('is-active');
    expect(checkOut().getAttribute('aria-expanded')).toBe('true');
    expect(state.checkIn()).toBeNull();
    ui.pick('2026-12-16');
    expect(checkOut().textContent).toContain('Wed, Dec 16');
    expect(root.querySelector('.rr-cd-book__hint')?.textContent).toContain(
      '2 nights · Dec 14 → Dec 16',
    );
    expect(state.checkOut()).toBeNull();
  });

  it('dismissing the picker without Apply reverts the fields to the committed dates', () => {
    ui.openFrom('check-in');
    ui.pick('2026-12-14', '2026-12-16');
    root.querySelector<HTMLButtonElement>('.rr-rcal-pop__x')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.querySelector('.rr-cd-dt[data-field="check-in"]')?.textContent).toContain(
      'Select date',
    );
    expect(root.querySelector('.rr-cd-dt[data-field="check-out"]')?.classList).not.toContain(
      'is-active',
    );
  });

  it('clicking Check-out while open switches the field without closing the picker', () => {
    ui.openFrom('check-in');
    ui.openFrom('check-out');
    expect(root.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('Dec 23 → 26 across reserved nights is refused in the picker; nothing reaches the state', () => {
    const begin = vi.spyOn(state, 'beginDateSelection');
    ui.openFrom('check-in');
    ui.pick('2026-12-23', '2026-12-26');
    expect(root.querySelector('.rr-rcal [role="alert"]')?.textContent).toContain(
      RESERVED_STAY_RANGE_NOTICE,
    );
    expect(ui.apply().disabled).toBe(true);
    expect(begin).not.toHaveBeenCalled();
    expect(state.checkIn()).toBeNull();
  });

  it('Apply Dec 14 → 16 goes through beginDateSelection + completeStayRange (exclusive check-out)', () => {
    const begin = vi.spyOn(state, 'beginDateSelection');
    const complete = vi.spyOn(state, 'completeStayRange');
    ui.openFrom('check-in');
    ui.pick('2026-12-14', '2026-12-16');
    ui.apply().click();
    fixture.detectChanges();

    expect(begin).toHaveBeenCalledWith(d(14));
    expect(complete).toHaveBeenCalledWith(d(16));
    expect(state.checkIn()?.getDate()).toBe(14);
    expect(state.checkOut()?.getDate()).toBe(16);
    expect(state.nights()).toBe(2);
    expect(validateCart).toHaveBeenCalled();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.querySelector('.rr-cd-dt[data-field="check-out"]')?.textContent).toContain(
      'Wed, Dec 16',
    );
    expect(root.textContent).toContain('2 nights · Dec 14 → Dec 16');
  });

  it('allows Dec 10 → Dec 24, checking out on the first reserved night', () => {
    ui.openFrom('check-in');
    ui.pick('2026-12-10', '2026-12-24');
    expect(ui.apply().disabled).toBe(false);
    ui.apply().click();
    fixture.detectChanges();
    expect(state.checkOut()?.getDate()).toBe(24);
    expect(state.rangeConflictError()).toBeNull();
  });

  it('shows the state guard notice when the service refuses a range the picker allowed', () => {
    vi.spyOn(state, 'stayRangeAllowed').mockReturnValue(false);
    ui.openFrom('check-in');
    ui.pick('2026-12-14', '2026-12-16');
    ui.apply().click();
    fixture.detectChanges();
    expect(state.checkOut()).toBeNull();
    expect(root.querySelector('.rr-cd-book__alert[role="alert"]')?.textContent).toContain(
      RESERVED_STAY_RANGE_NOTICE,
    );
  });

  it('a refused range keeps the already-committed stay instead of wiping check-out', () => {
    ui.openFrom('check-in');
    ui.pick('2026-12-14', '2026-12-16');
    ui.apply().click();
    fixture.detectChanges();
    expect(state.checkOut()?.getDate()).toBe(16);

    vi.spyOn(state, 'stayRangeAllowed').mockReturnValue(false);
    const begin = vi.spyOn(state, 'beginDateSelection');
    ui.openFrom('check-in');
    ui.pick('2026-12-18', '2026-12-20');
    ui.apply().click();
    fixture.detectChanges();
    expect(begin).not.toHaveBeenCalled();
    expect(state.checkIn()?.getDate()).toBe(14);
    expect(state.checkOut()?.getDate()).toBe(16);
    expect(root.querySelector('.rr-cd-book__alert[role="alert"]')?.textContent).toContain(
      RESERVED_STAY_RANGE_NOTICE,
    );
  });

  it('mobile-bar total is only the quoted stay total, never summed window-average day rates', () => {
    const source = TestBed.inject(CabinBookingSource);
    state.workerQuotesByCabinId.set({
      1: { ...blackGumDec2026WorkerQuote(), dayRates: decJanRates(132) },
    });
    ui.openFrom('check-in');
    ui.pick('2026-12-14', '2026-12-16');
    ui.apply().click();
    fixture.detectChanges();
    vi.spyOn(state, 'summaryTotalDollars').mockReturnValue(0);
    expect(source.stayTotal()).toBeNull();
  });

  it('shows per-night prices only when the cabin quote has day rates for the whole window', () => {
    ui.openFrom('check-in');
    expect(root.querySelectorAll('.rr-rcal__s')).toHaveLength(0);

    state.workerQuotesByCabinId.set({
      1: { ...blackGumDec2026WorkerQuote(), dayRates: decJanRates(132) },
    });
    fixture.detectChanges();
    expect(ui.day('2026-12-14').querySelector('.rr-rcal__s')?.textContent).toContain('$132');
  });

  it('keeps Continue disabled as "Booking unavailable" while reservations are off', () => {
    expect(state.reservationsOff()).toBe(true);
    const cta = root.querySelector<HTMLButtonElement>('.rr-cd-book__cta')!;
    expect(cta.tagName).toBe('BUTTON');
    expect(cta.disabled).toBe(true);
    expect(cta.textContent).toContain('Booking unavailable');
  });
});

type AvailabilityRequest = { arrival: string; departure: string; adults: number };
type AvailabilityReply = {
  cabins: CabinAvailability[];
  bookingEnabled: boolean;
  minStayVerified: boolean;
};

describe('CabinBookingCard + SearchState (default site)', () => {
  let fixture: ComponentFixture<CabinBookingCard>;
  let root: HTMLElement;
  let search: SearchState;
  let source: CabinBookingSource;
  let ui: ReturnType<typeof helpers>;
  let fetchAvailability: ReturnType<typeof vi.fn>;
  /** Window requests (picker) vs exact-stay requests (estimate) answer differently. */
  let windowReply: () => Observable<AvailabilityReply>;
  let stayReply: (request: AvailabilityRequest) => Observable<AvailabilityReply>;

  const reply = (cabins: CabinAvailability[]) =>
    of({ cabins, bookingEnabled: false, minStayVerified: true });
  const windowQuote = (): CabinAvailability => ({
    ...blackGumDec2026WorkerQuote(),
    // A window-averaged price the Worker spreads across nights: never shown as nightly rates.
    dayRates: decJanRates(132),
  });
  const stayQuote = (totalPrice: number): CabinAvailability => ({
    ...blackGumDec2026WorkerQuote(),
    nightlyRate: totalPrice / 3,
    totalPrice,
    dayRates: {},
  });
  const isWindow = (request: AvailabilityRequest) => request.departure.endsWith('-01');
  const sync = () => {
    TestBed.tick();
    fixture.detectChanges();
  };
  const applyStay = (from: string, to: string) => {
    ui.openFrom('check-in');
    ui.pick(from, to);
    ui.apply().click();
    sync();
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 10) });
    windowReply = () => reply([windowQuote()]);
    stayReply = () => reply([stayQuote(447)]);
    fetchAvailability = vi.fn((request: AvailabilityRequest) =>
      isWindow(request) ? windowReply() : stayReply(request),
    );
    await TestBed.configureTestingModule({
      imports: [CabinBookingCard],
      providers: [
        provideRouter([]),
        SearchState,
        { provide: CabinBookingSource, useClass: SearchCabinBookingSource },
        {
          provide: BookingApiService,
          useValue: { getConfig: () => CABIN_CONFIG, fetchAvailability },
        },
      ],
    }).compileComponents();
    search = TestBed.inject(SearchState);
    source = TestBed.inject(CabinBookingSource);
    source.connect(BLACK_GUM);
    fixture = TestBed.createComponent(CabinBookingCard);
    fixture.componentRef.setInput('nightlyFrom', 132);
    fixture.componentRef.setInput('reviewsHref', `/cabins/${BLACK_GUM.slug}#reviews`);
    fixture.componentRef.setInput('reviewCount', 12);
    fixture.componentRef.setInput('rating', 4.9);
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
    ui = helpers(root, fixture);
  });

  afterEach(() => {
    root.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const windowCalls = () =>
    fetchAvailability.mock.calls
      .map(([request]) => request as AvailabilityRequest)
      .filter(isWindow);

  it('loads a read-only quote from today (not the 1st) only when the picker opens', () => {
    expect(fetchAvailability).not.toHaveBeenCalled();
    ui.openFrom('check-in');
    expect(fetchAvailability).toHaveBeenCalledTimes(1);
    expect(fetchAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ arrival: '2026-12-06', departure: '2027-02-01' }),
    );
    expect(ui.day('2026-12-25').getAttribute('aria-disabled')).toBe('true');
    // The window quote's spread-out price is not a nightly rate: no per-night prices.
    expect(root.querySelectorAll('.rr-rcal__s')).toHaveLength(0);
  });

  it('future months still load from the 1st of the month', () => {
    source.showMonth(d(1, 0, 2027));
    expect(windowCalls().at(-1)).toEqual(
      expect.objectContaining({ arrival: '2027-01-01', departure: '2027-03-01' }),
    );
  });

  it('Apply writes SearchState; the estimate is a quote for exactly those nights', () => {
    applyStay('2026-12-14', '2026-12-17');

    expect(search.checkIn()?.getDate()).toBe(14);
    expect(search.checkOut()?.getDate()).toBe(17);
    expect(fetchAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ arrival: '2026-12-14', departure: '2026-12-17' }),
    );
    const summary = root.querySelector('.rr-cd-book__sum')!;
    expect(summary.textContent).toContain('3 nights');
    expect(summary.textContent).toContain('Estimated total');
    expect(summary.textContent).toContain('$447');
    expect(summary.textContent).not.toContain('$396');
    expect(source.stayTotal()).toBe(447);
    const cta = root.querySelector<HTMLAnchorElement>('a.rr-cd-book__cta')!;
    expect(cta).not.toBeNull();
    const href = cta.getAttribute('href')!;
    expect(href).toMatch(/^\/group-booking\/checkout\?/);
    expect(href).toContain(`cabin=${BLACK_GUM.slug}`);
    expect(href).toContain('start=2026-12-14');
    expect(href).toContain('end=2026-12-17');
    expect(href).not.toMatch(/lodgify|stripe|bookingmood\.com\/pay/i);
  });

  it('hides the estimate when the exact stay cannot be priced, and still links to checkout', () => {
    stayReply = () => reply([stayQuote(0)]);
    applyStay('2026-12-14', '2026-12-17');
    expect(root.querySelector('.rr-cd-book__sum')).toBeNull();
    expect(root.textContent).not.toContain('Estimated total');
    expect(source.stayTotal()).toBeNull();
    expect(root.querySelector('a.rr-cd-book__cta')?.getAttribute('href')).toContain(
      'start=2026-12-14',
    );
  });

  it('hides the estimate when the exact-stay quote request fails', () => {
    stayReply = () => throwError(() => new Error('429'));
    applyStay('2026-12-14', '2026-12-17');
    expect(root.querySelector('.rr-cd-book__sum')).toBeNull();
    expect(root.querySelector('a.rr-cd-book__cta')).not.toBeNull();
  });

  const stayCalls = () =>
    fetchAvailability.mock.calls
      .map(([request]) => request as AvailabilityRequest)
      .filter((request) => !isWindow(request));

  it('does not cache a failed stay quote: Apply again with the same dates retries it', () => {
    stayReply = () => throwError(() => new Error('429'));
    applyStay('2026-12-14', '2026-12-17');
    expect(source.stayTotal()).toBeNull();
    expect(stayCalls()).toHaveLength(1);

    stayReply = () => reply([stayQuote(447)]);
    applyStay('2026-12-14', '2026-12-17');
    expect(stayCalls()).toHaveLength(2);
    expect(root.querySelector('.rr-cd-book__sum')?.textContent).toContain('$447');
    expect(source.stayTotal()).toBe(447);
  });

  it('retries a failed stay quote when the picker reopens, without changing dates', () => {
    stayReply = () => throwError(() => new Error('429'));
    applyStay('2026-12-14', '2026-12-17');
    expect(source.stayTotal()).toBeNull();

    stayReply = () => reply([stayQuote(447)]);
    ui.openFrom('check-in');
    sync();
    expect(source.stayTotal()).toBe(447);
    expect(root.querySelector('.rr-cd-book__sum')?.textContent).toContain('$447');
  });

  it('debounces stay quotes when guests change and only sends the last request', () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout'],
      now: new Date(2026, 11, 6, 10),
    });
    applyStay('2026-12-14', '2026-12-17');
    expect(stayCalls()).toHaveLength(1);
    expect(stayCalls()[0]).toEqual(expect.objectContaining({ adults: 2 }));
    fetchAvailability.mockClear();

    const more = root.querySelector<HTMLButtonElement>('button[aria-label="More guests"]')!;
    more.click();
    fixture.detectChanges();
    more.click();
    fixture.detectChanges();
    expect(search.adults()).toBe(4);
    expect(fetchAvailability).not.toHaveBeenCalled();

    vi.advanceTimersByTime(STAY_QUOTE_DEBOUNCE_MS - 1);
    expect(fetchAvailability).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    sync();
    expect(stayCalls()).toEqual([
      expect.objectContaining({ arrival: '2026-12-14', departure: '2026-12-17', adults: 4 }),
    ]);
  });

  for (const [mode, failure] of [
    ['the availability request errors', () => throwError(() => new Error('network'))],
    [
      'every cabin row is unconfigured or errored (e.g. a 429)',
      () =>
        reply([
          { ...windowQuote(), availabilityState: 'error' },
          { ...windowQuote(), cabinId: 2, availabilityState: 'unconfigured' },
        ]),
    ],
    ['the response has no row for this cabin', () => reply([{ ...windowQuote(), cabinId: 2 }])],
  ] as const) {
    it(`never blocks booking when ${mode}: dates stay pickable and Continue works`, () => {
      windowReply = failure as () => Observable<AvailabilityReply>;
      ui.openFrom('check-in');

      // Degraded picker: no availability data, every future day selectable, min-stay unknown.
      expect(source.calendarState()).toBe('ready');
      expect(source.minNights()).toBe(1);
      expect(root.querySelector('.rr-rcal__err, [data-state="error"]')).toBeNull();
      expect(ui.day('2026-12-25').getAttribute('aria-disabled')).not.toBe('true');
      // The note lives on the picker while it's open, not twice on the card.
      expect(root.querySelector('.rr-cd-book__note')).toBeNull();
      expect(root.querySelector('[role="dialog"]')?.textContent).toContain(
        AVAILABILITY_UNAVAILABLE_NOTE,
      );
      expect(root.querySelector('[data-act="book-without-dates"]')?.getAttribute('href')).toBe(
        `/group-booking/checkout?cabin=${BLACK_GUM.slug}&product_id=${BLACK_GUM_PRODUCT_ID}`,
      );

      ui.pick('2026-12-23', '2026-12-27');
      expect(ui.apply().disabled).toBe(false);
      ui.apply().click();
      sync();
      expect(search.checkIn()?.getDate()).toBe(23);
      expect(search.checkOut()?.getDate()).toBe(27);
      const cta = root.querySelector<HTMLAnchorElement>('a.rr-cd-book__cta')!;
      expect(cta.getAttribute('href')).toContain('start=2026-12-23');
      expect(cta.getAttribute('href')).toContain('end=2026-12-27');
      // Picker has closed: the same note now belongs on the card, once.
      expect(root.querySelector('[role="dialog"]')).toBeNull();
      expect(root.querySelector('.rr-cd-book__note')?.textContent).toContain(
        AVAILABILITY_UNAVAILABLE_NOTE,
      );
    });
  }

  it('reviews link is a full-path fragment that scrolls in place', () => {
    const target = document.createElement('section');
    target.id = 'reviews';
    target.scrollIntoView = vi.fn();
    document.body.appendChild(target);
    const link = root.querySelector<HTMLAnchorElement>('a.rr-cd-book__rv')!;
    expect(link.getAttribute('href')).toBe(`/cabins/${BLACK_GUM.slug}#reviews`);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).toHaveBeenCalled();
    target.remove();
  });

  it('describes checkout neutrally (no Stripe claim on the default site)', () => {
    expect(root.querySelector('.rr-cd-book__pay')?.textContent).toContain(
      'pay securely at checkout',
    );
    expect(root.textContent).not.toMatch(/stripe/i);
  });

  it('guest stepper respects the cabin capacity', () => {
    const more = root.querySelector<HTMLButtonElement>('button[aria-label="More guests"]')!;
    for (let i = 0; i < 10; i++) {
      more.click();
      fixture.detectChanges();
    }
    expect(search.adults()).toBe(BLACK_GUM.guests);
    expect(more.disabled).toBe(true);
  });
});
