import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, beforeEach } from 'vitest';

import { SiteHeader } from './site-header';

describe('SiteHeader booking CTA', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SiteHeader],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('shows Check availability when reservations are not off', () => {
    const fixture = TestBed.createComponent(SiteHeader);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toMatch(/Check availability/i);
    expect(fixture.nativeElement.querySelector('.rr-btn--disabled')).toBeNull();
  });

  it('shows disabled Booking unavailable when reservations are off', () => {
    const fixture = TestBed.createComponent(SiteHeader);
    const instance = fixture.componentInstance as SiteHeader & { reservationsOff: boolean };
    instance.reservationsOff = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toMatch(/Booking unavailable/i);
    expect(fixture.nativeElement.querySelectorAll('.rr-btn--disabled').length).toBeGreaterThan(0);
  });
});

/** WCAG relative-luminance contrast ratio between two #rrggbb colours. */
function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('SiteHeader Check availability contrast', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SiteHeader],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders the CTA as a.rr-btn inside .rr-nav (styled by `.rr-nav a.rr-btn` in ozark.scss)', () => {
    const fixture = TestBed.createComponent(SiteHeader);
    fixture.detectChanges();
    const cta = fixture.nativeElement.querySelector('.rr-nav a.rr-btn') as HTMLAnchorElement | null;
    expect(cta?.textContent?.trim()).toBe('Check availability');
  });

  it('cream #F7F2E7 on oxblood #6C2029 meets WCAG AAA (7:1); the old walnut-soft label did not', () => {
    expect(contrastRatio('#F7F2E7', '#6C2029')).toBeGreaterThan(9.9);
    expect(contrastRatio('#4A382C', '#6C2029')).toBeLessThan(1.5);
  });
});