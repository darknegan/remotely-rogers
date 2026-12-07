import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { RangeCalendar } from './range-calendar';
import {
  RANGE_CONFLICT_NOTICE,
  RangeCalendarDays,
  RangeCalendarState,
  RangeSelection,
} from './range-calendar.model';

const d = (day: number, month = 11, year = 2026) => new Date(year, month, day);

function daysFor(month: number, year: number, withPrices: boolean): Record<string, { price?: number; minNights?: number }> {
  const out: Record<string, { price?: number; minNights?: number }> = {};
  const count = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= count; day++) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const weekday = new Date(year, month, day).getDay();
    out[key] = {
      ...(withPrices ? { price: 132 } : {}),
      ...(weekday === 5 || weekday === 6 ? { minNights: 2 } : {}),
    };
  }
  return out;
}

function sampleDays(withPrices = true): RangeCalendarDays {
  return {
    ...daysFor(11, 2026, withPrices),
    ...daysFor(0, 2027, withPrices),
    '2026-12-11': { status: 'unavailable' },
    '2026-12-12': { status: 'unavailable' },
  };
}

@Component({
  imports: [RangeCalendar],
  template: `
    <app-range-calendar
      [checkIn]="range().checkIn"
      [checkOut]="range().checkOut"
      [(month)]="month"
      [months]="months()"
      [days]="days()"
      [minDate]="today"
      [today]="today"
      [state]="state()"
      [readOnly]="readOnly()"
      (rangeChange)="onRange($event)"
      (retry)="retries = retries + 1"
      (escape)="escapes = escapes + 1"
    />
  `,
})
class HostComponent {
  readonly today = d(6);
  readonly range = signal<RangeSelection>({ checkIn: null, checkOut: null });
  readonly month = signal(d(1));
  readonly months = signal<1 | 2>(2);
  readonly days = signal<RangeCalendarDays>(sampleDays());
  readonly state = signal<RangeCalendarState>('ready');
  readonly readOnly = signal(false);
  readonly emitted: RangeSelection[] = [];
  retries = 0;
  escapes = 0;

  onRange(selection: RangeSelection): void {
    this.emitted.push(selection);
    this.range.set(selection);
  }
}

function dayButton(root: HTMLElement, key: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>(`button[data-date="${key}"]`);
  if (!button) {
    throw new Error(`No day button for ${key}`);
  }
  return button;
}

