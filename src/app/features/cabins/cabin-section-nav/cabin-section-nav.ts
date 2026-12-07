import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

export interface CabinSection {
  id: string;
  label: string;
}

/** Fraction of the viewport (from the top, below the sticky bars) that decides the current section. */
const ACTIVE_BAND = '-35% 0px -60% 0px';

function prefersReducedMotion(view: Window | null): boolean {
  return Boolean(view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * In-page jump for a `path#id` link (the app sets `<base href>`, so a bare `#id` would resolve to
 * `/#id`). Smooth-scrolls (instant under reduced motion), moves focus to the section and updates
 * the fragment. Returns false, leaving the link to navigate normally, when the section isn't here.
 */
export function scrollToSection(doc: Document, event: Event, id: string): boolean {
  const target = doc.getElementById(id);
  if (!target) {
    return false;
  }
  event.preventDefault();
  const view = doc.defaultView;
  target.scrollIntoView({
    behavior: prefersReducedMotion(view) ? 'auto' : 'smooth',
    block: 'start',
  });
  if (!target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus({ preventScroll: true });
  // Full path: with `<base href="/">` a bare `#id` would rewrite the URL to `/#id`.
  const here = view?.location;
  if (here) {
    view.history?.replaceState?.(view.history.state, '', `${here.pathname}${here.search}#${id}`);
  }
  return true;
}

/**
 * Sticky "On this page" nav. Highlights the section in view (IntersectionObserver) with
 * `aria-current="location"`, and smooth-scrolls to a section on click (instant under reduced
 * motion), landing below the sticky header and the nav itself via each section's scroll-margin.
 */
@Component({
  selector: 'app-cabin-section-nav',
  styleUrl: './cabin-section-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="rr-cd-snav" aria-label="On this page">
      @for (section of sections(); track section.id) {
        <a
          class="rr-cd-snav__link"
          [class.is-active]="active() === section.id"
          [attr.aria-current]="active() === section.id ? 'location' : null"
          [attr.href]="path() + '#' + section.id"
          [attr.data-section]="section.id"
          (click)="go($event, section.id)"
          >{{ section.label }}</a
        >
      }
    </nav>
  `,
})
export class CabinSectionNav {
  readonly sections = input.required<CabinSection[]>();
  readonly active = signal<string | null>(null);
  /** Page path, so the links also work when copied or opened in a new tab. */
  readonly path = input('');

  private readonly doc = inject(DOCUMENT);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private observer: IntersectionObserver | null = null;
  private visible = new Set<string>();

  constructor() {
    effect(() => {
      const sections = this.sections();
      untracked(() => {
        if (this.active() === null && sections[0]) {
          this.active.set(sections[0].id);
        }
      });
    });

    afterNextRender(() => this.observe());

    effect(() => {
      const id = this.active();
      untracked(() => this.revealActiveChip(id));
    });

    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());
  }

  go(event: MouseEvent, id: string): void {
    if (scrollToSection(this.doc, event, id)) {
      this.active.set(id);
    }
  }

  private observe(): void {
    if (!this.browser || typeof IntersectionObserver === 'undefined') {
      return;
    }
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this.visible.add(entry.target.id);
          } else {
            this.visible.delete(entry.target.id);
          }
        }
        const first = this.sections().find((section) => this.visible.has(section.id));
        if (first) {
          this.active.set(first.id);
        }
      },
      { rootMargin: ACTIVE_BAND, threshold: 0 },
    );
    for (const section of this.sections()) {
      const el = this.doc.getElementById(section.id);
      if (el) {
        this.observer.observe(el);
      }
    }
  }

  /** Keep the active chip visible in the horizontally scrolling mobile nav without moving the page. */
  private revealActiveChip(id: string | null): void {
    if (!this.browser || !id) {
      return;
    }
    const nav = this.host.nativeElement.querySelector('.rr-cd-snav') as HTMLElement | null;
    const link = nav?.querySelector(`[data-section="${id}"]`) as HTMLElement | null;
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) {
      return;
    }
    const left = link.offsetLeft - nav.offsetLeft;
    const right = left + link.offsetWidth;
    if (left < nav.scrollLeft || right > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = Math.max(0, left - 20);
    }
  }
}
