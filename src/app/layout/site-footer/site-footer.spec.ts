import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, beforeEach } from 'vitest';

import { SiteFooter } from './site-footer';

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

describe('SiteFooter Check availability contrast', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SiteFooter],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('brass CTA uses ink on brass (not footer link tan) for WCAG AA', () => {
    const fixture = TestBed.createComponent(SiteFooter);
    fixture.detectChanges();
    const cta = fixture.nativeElement.querySelector(
      '.rr-footer a.rr-btn--brass',
    ) as HTMLAnchorElement | null;
    expect(cta?.textContent?.trim()).toMatch(/Check availability/i);
    expect(contrastRatio('#2B1F17', '#B08A4A')).toBeGreaterThan(4.5);
    expect(contrastRatio('#2B1F17', '#C9A464')).toBeGreaterThan(4.5);
    expect(contrastRatio('#2B1F17', '#C9A464')).toBeGreaterThan(4.5);
    expect(contrastRatio('#D9CFBD', '#B08A4A')).toBeLessThan(3);
  });
});