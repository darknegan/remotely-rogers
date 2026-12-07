import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import { lockBodyScroll, resolveOpener, setBackgroundInert } from '../modal/modal-helpers';
import { RrIcon } from '../rr-icon/rr-icon';

const FOCUSABLE =
  'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

let dialogIds = 0;

/**
 * Accessible modal dialog shell (same behaviour as the photo lightbox): render it inside `@if`,
 * it moves focus to Close on open, traps Tab, closes on Escape or the scrim, makes the rest of
 * the page inert, locks page scroll, and returns focus to the opener when it is destroyed.
 * Below 820px it becomes a bottom sheet.
 */
@Component({
  selector: 'app-modal-dialog',
  styleUrl: './modal-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RrIcon],
  host: { '(document:keydown)': 'onKeydown($event)' },
  template: `
    <div class="rr-dlg" (click)="onScrim($event)">
      <div
        #box
        class="rr-dlg__box"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        [attr.aria-describedby]="subtitle() ? subtitleId : null"
      >
        <header class="rr-dlg__head">
          <div>
            <h2 class="rr-dlg__title" [id]="titleId">{{ heading() }}</h2>
            @if (subtitle()) {
              <p class="rr-dlg__sub" [id]="subtitleId">{{ subtitle() }}</p>
            }
          </div>
          <button
            #closeBtn
            type="button"
            class="rr-x"
            [attr.aria-label]="closeLabel()"
            (click)="closed.emit()"
          >
            <app-rr-icon name="close" />
          </button>
        </header>
        <div class="rr-dlg__body">
          <ng-content />
        </div>
      </div>
    </div>
  `,
})
export class ModalDialog implements OnInit, AfterViewInit, OnDestroy {
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly heading = input.required<string>();
  readonly subtitle = input<string | null>(null);
  readonly closeLabel = input('Close');
  /** Element to refocus on close. Falls back to whatever had focus when the dialog opened. */
  readonly opener = input<HTMLElement | null>(null);
  readonly closed = output<void>();

  readonly titleId = `rr-dlg-title-${++dialogIds}`;
  readonly subtitleId = `${this.titleId}-sub`;

  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly closeBtn = viewChild.required<ElementRef<HTMLButtonElement>>('closeBtn');
  private returnFocusTo: HTMLElement | null = null;
  private unlockScroll: (() => void) | null = null;
  private releaseInert: (() => void) | null = null;

  ngOnInit(): void {
    // The pressed control if the page passed one (iOS Safari never focuses a tapped button),
    // else whatever has focus now. Inputs are set by here; the view isn't rendered yet.
    this.returnFocusTo = this.opener() ?? resolveOpener(this.doc, null);
  }

  ngAfterViewInit(): void {
    this.unlockScroll = lockBodyScroll(this.doc);
    this.releaseInert = setBackgroundInert(this.doc, this.host.nativeElement);
    this.closeBtn().nativeElement.focus();
  }

  ngOnDestroy(): void {
    // Release first: an inert opener cannot take focus.
    this.releaseInert?.();
    this.releaseInert = null;
    this.unlockScroll?.();
    this.unlockScroll = null;
    const target = this.returnFocusTo;
    this.returnFocusTo = null;
    if (target && this.doc.contains(target)) {
      target.focus();
    }
  }

  onScrim(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closed.emit();
    } else if (event.key === 'Tab') {
      this.trapTab(event);
    }
  }

  private trapTab(event: KeyboardEvent): void {
    const root = this.box().nativeElement;
    const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    const active = this.doc.activeElement;
    if (!root.contains(active)) {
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
