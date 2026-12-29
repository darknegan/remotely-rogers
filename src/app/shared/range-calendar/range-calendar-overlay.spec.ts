import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  RangeCalendarField,
  RangeCalendarOverlay,
  activeFieldFor,
  initialDraft,
} from './range-calendar-overlay';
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
    // jsdom does not implement scrolling; the scroll lock restores the offset with scrollTo.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    await TestBed.configureTestingModule({ imports: [OverlayHost] }).compileComponents();
    fixture = TestBed.createComponent(OverlayHost);
    host = fixture.componentInstance;
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    root.remove();
    document.documentElement.style.overflow = '';
    document.body.removeAttribute('style');
    document.querySelectorAll('.rr-rcal-layer').forEach((el) => el.remove());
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
    // The sheet is portaled to <body>, so query the document.
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.classList).toContain('rr-rcal-pop--sheet');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const titleId = dialog.getAttribute('aria-labelledby')!;
    expect(document.getElementById(titleId)?.textContent).toContain('Select dates');
    expect(document.querySelectorAll('[role="grid"]')).toHaveLength(1);
    expect(document.querySelector('.rr-rcal-scrim')).not.toBeNull();
    expect(document.querySelectorAll('.rr-rcal-pop__tile')).toHaveLength(2);
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.overflow).toBe('hidden');

    document.querySelector<HTMLButtonElement>('button[data-date="2026-12-14"]')!.click();
    fixture.detectChanges();
    expect(document.querySelector('.rr-rcal-pop__tile--active')?.textContent).toContain('Checkout');
    // Tiles fill live from the draft.
    expect(document.querySelectorAll('.rr-rcal-pop__tile strong')[0].textContent).toContain('Dec 14');
    expect(document.querySelectorAll('.rr-rcal-pop__tile strong')[1].textContent).toContain('Add date');

    (document.querySelector('.rr-rcal-scrim') as HTMLElement).click();
    fixture.detectChanges();
    expect(host.open()).toBe(false);
    expect(document.body.style.position).toBe('');
    expect(document.body.style.overflow).toBe('');
  });

  describe('sheet is a real modal', () => {
    const sheet = () => document.querySelector<HTMLElement>('.rr-rcal-layer');

    it('is moved to <body> (outside any stacking context) and removed on close', () => {
      host.layout.set('sheet');
      host.open.set(true);
      fixture.detectChanges();
      const layer = sheet()!;
      expect(layer.parentElement).toBe(document.body);
      expect(root.contains(layer)).toBe(false);
      host.open.set(false);
      fixture.detectChanges();
      expect(sheet()).toBeNull();
    });

    it('makes the rest of the page inert and aria-hidden, and restores it on close', () => {
      root.setAttribute('aria-hidden', 'false');
      host.layout.set('sheet');
      host.open.set(true);
      fixture.detectChanges();
      expect(root.hasAttribute('inert')).toBe(true);
      expect(root.getAttribute('aria-hidden')).toBe('true');
      expect(sheet()!.hasAttribute('inert')).toBe(false);
      host.open.set(false);
      fixture.detectChanges();
      expect(root.hasAttribute('inert')).toBe(false);
      expect(root.getAttribute('aria-hidden')).toBe('false');
    });

    it('returns focus to the pressed opener even when it was never focused (iOS) and body is active', () => {
      const trigger = root.querySelector<HTMLButtonElement>('#trigger')!;
      (document.activeElement as HTMLElement | null)?.blur();
      trigger.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      host.layout.set('sheet');
      trigger.click();
      fixture.detectChanges();
      expect(document.activeElement).not.toBe(trigger);
      (document.querySelector('.rr-rcal-pop__x') as HTMLElement).click();
      fixture.detectChanges();
      expect(host.open()).toBe(false);
      expect(document.activeElement).toBe(trigger);
    });

    it('restores focus, scroll lock and inert when the host closes it (after Apply)', () => {
      const trigger = root.querySelector<HTMLButtonElement>('#trigger')!;
      host.layout.set('sheet');
      trigger.click();
      fixture.detectChanges();
      host.open.set(false);
      fixture.detectChanges();
      expect(document.body.style.position).toBe('');
      expect(root.hasAttribute('inert')).toBe(false);
      expect(document.activeElement).toBe(trigger);
    });

    it('Escape on the sheet closes it', () => {
      host.layout.set('sheet');
      host.open.set(true);
      fixture.detectChanges();
      document
        .querySelector('[role="dialog"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(host.open()).toBe(false);
    });

    it('does not leave a layer, inert siblings or a scroll lock behind when destroyed while open', () => {
      host.layout.set('sheet');
      host.open.set(true);
      fixture.detectChanges();
      fixture.destroy();
      expect(sheet()).toBeNull();
      expect(document.body.style.position).toBe('');
      expect(root.hasAttribute('inert')).toBe(false);
    });
  });

  it('gives every sheet a unique title id', () => {
    const other = TestBed.createComponent(OverlayHost);
    other.detectChanges();
    host.layout.set('sheet');
    host.open.set(true);
    fixture.detectChanges();
    other.componentInstance.layout.set('sheet');
    other.componentInstance.open.set(true);
    other.detectChanges();
    const ids = [...document.querySelectorAll('[role="dialog"]')].map((el) => el.getAttribute('aria-labelledby'));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    other.destroy();
  });

  describe('desktop popover focus', () => {
    function focusOut(from: Element, to: Element | null): void {
      from.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }));
    }

    it('closes when focus leaves it for an element outside', () => {
      host.open.set(true);
      fixture.detectChanges();
      focusOut(day('2026-12-14'), root.querySelector('#outside'));
      fixture.detectChanges();
      expect(host.open()).toBe(false);
    });

    it('stays open for focus moves inside, to a picker trigger, or to nothing', () => {
      host.open.set(true);
      fixture.detectChanges();
      const trigger = root.querySelector<HTMLElement>('#trigger')!;
      trigger.setAttribute('data-rcal-trigger', '');
      focusOut(day('2026-12-14'), day('2026-12-15'));
      focusOut(day('2026-12-14'), trigger);
      focusOut(day('2026-12-14'), null);
      fixture.detectChanges();
      expect(host.open()).toBe(true);
    });
  });

  it('a click on the chosen check-out day is ignored, not a new check-in', () => {
    host.checkIn.set(d(14));
    host.checkOut.set(d(17));
    host.open.set(true);
    fixture.detectChanges();
    expect(day('2026-12-17').getAttribute('aria-disabled')).toBe('true');
    day('2026-12-17').click();
    fixture.detectChanges();
    expect(day('2026-12-14').classList).toContain('rr-rcal__d--check-in');
    expect(day('2026-12-17').classList).toContain('rr-rcal__d--check-out');
  });

  it('desktop popover: applies viewport shift on open and clears transform on close', async () => {
    const innerHeightSpy = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 120,
      bottom: 700,
      left: 0,
      right: 400,
      width: 400,
      height: 580,
      x: 0,
      y: 120,
      toJSON: () => ({}),
    } as DOMRect);

    host.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.style.transform).toMatch(/translateY\(-/);

    host.open.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog.style.transform).toBe('');

    innerHeightSpy.mockRestore();
    rectSpy.mockRestore();
  });

  it('draft helpers: the check-out field keeps the check-in; the next pick follows the draft', () => {
    expect(initialDraft(d(14), d(17), 'check-out')).toEqual({ checkIn: d(14), checkOut: null });
    expect(initialDraft(d(14), d(17), 'check-in')).toEqual({ checkIn: d(14), checkOut: d(17) });
    expect(activeFieldFor({ checkIn: null, checkOut: null })).toBe('check-in');
    expect(activeFieldFor({ checkIn: d(14), checkOut: null })).toBe('check-out');
    expect(activeFieldFor({ checkIn: d(14), checkOut: d(17) })).toBe('check-in');
  });
});
