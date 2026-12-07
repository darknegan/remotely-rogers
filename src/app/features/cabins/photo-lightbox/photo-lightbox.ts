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

/**
 * Full-screen photo viewer. Rendered only while open: the parent wraps it in `@if`,
 * so focus moves in on creation and returns to the opener on destroy.
 */
@Component({
  selector: 'app-photo-lightbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-lightbox.html',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class PhotoLightbox implements AfterViewInit, OnDestroy {
  private readonly doc = inject(DOCUMENT);
  private readonly opener = this.doc.activeElement as HTMLElement | null;
  private readonly previousOverflow = this.doc.body.style.overflow;
  private touchStartX: number | null = null;
  private touchStartY = 0;

  readonly images = input.required<string[]>();
  readonly title = input.required<string>();
  readonly index = model(0);
  readonly closed = output<void>();

  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly closeBtn = viewChild.required<ElementRef<HTMLButtonElement>>('closeBtn');

  constructor() {
    this.doc.body.style.overflow = 'hidden';
  }

  ngAfterViewInit(): void {
    this.closeBtn().nativeElement.focus();
  }

  ngOnDestroy(): void {
    this.doc.body.style.overflow = this.previousOverflow;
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