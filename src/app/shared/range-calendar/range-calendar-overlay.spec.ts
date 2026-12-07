import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { RangeCalendarField, RangeCalendarOverlay } from './range-calendar-overlay';
import { RangeCalendarDays, RangeSelection } from './range-calendar.model';

const d = (day: number, month = 11, year = 2026) => new Date(year, month, day);

function pricedDecJan(): RangeCalendarDays {
  const out: Record<string, { price: number }> = {};
  for (const [month, year] of [
    [11, 2026],
    [0, 2027],
  ]) {
    const count = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= count; day++) {
      out[`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`] = { price: 132 };
    }
  }
  return out;
}

@Component({
  imports: [RangeCalendarOverlay],
  template: `
    <div style="position: relative">
      <button type="button" id="trigger" (click)="open.set(true)">Dates</button>
      <app-range-calendar-overlay
        [(open)]="open"
        [layout]="layout()"
        [field]="field()"
        [checkIn]="checkIn()"
        [checkOut]="checkOut()"
        [days]="days()"
        [minDate]="today"
        [today]="today"
        (apply)="applied.push($event)"
      />
    </div>
    <p id="outside">Outside</p>
  `,
})
class OverlayHost {
  readonly today = d(6);
  readonly open = signal(false);
  readonly layout = signal<'popover' | 'sheet'>('popover');
  readonly field = signal<RangeCalendarField>('check-in');
  readonly checkIn = signal<Date | null>(null);
  readonly checkOut = signal<Date | null>(null);
  readonly days = signal<RangeCalendarDays>(pricedDecJan());
  readonly applied: RangeSelection[] = [];
}

describe('RangeCalendarOverlay', () => {
  let fixture: ComponentFixture<OverlayHost>;
  let host: OverlayHost;
  let root: HTMLElement;

  const day = (key: string) => {
    const button = root.querySelector<HTMLButtonElement>(`button[data-date="${key}"]`);
    if (!button) throw new Error(`missing ${key}`);
    return button;
  };
  const applyButton = () =>
    [...root.querySelectorAll<HTMLButtonElement>('.rr-rcal-btn--primary')].find((b) => /Apply/.test(b.textContent ?? ''))!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [OverlayHost] }).compileComponents();
    fixture = TestBed.createComponent(OverlayHost);
    host = fixture.componentInstance;
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
  });

  afterEach(() => {
    root.remove();
    document.documentElement.style.overflow = '';
  });

  it('renders nothing while closed', () => {
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it('desktop popover: two months, legend, live summary, Apply emits the exclusive range', async () => {
    host.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog.classList).toContain('rr-rcal-pop--below-start');
    expect(dialog.getAttribute('aria-modal')).toBeNull();
    expect(root.querySelectorAll('[role="grid"]')).toHaveLength(2);
    expect(root.querySelector('.rr-rcal-legend')?.textContent).toContain('Unavailable');
    expect(root.querySelector('.rr-rcal-pop__live')?.textContent).toContain('Select check-in');
    expect(applyButton().disabled).toBe(true);

    day('2026-12-14').click();
    fixture.detectChanges();
    expect(root.querySelector('.rr-rcal-pop__live')?.textContent).toContain('Select check-out');
    day('2026-12-17').click();
    fixture.detectChanges();
    expect(root.querySelector('.rr-rcal-pop__live')?.textContent).toContain('Dec 14 → Dec 17 · 3 nights');
    expect(root.querySelector('.rr-rcal-pop__sum')?.textContent).toContain('3 nights · $396');
    expect(applyButton().disabled).toBe(false);

    applyButton().click();
    fixture.detectChanges();
    expect(host.applied).toEqual([{ checkIn: d(14), checkOut: d(17) }]);
    expect(host.open()).toBe(false);
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it('Clear dates resets the draft; Escape closes without applying', () => {
    host.checkIn.set(d(14));
    host.checkOut.set(d(17));
    host.open.set(true);
    fixture.detectChanges();
    expect(day('2026-12-14').classList).toContain('rr-rcal__d--check-in');
    const clear = [...root.querySelectorAll<HTMLButtonElement>('.rr-rcal-btn--text')].find((b) =>
      /Clear dates/.test(b.textContent ?? ''),
    )!;
    clear.click();
    fixture.detectChanges();
    expect(day('2026-12-14').classList).not.toContain('rr-rcal__d--check-in');
    expect(applyButton().disabled).toBe(true);

    root
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(host.open()).toBe(false);
    expect(host.applied).toHaveLength(0);
  });

  it('opening from the check-out field keeps the check-in and asks for a new check-out', () => {
    host.checkIn.set(d(14));
    host.checkOut.set(d(17));
    host.field.set('check-out');
    host.open.set(true);
    fixture.detectChanges();
    expect(day('2026-12-14').classList).toContain('rr-rcal__d--check-in');
    expect(root.querySelector('.rr-rcal__d--check-out')).toBeNull();
    expect(root.querySelector('.rr-rcal-pop__live')?.textContent).toContain('Select check-out');
  });

  it('closes on a pointer-down outside its anchor', () => {
    host.open.set(true);
    fixture.detectChanges();
    root.querySelector('#outside')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(host.open()).toBe(false);
  });

  it('mobile sheet: one month, modal dialog, check-in/out tiles, scroll lock', () => {
    host.layout.set('sheet');
    host.open.set(true);
    fixture.detectChanges();
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog.classList).toContain('rr-rcal-pop--sheet');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(root.querySelector('#rr-rcal-sheet-title')?.textContent).toContain('Select dates');
    expect(root.querySelectorAll('[role="grid"]')).toHaveLength(1);
    expect(root.querySelector('.rr-rcal-scrim')).not.toBeNull();
    expect(root.querySelectorAll('.rr-rcal-pop__tile')).toHaveLength(2);
    expect(document.documentElement.style.overflow).toBe('hidden');

    day('2026-12-14').click();
    fixture.detectChanges();
    expect(root.querySelector('.rr-rcal-pop__tile--active')?.textContent).toContain('Checkout');

    (root.querySelector('.rr-rcal-scrim') as HTMLElement).click();
    fixture.detectChanges();
    expect(host.open()).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
  });
});
