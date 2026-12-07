import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CABIN_CONFIG } from '../../../environments/cabin-config';
import { CabinAvailability } from '../../core/models/booking.models';
import { SearchState } from '../../core/search/search-state.service';
import { BookingApiService } from '../../core/services/booking-api.service';
import { addDays, startOfDay, toDateKey } from '../../core/utils/date-utils';
import { MapEmbed } from '../../layout/map-embed/map-embed';
import { GroupBookingShell } from '../group-booking/shell/shell';
import { CabinListing, formatStayRange, nightsWithNoOpenCabin } from './cabin-listing';

@Component({ selector: 'app-group-booking-shell', template: '<div class="stub-grid">grid</div>' })
class GroupShellStub {
  readonly embeddedInCabins = input(false);
}

@Component({ selector: 'app-map-embed', template: '' })
class MapStub {}

@Component({ template: '' })
class Blank {}

const NIGHTLY: Record<number, number> = { 1: 150, 2: 110, 3: 132, 4: 140, 5: 125, 6: 160 };

function quote(cabinId: number, nights: number, available = true): CabinAvailability {
  return {
    cabinId,
    nightlyRate: NIGHTLY[cabinId],
    totalPrice: NIGHTLY[cabinId] * nights,
    currency: 'USD',
    available,
    days: {},
    dayRates: {},
    cleaningFee: 0,
    availabilityState: 'ok',
  };
}

