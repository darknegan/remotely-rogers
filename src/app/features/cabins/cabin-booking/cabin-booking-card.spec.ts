import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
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
  CabinBookingSource,
  ChannelCabinBookingSource,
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

describe('CabinBookingCard + SearchState (default site)', () => {
  let fixture: ComponentFixture<CabinBookingCard>;
  let root: HTMLElement;
  let search: SearchState;
  let ui: ReturnType<typeof helpers>;
  let fetchAvailability: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 10) });
    const quote: CabinAvailability = {
      ...blackGumDec2026WorkerQuote(),
      dayRates: decJanRates(132),
    };
    fetchAvailability = vi.fn(() =>
      of({ cabins: [quote], bookingEnabled: false, minStayVerified: true }),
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
    TestBed.inject(CabinBookingSource).connect(BLACK_GUM);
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

  it('loads a read-only quote for the visible two months only when the picker opens', () => {
    expect(fetchAvailability).not.toHaveBeenCalled();
    ui.openFrom('check-in');
    expect(fetchAvailability).toHaveBeenCalledTimes(1);
    expect(fetchAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ arrival: '2026-12-01', departure: '2027-02-01' }),
    );
    expect(ui.day('2026-12-14').querySelector('.rr-rcal__s')?.textContent).toContain('$132');
    expect(ui.day('2026-12-25').getAttribute('aria-disabled')).toBe('true');
  });

  it('Apply writes SearchState, shows the estimate and turns Continue into the checkout link', () => {
    ui.openFrom('check-in');
    ui.pick('2026-12-14', '2026-12-17');
    ui.apply().click();
    fixture.detectChanges();

    expect(search.checkIn()?.getDate()).toBe(14);
    expect(search.checkOut()?.getDate()).toBe(17);
    expect(root.textContent).toContain('$132 × 3 nights');
    expect(root.textContent).toContain('$396');
    const cta = root.querySelector<HTMLAnchorElement>('a.rr-cd-book__cta')!;
    expect(cta).not.toBeNull();
    const href = cta.getAttribute('href')!;
    expect(href).toMatch(/^\/group-booking\/checkout\?/);
    expect(href).toContain(`cabin=${BLACK_GUM.slug}`);
    expect(href).toContain('start=2026-12-14');
    expect(href).toContain('end=2026-12-17');
    expect(href).not.toMatch(/lodgify|stripe|bookingmood\.com\/pay/i);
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
