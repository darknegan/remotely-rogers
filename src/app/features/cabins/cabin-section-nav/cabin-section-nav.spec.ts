import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CabinSection, CabinSectionNav } from './cabin-section-nav';

@Component({
  imports: [CabinSectionNav],
  template: `
    <app-cabin-section-nav [sections]="sections" path="/cabins/black-gum-getaway" />
    <section id="overview"><h2>Overview</h2></section>
    <section id="amenities"><h2>Amenities</h2></section>
    <section id="reviews"><h2>Reviews</h2></section>
  `,
})
class NavHost {
  readonly sections: CabinSection[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'amenities', label: 'Amenities' },
    { id: 'reviews', label: 'Reviews' },
  ];
}

describe('CabinSectionNav', () => {
  let fixture: ComponentFixture<NavHost>;
  let root: HTMLElement;
  let scrollCalls: { id: string; options: ScrollIntoViewOptions }[];
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const link = (id: string) => root.querySelector<HTMLAnchorElement>(`a[data-section="${id}"]`)!;

  function mockReducedMotion(reduce: boolean): void {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: reduce && query.includes('reduce'),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }),
    });
  }

  beforeEach(async () => {
    scrollCalls = [];
    Element.prototype.scrollIntoView = function (
      this: Element,
      options?: boolean | ScrollIntoViewOptions,
    ) {
      scrollCalls.push({ id: this.id, options: options as ScrollIntoViewOptions });
    };
    await TestBed.configureTestingModule({ imports: [NavHost] }).compileComponents();
    fixture = TestBed.createComponent(NavHost);
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.detectChanges();
  });

  afterEach(() => {
    root.remove();
    vi.restoreAllMocks();
    Element.prototype.scrollIntoView = originalScrollIntoView;
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it('is a labelled nav of real in-page links, first section current', () => {
    const nav = root.querySelector('nav')!;
    expect(nav.getAttribute('aria-label')).toBe('On this page');
    expect(link('amenities').getAttribute('href')).toBe('/cabins/black-gum-getaway#amenities');
    expect(link('overview').getAttribute('aria-current')).toBe('location');
    expect(link('amenities').hasAttribute('aria-current')).toBe(false);
  });

  it('click smooth-scrolls to the section, moves focus there and marks it current', () => {
    mockReducedMotion(false);
    const before = location.href;
    window.history.replaceState(null, '', '/cabins/black-gum?adults=2');
    const replace = vi.spyOn(window.history, 'replaceState');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link('reviews').dispatchEvent(click);
    fixture.detectChanges();

    expect(click.defaultPrevented).toBe(true);
    expect(scrollCalls).toEqual([
      { id: 'reviews', options: { behavior: 'smooth', block: 'start' } },
    ]);
    const target = root.querySelector('#reviews')!;
    expect(document.activeElement).toBe(target);
    expect(target.getAttribute('tabindex')).toBe('-1');
    expect(link('reviews').getAttribute('aria-current')).toBe('location');
    expect(link('overview').hasAttribute('aria-current')).toBe(false);
    // Keeps the page path: a bare '#reviews' would become '/#reviews' under <base href="/">.
    expect(replace).toHaveBeenCalledWith(
      window.history.state,
      '',
      '/cabins/black-gum?adults=2#reviews',
    );
    expect(location.pathname).toBe('/cabins/black-gum');
    replace.mockRestore();
    window.history.replaceState(null, '', before);
  });

  it('jumps without animation under prefers-reduced-motion', () => {
    mockReducedMotion(true);
    link('amenities').click();
    expect(scrollCalls[0]?.options.behavior).toBe('auto');
  });
});
