import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  inject,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';

const FOCUSABLE =
  'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const SWIPE_MIN_PX = 40;

let lastClickTarget: HTMLElement | null = null;

function interactiveFrom(event: Event): HTMLElement | null {
  const target = event.target;
  if (!(target instanceof Node)) {
    return null;
  }
  const el = target instanceof HTMLElement ? target : target.parentElement;
  if (!el) {
    return null;
  }
  return el.closest<HTMLElement>(FOCUSABLE) ?? el;
}

function rememberClickTarget(event: Event): void {
  const el = interactiveFrom(event);
  if (el) {
    lastClickTarget = el;
  }
}

const CAPTURE = true;

/**
 * Records the click/pointer target so the lightbox can return focus even when
 * Safari/iOS leaves the opener unfocused. Call from the cabin page and remove
 * the listeners when leaving the route.
 */
export function attachLightboxOpenerCapture(doc: Document): () => void {
  doc.addEventListener('pointerdown', rememberClickTarget, CAPTURE);
  doc.addEventListener('mousedown', rememberClickTarget, CAPTURE);
  doc.addEventListener('click', rememberClickTarget, CAPTURE);
  return () => {
    doc.removeEventListener('pointerdown', rememberClickTarget, CAPTURE);
    doc.removeEventListener('mousedown', rememberClickTarget, CAPTURE);
    doc.removeEventListener('click', rememberClickTarget, CAPTURE);
    lastClickTarget = null;
  };
}

/** Clears the recorded click target. Used by specs that test the activeElement fallback. */
export function resetRecordedLightboxOpener(): void {
  lastClickTarget = null;
}

interface BodyLock {
  overflow: string;
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
}

interface InertSnapshot {
  el: HTMLElement;
  hadInertAttr: boolean;
  hadInertProp: boolean;
  ariaHidden: string | null;
}

/**
 * Full-screen photo viewer. Rendered only while open: the parent wraps it in `@if`,
 * so focus moves in on creation and returns to the opener on destroy.
 */
@Component({
  selector: 'app-photo-lightbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-lightbox.html',
})
export class PhotoLightbox implements AfterViewInit, OnDestroy {
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject(ElementRef<HTMLElement>);
  /**
   * The control that opened the dialog. Safari/iOS often leaves the clicked button
   * unfocused, so prefer the recorded click target and fall back to activeElement.
   */
  private readonly opener: HTMLElement | null;
  private bodyLock: BodyLock | null = null;
  private savedScrollY = 0;
  private inertSnapshots: InertSnapshot[] = [];
  private touchStartX: number | null = null;
  private touchStartY = 0;
  private readonly onDocKeydown = (event: KeyboardEvent) => this.onKeydown(event);

  readonly images = input.required<string[]>();
  readonly title = input.required<string>();
  readonly index = model(0);
  readonly closed = output<void>();

  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly closeBtn = viewChild.required<ElementRef<HTMLButtonElement>>('closeBtn');

  constructor() {
    const clicked = lastClickTarget && this.doc.contains(lastClickTarget) ? lastClickTarget : null;
    const active = this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    this.opener = clicked ?? active;
    this.lockScroll();
  }

  ngAfterViewInit(): void {
    this.setBackgroundInert();
    this.closeBtn().nativeElement.focus();
    this.doc.addEventListener('keydown', this.onDocKeydown, true);
  }

  ngOnDestroy(): void {
    this.doc.removeEventListener('keydown', this.onDocKeydown, true);
    this.clearBackgroundInert();
    this.unlockScroll();
    if (this.opener && this.doc.contains(this.opener)) {
      this.opener.focus();
    }
  }

  step(delta: number): void {
    const count = this.images().length;
    if (count > 1) {
      this.index.set((this.index() + delta + count) % count);
    }
  }

  onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.closed.emit();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        this.step(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.step(1);
        break;
      case 'Tab':
        this.trapTab(event);
        break;
    }
  }

  onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    this.touchStartX = event.touches.length === 1 && touch ? touch.clientX : null;
    this.touchStartY = touch?.clientY ?? 0;
  }

  onTouchEnd(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    if (this.touchStartX === null || !touch) {
      return;
    }
    const dx = touch.clientX - this.touchStartX;
    const dy = touch.clientY - this.touchStartY;
    this.touchStartX = null;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) {
      this.step(dx < 0 ? 1 : -1);
    }
  }

  private lockScroll(): void {
    const body = this.doc.body;
    if (!body) {
      return;
    }
    const view = this.doc.defaultView;
    const scrolling = this.doc.scrollingElement ?? this.doc.documentElement;
    this.savedScrollY = view?.scrollY ?? scrolling?.scrollTop ?? 0;
    this.bodyLock = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    };
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${this.savedScrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
  }

  private unlockScroll(): void {
    const saved = this.bodyLock;
    const body = this.doc.body;
    if (!saved || !body) {
      return;
    }
    body.style.overflow = saved.overflow;
    body.style.position = saved.position;
    body.style.top = saved.top;
    body.style.left = saved.left;
    body.style.right = saved.right;
    body.style.width = saved.width;
    this.bodyLock = null;
    this.doc.defaultView?.scrollTo(0, this.savedScrollY);
  }

  private setBackgroundInert(): void {
    this.clearBackgroundInert();
    let node: HTMLElement | null = this.host.nativeElement;
    while (node && node !== this.doc.body && node !== this.doc.documentElement) {
      const parent = node.parentElement;
      if (!parent) {
        break;
      }
      for (const child of Array.from(parent.children)) {
        if (child === node || !(child instanceof HTMLElement)) {
          continue;
        }
        const tag = child.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK') {
          continue;
        }
        this.inertSnapshots.push({
          el: child,
          hadInertAttr: child.hasAttribute('inert'),
          hadInertProp:
            'inert' in child && Boolean((child as HTMLElement & { inert?: boolean }).inert),
          ariaHidden: child.getAttribute('aria-hidden'),
        });
        child.setAttribute('inert', '');
        if ('inert' in child) {
          (child as HTMLElement & { inert: boolean }).inert = true;
        }
        child.setAttribute('aria-hidden', 'true');
      }
      node = parent;
    }
  }

  private clearBackgroundInert(): void {
    for (const snap of this.inertSnapshots) {
      if (!snap.hadInertAttr) {
        snap.el.removeAttribute('inert');
      }
      if ('inert' in snap.el) {
        (snap.el as HTMLElement & { inert: boolean }).inert = snap.hadInertProp;
      }
      if (snap.ariaHidden === null) {
        snap.el.removeAttribute('aria-hidden');
      } else {
        snap.el.setAttribute('aria-hidden', snap.ariaHidden);
      }
    }
    this.inertSnapshots = [];
  }

  private trapTab(event: KeyboardEvent): void {
    const focusable = Array.from(
      this.root().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE),
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    const active = this.doc.activeElement;
    if (!this.root().nativeElement.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}