function setMatchMedia(reduce: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduce : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

describe('CabinListing (DES-5 editorial page)', () => {
  let fixture: ComponentFixture<CabinListing>;
  let root: HTMLElement;
  let fetchAvailability: ReturnType<typeof vi.fn>;
  let bookedCabin: number | null;
  let unpricedCabin: number | null;
  const scrollIntoView = vi.fn();

  beforeEach(async () => {
    setMatchMedia(false);
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView;
    bookedCabin = null;
    unpricedCabin = null;
    fetchAvailability = vi.fn((request: { arrival: string; departure: string }) => {
      const nights = Math.round(
        (new Date(request.departure).getTime() - new Date(request.arrival).getTime()) / 86_400_000,
      );
      return of({
        cabins: CABIN_CONFIG.cabins.map((cabin) => {
          const q = quote(cabin.id, nights, cabin.id !== bookedCabin);
          // The worker answers 0 when it cannot price a stay.
          return cabin.id === unpricedCabin ? { ...q, nightlyRate: 0, totalPrice: 0 } : q;
        }),
        bookingEnabled: false,
      });
    });

    await TestBed.configureTestingModule({
      imports: [CabinListing],
      providers: [
        provideRouter([{ path: 'cabins', component: Blank }, { path: 'cabins/:slug', component: Blank }]),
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
    })
      .overrideComponent(CabinListing, {
        remove: { imports: [GroupBookingShell, MapEmbed] },
        add: { imports: [GroupShellStub, MapStub] },
      })
      .compileComponents();

    sessionStorage.clear();
    fixture = TestBed.createComponent(CabinListing);
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    root.remove();
    document.documentElement.style.overflow = '';
  });

  function rowNames(): string[] {
    return [...root.querySelectorAll('.rr-cl-row h3')].map((el) => el.textContent?.trim() ?? '');
  }

  function search(nights: number): { arrival: Date; departure: Date } {
    const arrival = addDays(startOfDay(new Date()), 20);
    const departure = addDays(arrival, nights);
    const state = TestBed.inject(SearchState);
    state.setCheckIn(arrival);
    state.setCheckOut(departure);
    fixture.componentInstance.updateAvailability();
    fixture.detectChanges();
    return { arrival, departure };
  }

  it('renders the editorial hero, overlapping search, facts strip and Planning section', () => {
    expect(root.querySelector('h1')?.textContent).toContain('Six A-frames, one hill.');
    expect(root.querySelector('.rr-cl-search')).not.toBeNull();
    const facts = [...root.querySelectorAll('.rr-cl-fact')].map((el) => el.textContent?.replace(/\s+/g, ' ').trim());
    expect(facts).toHaveLength(4);
    expect(facts[0]).toContain('70');
    expect(root.querySelector('.rr-cl-ask h2')?.textContent).toContain('Want to see what’s open');
    expect(root.querySelector('#group')).not.toBeNull();
  });

  it('shows six alternating cabin rows with a 4-photo carousel, chips and a from-price', () => {
    const rows = root.querySelectorAll('.rr-cl-row');
    expect(rows).toHaveLength(6);
    expect(rows[1].classList).toContain('rr-cl-row--rev');
    expect(rows[0].classList).not.toContain('rr-cl-row--rev');
    expect(rows[0].querySelectorAll('.rr-car__slide')).toHaveLength(4);
    expect(rows[0].querySelector('.rr-car__ind')?.textContent).toContain('1 / 4');
    expect(rows[0].textContent).toContain('Pets by arrangement');
    expect(rows[0].querySelector('.rr-cl-price')?.textContent).toContain('$132');
    expect(root.querySelector('.rr-cl-price__total')).toBeNull();
    // No per-cabin highlight lines on the list page yet.
    expect(root.textContent).not.toContain('Highlight line');
    expect(root.querySelector('.rr-cl-toolbar__count')?.textContent).toContain('6 of 6 cabins available');
  });

  it('smooth-scrolls to the multi-cabin band and moves focus there', () => {
    const button = root.querySelector<HTMLAnchorElement>('[data-scroll-to-group]')!;
    expect(button.getAttribute('href')).toBe('#group');
    button.click();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(scrollIntoView.mock.contexts[0]).toBe(root.querySelector('#group'));
    expect(document.activeElement).toBe(root.querySelector('#group'));
  });

  it('jumps without animation when the user prefers reduced motion', () => {
    setMatchMedia(true);
    root.querySelector<HTMLAnchorElement>('[data-scroll-to-group]')!.click();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('sorts rows by price in both directions using live quotes after a search', () => {
    search(3);
    const ascending = rowNames();
    expect(ascending[0]).toContain('Dogwood Den'); // $110
    expect(ascending.at(-1)).toContain('Post Oak Perch'); // $160

    const select = root.querySelector<HTMLSelectElement>('.rr-cl-sort select')!;
    select.value = 'desc';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(rowNames()[0]).toContain('Post Oak Perch');
    expect(rowNames().at(-1)).toContain('Dogwood Den');
  });

  it('shows the stay total, Available tags and the searched toolbar after a search', () => {
    const { arrival, departure } = search(3);
    const blackGum = [...root.querySelectorAll('.rr-cl-row')].find((row) => row.textContent?.includes('Black Gum'))!;
    expect(blackGum.querySelector('.rr-cl-price__total')?.textContent).toContain('$450 total for 3 nights');
    expect(blackGum.querySelector('.rr-car__tag--ok')?.textContent).toContain('Available');
    const eyebrow = root.querySelector('.rr-cl-toolbar .rr-cl-eyebrow')?.textContent ?? '';
    expect(eyebrow).toContain(`Open ${formatStayRange(arrival, departure)}`);
    expect(eyebrow).toContain('3 nights');
    expect(eyebrow).toContain('2 guests');
  });

  it('lists booked cabins in the strip and counts only open ones', () => {
    bookedCabin = 6;
    search(2);
    expect(root.querySelectorAll('.rr-cl-row')).toHaveLength(5);
    expect(root.querySelector('.rr-cl-toolbar__count')?.textContent).toContain('5 of 6 cabins available');
    expect(root.querySelector('.rr-cl-booked')?.textContent).toContain('Post Oak Perch');
  });

  it('opens the new calendar from the check-in field and applies the exclusive range', async () => {
    const field = root.querySelector<HTMLButtonElement>('.rr-cl-field')!;
    field.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = root.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(field.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelectorAll('[role="grid"]')).toHaveLength(2);
    // List-page picker has no single-cabin day rates: prices stay hidden.
    expect(dialog!.querySelector('.rr-rcal__s')).toBeNull();

    const arrival = addDays(startOfDay(new Date()), 10);
    const departure = addDays(arrival, 3);
    root.querySelector<HTMLButtonElement>(`button[data-date="${toDateKey(arrival)}"]`)!.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>(`button[data-date="${toDateKey(departure)}"]`)!.click();
    fixture.detectChanges();
    const apply = [...root.querySelectorAll<HTMLButtonElement>('.rr-rcal-btn--primary')].find((b) =>
      /Apply/.test(b.textContent ?? ''),
    )!;
    apply.click();
    fixture.detectChanges();

    const state = TestBed.inject(SearchState);
    expect(toDateKey(state.checkIn()!)).toBe(toDateKey(arrival));
    expect(toDateKey(state.checkOut()!)).toBe(toDateKey(departure));
    expect(fetchAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ arrival: toDateKey(arrival), departure: toDateKey(departure) }),
    );
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.querySelector('.rr-cl-price__total')?.textContent).toContain('3 nights');
  });

  describe('Check-in / Check-out fields while the picker is open', () => {
    const fields = () => [...root.querySelectorAll<HTMLButtonElement>('.rr-cl-field[data-rcal-trigger]')];
    const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const key = (offset: number) => toDateKey(addDays(startOfDay(new Date()), offset));
    const dayBtn = (offset: number) =>
      root.querySelector<HTMLButtonElement>(`button[data-date="${key(offset)}"]`)!;

    it('fill live from the draft and the outline moves from Check-in to Check-out', () => {
      const [checkIn, checkOut] = fields();
      expect(text(checkIn)).toContain('Add date');
      checkIn.click();
      fixture.detectChanges();
      expect(checkIn.getAttribute('aria-expanded')).toBe('true');
      expect(checkIn.classList).toContain('rr-cl-field--active');
      expect(checkOut.classList).not.toContain('rr-cl-field--active');

      dayBtn(10).click();
      fixture.detectChanges();
      const from = addDays(startOfDay(new Date()), 10);
      expect(text(checkIn)).not.toContain('Add date');
      expect(text(checkIn)).toContain(String(from.getDate()));
      expect(text(checkOut)).toContain('Add date');
      expect(checkIn.classList).not.toContain('rr-cl-field--active');
      expect(checkOut.classList).toContain('rr-cl-field--active');
      expect(checkOut.getAttribute('aria-expanded')).toBe('true');
      expect(checkIn.getAttribute('aria-expanded')).toBe('false');

      dayBtn(13).click();
      fixture.detectChanges();
      const to = addDays(startOfDay(new Date()), 13);
      expect(text(checkOut)).not.toContain('Add date');
      expect(text(checkOut)).toContain(String(to.getDate()));
      // Nothing committed yet.
      expect(TestBed.inject(SearchState).checkIn()).toBeNull();
    });

    it('revert to the committed dates when the picker is dismissed without Apply', () => {
      const [checkIn] = fields();
      checkIn.click();
      fixture.detectChanges();
      dayBtn(10).click();
      fixture.detectChanges();
      root
        .querySelector('[role="dialog"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(root.querySelector('[role="dialog"]')).toBeNull();
      expect(text(checkIn)).toContain('Add date');
      expect(checkIn.classList).not.toContain('rr-cl-field--active');
    });

    it('opening Guests closes the date picker', () => {
      fields()[0].click();
      fixture.detectChanges();
      expect(root.querySelector('[role="dialog"]')).not.toBeNull();
      root.querySelector<HTMLButtonElement>('.rr-cl-field--guests')!.click();
      fixture.detectChanges();
      expect(root.querySelector('app-range-calendar-overlay [role="dialog"]')).toBeNull();
    });

    it('drops the weekday into its own span so narrow screens can hide it', () => {
      const [checkIn] = fields();
      checkIn.click();
      fixture.detectChanges();
      dayBtn(10).click();
      fixture.detectChanges();
      expect(checkIn.querySelector('.rr-cl-field__wd')?.textContent).toMatch(/^[A-Z][a-z]{2}, $/);
    });
  });

  describe('unpriced stays', () => {
    it('never shows "From $0 / night": after a search a 0 quote shows the no-rate copy, not the catalog price', () => {
      unpricedCabin = 2;
      search(3);
      const text = root.querySelector('.rr-cl-results, main, .rr-cl')!.textContent ?? '';
      expect(text).not.toMatch(/\$0\b/);
      const row = [...root.querySelectorAll('.rr-cl-row')].find((r) => r.textContent?.includes('Dogwood Den'))!;
      expect(row.querySelector('.rr-cl-price__amt')).toBeNull();
      expect(row.querySelector('.rr-cl-price__from')).toBeNull();
      expect(row.textContent).toContain('Rates shown when you view the cabin');
      expect(row.querySelector('.rr-cl-price__total')).toBeNull();
      // The other cabins still show their live quote.
      const priced = [...root.querySelectorAll('.rr-cl-row')].filter((r) => r.querySelector('.rr-cl-price__amt'));
      expect(priced.length).toBe(rowNames().length - 1);
    });

    it('before a search, an unpriced cabin falls back to the catalog "From" rate', () => {
      const row = [...root.querySelectorAll('.rr-cl-row')].find((r) => r.textContent?.includes('Dogwood Den'))!;
      expect(row.querySelector('.rr-cl-price__from')?.textContent).toContain('From');
      expect(row.querySelector('.rr-cl-price__amt')?.textContent).toMatch(/\$[1-9]\d+/);
    });

    it('treats 0 / missing / NaN as unpriced when there is no catalog rate either', () => {
      const cmp = fixture.componentInstance;
      const row = (quoteRate: number | undefined, catalog: number) =>
        ({ cabin: { nightlyFrom: catalog }, quote: quoteRate === undefined ? null : { nightlyRate: quoteRate } }) as never;
      expect(cmp.nightlyFrom(row(0, 0))).toBeNull();
      expect(cmp.nightlyFrom(row(Number.NaN, 0))).toBeNull();
      expect(cmp.nightlyFrom(row(undefined, 0))).toBeNull();
      expect(cmp.nightlyFrom(row(0, 132))).toBe(132);
      expect(cmp.nightlyFrom(row(150, 132))).toBe(150);
    });

    it('after a search an unusable live quote is null even when the catalog has a rate', () => {
      search(3);
      const cmp = fixture.componentInstance;
      const row = (quoteRate: number | undefined, catalog: number) =>
        ({ cabin: { nightlyFrom: catalog }, quote: quoteRate === undefined ? null : { nightlyRate: quoteRate } }) as never;
      expect(cmp.nightlyFrom(row(0, 132))).toBeNull();
      expect(cmp.nightlyFrom(row(Number.NaN, 132))).toBeNull();
      expect(cmp.nightlyFrom(row(undefined, 132))).toBeNull();
      expect(cmp.nightlyFrom(row(150, 132))).toBe(150);
    });

    it('sorts unpriced cabins last in both directions and says so instead of "$0"', () => {
      search(3);
      const cmp = fixture.componentInstance;
      const original = cmp.nightlyFrom.bind(cmp);
      vi.spyOn(cmp, 'nightlyFrom').mockImplementation((row) =>
        row.cabin.name.includes('Dogwood Den') ? null : original(row),
      );
      cmp.setSort('asc');
      cmp.store.sort.set('desc');
      fixture.detectChanges();
      expect(rowNames().at(-1)).toContain('Dogwood Den');
      cmp.store.sort.set('asc');
      fixture.detectChanges();
      expect(rowNames().at(-1)).toContain('Dogwood Den');
      const row = [...root.querySelectorAll('.rr-cl-row')].find((r) => r.textContent?.includes('Dogwood Den'))!;
      expect(row.querySelector('.rr-cl-price__amt')).toBeNull();
      expect(row.textContent).toContain('Rates shown when you view the cabin');
    });
  });

  it('says "1 night", not "1 nights", in the stay total', () => {
    search(1);
    const total = root.querySelector('.rr-cl-price__total')?.textContent ?? '';
    expect(total).toContain('total for 1 night');
    expect(total).not.toContain('1 nights');
  });
});

describe('cabins page helpers', () => {
  it('marks a night unavailable only when every cabin is taken that night', () => {
    const days = (status: 'available' | 'booked') => ({ '2026-12-20': status, '2026-12-21': 'booked' as const });
    const map: Record<number, CabinAvailability> = {};
    for (const id of [1, 2]) {
      map[id] = {
        cabinId: id,
        nightlyRate: 132,
        totalPrice: 0,
        currency: 'USD',
        available: true,
        days: id === 1 ? days('available') : days('booked'),
        dayRates: {},
        cleaningFee: 0,
      };
    }
    expect(nightsWithNoOpenCabin(map, [1, 2])).toEqual({ '2026-12-21': { status: 'unavailable' } });
    expect(nightsWithNoOpenCabin(map, [1, 2, 3])).toEqual({});
    expect(nightsWithNoOpenCabin({}, [1])).toEqual({});
  });

  it('formats the searched range like the toolbar mock', () => {
    expect(formatStayRange(new Date(2026, 11, 14), new Date(2026, 11, 17))).toBe('Dec 14 – 17, 2026');
    expect(formatStayRange(new Date(2026, 11, 30), new Date(2027, 0, 2))).toBe('Dec 30, 2026 – Jan 2, 2027');
    expect(formatStayRange(new Date(2027, 0, 30), new Date(2027, 1, 2))).toBe('Jan 30 – Feb 2, 2027');
  });
});
