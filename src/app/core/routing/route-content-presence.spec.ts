import { describe, expect, it } from 'vitest';

import {
  mainHtmlHasRouteContent,
  shouldShowRouteContentLoader,
} from './route-content-presence';

describe('mainHtmlHasRouteContent', () => {
  it('returns false for an empty outlet only', () => {
    expect(mainHtmlHasRouteContent('<router-outlet></router-outlet>')).toBe(false);
  });

  it('returns true when prerendered route markup is present', () => {
    const html =
      '<router-outlet></router-outlet><app-home><section class="rr-hero">Six private A-frames on 70 acres near Bentonville, Arkansas.</section></app-home>';
    expect(mainHtmlHasRouteContent(html)).toBe(true);
  });
});

describe('shouldShowRouteContentLoader', () => {
  const base = {
    isBrowser: true,
    delayElapsed: true,
    mainHasContent: false,
    navigating: false,
    initialNavigationDone: false,
  };

  it('never shows on the server', () => {
    expect(
      shouldShowRouteContentLoader({ ...base, isBrowser: false }),
    ).toBe(false);
  });

  it('never shows when main already has content', () => {
    expect(
      shouldShowRouteContentLoader({ ...base, mainHasContent: true }),
    ).toBe(false);
  });

  it('waits for the delay gate', () => {
    expect(
      shouldShowRouteContentLoader({ ...base, delayElapsed: false }),
    ).toBe(false);
  });

  it('shows during initial navigation before content arrives', () => {
    expect(shouldShowRouteContentLoader(base)).toBe(true);
  });

  it('shows while navigating when the outlet is empty', () => {
    expect(
      shouldShowRouteContentLoader({
        ...base,
        initialNavigationDone: true,
        navigating: true,
      }),
    ).toBe(true);
  });

  it('hides after navigation completes with content', () => {
    expect(
      shouldShowRouteContentLoader({
        ...base,
        initialNavigationDone: true,
        navigating: false,
        mainHasContent: true,
      }),
    ).toBe(false);
  });
});