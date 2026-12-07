import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lockBodyScroll, setBackgroundInert } from './modal-helpers';

describe('lockBodyScroll (reference-counted)', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 240 });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    document.body.style.cssText = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.style.cssText = '';
  });

  it('locks the body with position: fixed and restores styles and offset on release', () => {
    document.body.style.overflow = 'auto';
    const release = lockBodyScroll(document);
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-240px');
    expect(document.body.style.overflow).toBe('hidden');
    release();
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');
    expect(document.body.style.overflow).toBe('auto');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 240);
  });

  it('overlapping locks: only the last release restores the page, in either order', () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      (window.scrollTo as ReturnType<typeof vi.fn>).mockClear();
      const releases = [lockBodyScroll(document), lockBodyScroll(document)];
      // The second lock must not capture the already-locked body as "original" styles.
      expect(document.body.style.top).toBe('-240px');
      releases[order[0]]();
      expect(document.body.style.position).toBe('fixed');
      expect(window.scrollTo).not.toHaveBeenCalled();
      releases[order[1]]();
      expect(document.body.style.position).toBe('');
      expect(document.body.style.top).toBe('');
      expect(document.body.style.overflow).toBe('');
      expect(window.scrollTo).toHaveBeenCalledTimes(1);
      expect(window.scrollTo).toHaveBeenCalledWith(0, 240);
    }
  });

  it('a release function is idempotent and cannot release another modal’s lock', () => {
    const first = lockBodyScroll(document);
    const second = lockBodyScroll(document);
    first();
    first();
    expect(document.body.style.position).toBe('fixed');
    second();
    expect(document.body.style.position).toBe('');
  });

  it('can lock again after everything was released', () => {
    lockBodyScroll(document)();
    const release = lockBodyScroll(document);
    expect(document.body.style.position).toBe('fixed');
    release();
    expect(document.body.style.position).toBe('');
  });
});

describe('setBackgroundInert (reference-counted)', () => {
  let page: HTMLElement;
  let header: HTMLElement;
  let main: HTMLElement;
  let dialogA: HTMLElement;
  let dialogB: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="page"><header id="header"></header><main id="main"><button id="open">Open</button></main></div>
      <div id="dialog-a"></div>
      <div id="dialog-b"></div>`;
    page = document.getElementById('page')!;
    header = document.getElementById('header')!;
    main = document.getElementById('main')!;
    dialogA = document.getElementById('dialog-a')!;
    dialogB = document.getElementById('dialog-b')!;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('makes siblings of the modal and its ancestors inert and aria-hidden, then restores them', () => {
    header.setAttribute('aria-hidden', 'false');
    const release = setBackgroundInert(document, dialogA);
    expect(page.hasAttribute('inert')).toBe(true);
    expect(page.getAttribute('aria-hidden')).toBe('true');
    expect(dialogB.hasAttribute('inert')).toBe(true);
    expect(dialogA.hasAttribute('inert')).toBe(false);
    release();
    expect(page.hasAttribute('inert')).toBe(false);
    expect(page.hasAttribute('aria-hidden')).toBe(false);
    expect(dialogB.hasAttribute('inert')).toBe(false);
    expect(header.getAttribute('aria-hidden')).toBe('false');
  });

  it('nested: the page stays inert until the last modal releases, in either order', () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const releaseA = setBackgroundInert(document, dialogA);
      // B opens on top of A: A (and the page) go inert for B as well.
      const releaseB = setBackgroundInert(document, dialogB);
      expect(dialogA.hasAttribute('inert')).toBe(true);
      const releases = [releaseA, releaseB];
      releases[order[0]]();
      expect(page.hasAttribute('inert')).toBe(true);
      expect(page.getAttribute('aria-hidden')).toBe('true');
      releases[order[1]]();
      for (const el of [page, dialogA, dialogB, header, main]) {
        expect(el.hasAttribute('inert')).toBe(false);
        expect(el.hasAttribute('aria-hidden')).toBe(false);
      }
    }
  });

  it('keeps an inert attribute the page already had', () => {
    page.setAttribute('inert', '');
    page.setAttribute('aria-hidden', 'true');
    const first = setBackgroundInert(document, dialogA);
    const second = setBackgroundInert(document, dialogB);
    first();
    second();
    expect(page.hasAttribute('inert')).toBe(true);
    expect(page.getAttribute('aria-hidden')).toBe('true');
  });

  it('release is idempotent', () => {
    const first = setBackgroundInert(document, dialogA);
    const second = setBackgroundInert(document, dialogB);
    first();
    first();
    expect(page.hasAttribute('inert')).toBe(true);
    second();
    expect(page.hasAttribute('inert')).toBe(false);
  });
});
