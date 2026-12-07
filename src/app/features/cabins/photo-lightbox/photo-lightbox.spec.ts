import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PhotoLightbox,
  attachLightboxOpenerCapture,
  resetRecordedLightboxOpener,
} from './photo-lightbox';

const IMAGES = ['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg'];

@Component({
  imports: [PhotoLightbox],
  template: `
    <button id="opener" type="button" (click)="open.set(true)">Open</button>
    <p id="page-copy">Cabin details</p>
    <p id="already-hidden" aria-hidden="true">Already hidden</p>
    @if (open()) {
      <app-photo-lightbox
        [images]="images"
        title="Black Gum Getaway"
        [(index)]="index"
        (closed)="open.set(false)"
      />
    }
  `,
})
class Host {
  readonly images = IMAGES;
  readonly open = signal(false);
  readonly index = signal(0);

  constructor() {
    inject(DestroyRef).onDestroy(attachLightboxOpenerCapture(inject(DOCUMENT)));
  }
}

/** Opens the lightbox without attaching document capture listeners. */
@Component({
  imports: [PhotoLightbox],
  template: `
    @if (open()) {
      <app-photo-lightbox
        [images]="images"
        title="Black Gum Getaway"
        [(index)]="index"
        (closed)="open.set(false)"
      />
    }
  `,
})
class BareHost {
  readonly images = IMAGES;
  readonly open = signal(false);
  readonly index = signal(0);
}