describe('RangeCalendar', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let root: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
  });

  it('renders two months as labelled grids with Sunday-first weekday headers', () => {
    const grids = root.querySelectorAll('[role="grid"]');
    expect(grids).toHaveLength(2);
    const titles = [...root.querySelectorAll('.rr-rcal__mt')].map((el) => el.textContent?.trim());
    expect(titles).toEqual(['December 2026', 'January 2027']);
    expect(grids[0].getAttribute('aria-labelledby')).toBe(root.querySelector('.rr-rcal__mt')!.id);
    expect(root.querySelector('[role="columnheader"]')?.textContent?.trim()).toBe('Su');
  });

  it('shows one month when months = 1', () => {
    host.months.set(1);
    fixture.detectChanges();
    expect(root.querySelectorAll('[role="grid"]')).toHaveLength(1);
  });

  it('marks unavailable nights with a strike-through class, aria-disabled and an aria-label', () => {
    const blocked = dayButton(root, '2026-12-11');
    expect(blocked.classList).toContain('rr-rcal__d--unavailable');
    expect(blocked.getAttribute('aria-disabled')).toBe('true');
    expect(blocked.getAttribute('aria-label')).toContain('unavailable');
    blocked.click();
    fixture.detectChanges();
    expect(host.emitted).toHaveLength(0);
  });

  it('renders past days as non-focusable cells', () => {
    expect(root.querySelector('button[data-date="2026-12-03"]')).toBeNull();
    const past = root.querySelector('[data-date="2026-12-03"]');
    expect(past?.getAttribute('aria-label')).toContain('past date');
  });

  it('marks check-in "In", check-out "Out" and the stay band after two picks', () => {
    dayButton(root, '2026-12-14').click();
    fixture.detectChanges();
    dayButton(root, '2026-12-17').click();
    fixture.detectChanges();

    expect(host.emitted.at(-1)).toEqual({ checkIn: d(14), checkOut: d(17) });
    const checkIn = dayButton(root, '2026-12-14');
    const checkOut = dayButton(root, '2026-12-17');
    expect(checkIn.textContent).toContain('In');
    expect(checkIn.classList).toContain('rr-rcal__d--check-in');
    expect(checkOut.textContent).toContain('Out');
    expect(checkOut.getAttribute('aria-label')).toContain('check-out, selected');
    const band = dayButton(root, '2026-12-15');
    expect(band.classList).toContain('rr-rcal__d--in-stay');
    expect(band.classList).toContain('rr-rcal__d--join');
    expect(band.parentElement?.getAttribute('aria-selected')).toBe('true');
  });

  it('shows nightly prices only when every visible bookable day has a price', () => {
    expect(dayButton(root, '2026-12-15').textContent).toContain('$132');
    host.days.set({ ...sampleDays(), '2027-01-20': {} });
    fixture.detectChanges();
    expect(dayButton(root, '2026-12-15').textContent).not.toContain('$132');
    host.days.set(sampleDays(false));
    fixture.detectChanges();
    expect(root.textContent).not.toContain('$');
  });

  it('disables check-outs under the minimum stay and explains why', () => {
    dayButton(root, '2026-12-18').click();
    fixture.detectChanges();
    const tooShort = dayButton(root, '2026-12-19');
    expect(tooShort.textContent).toContain('min 2');
    expect(tooShort.getAttribute('aria-disabled')).toBe('true');
    expect(tooShort.getAttribute('aria-label')).toContain('2-night minimum');

    tooShort.click();
    fixture.detectChanges();
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Minimum stay is 2 nights.');
    expect(alert?.textContent).toContain('Sun, Dec 20');
    expect(dayButton(root, '2026-12-19').classList).toContain('rr-rcal__d--invalid');
    expect(host.range()).toEqual({ checkIn: d(18), checkOut: null });

    dayButton(root, '2026-12-20').click();
    fixture.detectChanges();
    expect(host.range()).toEqual({ checkIn: d(18), checkOut: d(20) });
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('resets with a conflict notice when the range crosses unavailable nights', () => {
    dayButton(root, '2026-12-09').click();
    fixture.detectChanges();
    const beyond = dayButton(root, '2026-12-14');
    expect(beyond.classList).toContain('rr-rcal__d--conflict');
    beyond.click();
    fixture.detectChanges();
    expect(host.range()).toEqual({ checkIn: null, checkOut: null });
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(RANGE_CONFLICT_NOTICE);
  });

  it('shows a skeleton with aria-busy and disabled navigation while loading', () => {
    host.state.set('loading');
    fixture.detectChanges();
    expect(root.querySelector('[role="grid"]')?.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelectorAll('.rr-rcal__d--skeleton').length).toBeGreaterThan(28);
    expect(root.querySelector('button[data-date]')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('.rr-rcal__nav--next')?.disabled).toBe(true);
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Loading availability');
  });

  it('shows an error panel with Retry', () => {
    host.state.set('error');
    fixture.detectChanges();
    expect(root.querySelector('[role="grid"]')).toBeNull();
    const alert = root.querySelector('.rr-rcal__err');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('Couldn’t load availability.');
    alert!.querySelector('button')!.click();
    expect(host.retries).toBe(1);
  });

  it('is browse-only when read-only: banner, no day buttons', () => {
    host.readOnly.set(true);
    fixture.detectChanges();
    expect(root.querySelector('.rr-rcal__ro')?.textContent).toContain('browsing only');
    expect(root.querySelector('button[data-date]')).toBeNull();
    expect(root.querySelector('[data-date="2026-12-15"]')?.getAttribute('aria-label')).toContain('browsing only');
  });

  describe('keyboard', () => {
    function key(target: HTMLElement, keyName: string, init: KeyboardEventInit = {}): void {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true, ...init }));
      fixture.detectChanges();
    }

    it('uses a single tab stop (today when nothing is picked)', () => {
      const stops = root.querySelectorAll('button[data-date][tabindex="0"]');
      expect(stops).toHaveLength(1);
      expect(stops[0].getAttribute('data-date')).toBe('2026-12-06');
    });

    it('moves focus with arrows, Home and End', async () => {
      const start = dayButton(root, '2026-12-15');
      start.focus();
      key(start, 'ArrowRight');
      expect(document.activeElement?.getAttribute('data-date')).toBe('2026-12-16');
      key(document.activeElement as HTMLElement, 'ArrowDown');
      expect(document.activeElement?.getAttribute('data-date')).toBe('2026-12-23');
      key(document.activeElement as HTMLElement, 'ArrowUp');
      key(document.activeElement as HTMLElement, 'ArrowLeft');
      expect(document.activeElement?.getAttribute('data-date')).toBe('2026-12-15');
      key(document.activeElement as HTMLElement, 'Home');
      expect(document.activeElement?.getAttribute('data-date')).toBe('2026-12-13');
      key(document.activeElement as HTMLElement, 'End');
      expect(document.activeElement?.getAttribute('data-date')).toBe('2026-12-19');
      expect(root.querySelectorAll('button[data-date][tabindex="0"]')).toHaveLength(1);
    });

    it('clamps at the first selectable day', () => {
      const today = dayButton(root, '2026-12-06');
      today.focus();
      key(today, 'ArrowLeft');
      expect(document.activeElement?.getAttribute('data-date')).toBe('2026-12-06');
    });

    it('PageDown moves a month and shifts the window when needed', async () => {
      const jan = dayButton(root, '2027-01-14');
      jan.focus();
      key(jan, 'PageDown');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(host.month().getMonth()).toBe(0);
      expect(host.month().getFullYear()).toBe(2027);
      expect(document.activeElement?.getAttribute('data-date')).toBe('2027-02-14');
    });

    it('Enter / click on a focused day picks it, Escape bubbles to the host', () => {
      const day = dayButton(root, '2026-12-14');
      day.focus();
      day.click();
      fixture.detectChanges();
      expect(host.range()).toEqual({ checkIn: d(14), checkOut: null });
      key(document.activeElement as HTMLElement, 'Escape');
      expect(host.escapes).toBe(1);
    });
  });
});