describe('PhotoLightbox', () => {
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;
  const dialog = () => el.querySelector<HTMLElement>('[role="dialog"]');
  const mainImage = () => el.querySelector<HTMLImageElement>('.rr-lightbox__image');
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const touch = (type: 'touchstart' | 'touchend', x: number, y = 0) => {
    const event = new Event(type, { bubbles: true });
    const point = { clientX: x, clientY: y };
    Object.defineProperty(event, 'touches', { value: type === 'touchstart' ? [point] : [] });
    Object.defineProperty(event, 'changedTouches', { value: [point] });
    el.querySelector('.rr-lightbox__stage')!.dispatchEvent(event);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    el = fixture.nativeElement;
    fixture.detectChanges();
    const opener = el.querySelector<HTMLButtonElement>('#opener')!;
    opener.focus();
    opener.click();
    fixture.detectChanges();
  });

  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    fixture.destroy();
    el.remove();
    document.body.removeAttribute('style');
    resetRecordedLightboxOpener();
    vi.restoreAllMocks();
  });

  it('opens as a labelled modal dialog with the first photo and a position counter', () => {
    expect(dialog()?.getAttribute('aria-modal')).toBe('true');
    expect(dialog()?.getAttribute('aria-label')).toBe('Black Gum Getaway photo gallery');
    expect(mainImage()?.getAttribute('src')).toBe('/a.jpg');
    expect(mainImage()?.getAttribute('alt')).toBe('Black Gum Getaway photo 1 of 4');
    expect(el.querySelector('.rr-lightbox__title span')?.textContent?.trim()).toBe('1 of 4');
    expect(el.querySelector('[aria-label="Close photo gallery"]')).not.toBeNull();
    expect(el.querySelector('[aria-label="Previous photo"]')).not.toBeNull();
    expect(el.querySelector('[aria-label="Next photo"]')).not.toBeNull();
  });

  it('moves focus to Close on open and returns it to the opener on close', () => {
    expect(document.activeElement).toBe(el.querySelector('[aria-label="Close photo gallery"]'));
    el.querySelector<HTMLButtonElement>('[aria-label="Close photo gallery"]')!.click();
    fixture.detectChanges();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('#opener'));
  });

  it('closes on Escape and returns focus to the opener', () => {
    const event = press('Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('#opener'));
  });

  it('steps with the arrow keys and wraps at both ends', () => {
    press('ArrowRight');
    expect(mainImage()?.getAttribute('src')).toBe('/b.jpg');
    press('ArrowLeft');
    press('ArrowLeft');
    expect(mainImage()?.getAttribute('src')).toBe('/d.jpg');
    press('ArrowRight');
    expect(mainImage()?.getAttribute('src')).toBe('/a.jpg');
    expect(fixture.componentInstance.index()).toBe(0);
  });

  it('steps with the prev/next buttons and jumps with thumbnails', () => {
    el.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.click();
    fixture.detectChanges();
    expect(mainImage()?.getAttribute('src')).toBe('/b.jpg');
    el.querySelector<HTMLButtonElement>('[aria-label="Show photo 4 of 4"]')!.click();
    fixture.detectChanges();
    expect(mainImage()?.getAttribute('src')).toBe('/d.jpg');
    expect(el.querySelector('[aria-label="Show photo 4 of 4"]')?.getAttribute('aria-current')).toBe(
      'true',
    );
    expect(
      el.querySelector('[aria-label="Show photo 1 of 4"]')?.getAttribute('aria-current'),
    ).toBeNull();
  });

  it('swipes left for next and right for previous, ignoring short or vertical drags', () => {
    touch('touchstart', 300);
    touch('touchend', 200);
    expect(mainImage()?.getAttribute('src')).toBe('/b.jpg');
    touch('touchstart', 100);
    touch('touchend', 220);
    expect(mainImage()?.getAttribute('src')).toBe('/a.jpg');
    touch('touchstart', 100);
    touch('touchend', 120);
    touch('touchstart', 100, 0);
    touch('touchend', 180, 200);
    expect(mainImage()?.getAttribute('src')).toBe('/a.jpg');
  });

  it('traps Tab inside the dialog in both directions', () => {
    const focusable = Array.from(dialog()!.querySelectorAll<HTMLElement>('button'));
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    last.focus();
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    // Focus that escaped to <body> is pulled back in.
    (document.activeElement as HTMLElement).blur();
    press('Tab');
    expect(dialog()!.contains(document.activeElement)).toBe(true);
  });

  it('locks body scroll with position:fixed and restores the saved scrollY (iOS-safe)', () => {
    press('Escape');
    const scrollTo = vi.spyOn(window, 'scrollTo');
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 240 });
    el.querySelector<HTMLButtonElement>('#opener')!.click();
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-240px');
    expect(document.body.style.left).toBe('0px');
    expect(document.body.style.width).toBe('100%');
    press('Escape');
    expect(document.body.style.overflow).toBe('');
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');
    expect(scrollTo).toHaveBeenCalledWith(0, 240);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('returns focus to the clicked control even when that control was never focused', () => {
    press('Escape');
    resetRecordedLightboxOpener();
    const opener = el.querySelector<HTMLButtonElement>('#opener')!;
    const other = document.createElement('button');
    other.id = 'other-focus';
    other.textContent = 'Other';
    document.body.appendChild(other);
    other.focus();
    expect(document.activeElement).toBe(other);
    opener.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[aria-label="Close photo gallery"]'));
    el.querySelector<HTMLButtonElement>('[aria-label="Close photo gallery"]')!.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(opener);
    other.remove();
  });

  it('falls back to document.activeElement when no click target was recorded', () => {
    press('Escape');
    resetRecordedLightboxOpener();
    const opener = el.querySelector<HTMLButtonElement>('#opener')!;
    opener.focus();
    expect(document.activeElement).toBe(opener);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[aria-label="Close photo gallery"]'));
    press('Escape');
    expect(document.activeElement).toBe(opener);
  });

  it('makes background siblings inert and aria-hidden, then restores them on close', () => {
    const opener = el.querySelector('#opener')!;
    const copy = el.querySelector('#page-copy')!;
    const already = el.querySelector('#already-hidden')!;
    const lightbox = el.querySelector('app-photo-lightbox')!;
    expect(opener.getAttribute('inert')).toBe('');
    expect(opener.getAttribute('aria-hidden')).toBe('true');
    expect(copy.getAttribute('inert')).toBe('');
    expect(copy.getAttribute('aria-hidden')).toBe('true');
    expect(already.getAttribute('inert')).toBe('');
    expect(already.getAttribute('aria-hidden')).toBe('true');
    expect(lightbox.hasAttribute('inert')).toBe(false);
    expect(lightbox.getAttribute('aria-hidden')).not.toBe('true');
    expect(dialog()?.getAttribute('aria-hidden')).not.toBe('true');
    expect(document.body.hasAttribute('inert')).toBe(false);
    press('Escape');
    expect(opener.hasAttribute('inert')).toBe(false);
    expect(opener.hasAttribute('aria-hidden')).toBe(false);
    expect(copy.hasAttribute('inert')).toBe(false);
    expect(copy.hasAttribute('aria-hidden')).toBe(false);
    expect(already.hasAttribute('inert')).toBe(false);
    expect(already.getAttribute('aria-hidden')).toBe('true');
  });

  it('lazy-loads thumbnails and hides them from screen readers (buttons carry the label)', () => {
    const thumbs = el.querySelectorAll<HTMLImageElement>('.rr-lightbox__thumb img');
    expect(thumbs.length).toBe(4);
    thumbs.forEach((img) => {
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('alt')).toBe('');
    });
  });

  it('removes opener capture listeners on destroy so later clicks are not recorded', () => {
    press('Escape');
    const remove = vi.spyOn(document, 'removeEventListener');
    fixture.destroy();
    const handler = remove.mock.calls.find((call) => call[0] === 'click' && call[2] === true)?.[1];
    expect(handler).toEqual(expect.any(Function));
    expect(remove).toHaveBeenCalledWith('pointerdown', handler, true);
    expect(remove).toHaveBeenCalledWith('mousedown', handler, true);
    expect(remove).toHaveBeenCalledWith('click', handler, true);
    remove.mockRestore();
    resetRecordedLightboxOpener();

    const clicked = document.createElement('button');
    clicked.id = 'click-after-destroy';
    document.body.append(clicked);
    const focused = document.createElement('button');
    focused.id = 'focus-after-destroy';
    document.body.append(focused);
    focused.focus();
    clicked.click();

    const bare = TestBed.createComponent(BareHost);
    document.body.appendChild(bare.nativeElement);
    bare.componentInstance.open.set(true);
    bare.detectChanges();
    expect(bare.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    (
      bare.nativeElement.querySelector('[aria-label="Close photo gallery"]') as HTMLButtonElement
    ).click();
    bare.detectChanges();
    expect(document.activeElement).toBe(focused);
    bare.destroy();
    bare.nativeElement.remove();
    clicked.remove();
    focused.remove();
  });
});
