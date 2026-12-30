/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import {
  ROUTE_CONTENT_LOADER_SELECTOR,
  mainElementHasRouteContent,
  mainHtmlHasRouteContent,
  shouldShowRouteContentLoader,
} from './route-content-presence';

function makeMain(children: HTMLElement[]): HTMLElement {
  const main = document.createElement('main');
  for (const child of children) {
    main.appendChild(child);
  }
  return main;
}

describe('mainElementHasRouteContent', () => {
  it('returns false for an empty outlet only', () => {
    const outlet = document.createElement('router-outlet');
    expect(mainElementHasRouteContent(makeMain([outlet]))).toBe(false);
  });

  it('returns false when only the route loader and outlet are present', () => {
    const loader = document.createElement(ROUTE_CONTENT_LOADER_SELECTOR);
    loader.innerHTML =
      '<span class="rr-route-content-loader__mark"></span><span class="rr-route-content-loader__label">Loading page…</span>';
    const outlet = document.createElement('router-outlet');
    expect(mainElementHasRouteContent(makeMain([loader, outlet]))).toBe(false);
  });

  it('does not treat the loader markup as route content even with long innerHTML', () => {
    const loader = document.createElement(ROUTE_CONTENT_LOADER_SELECTOR);
    loader.textContent = 'x'.repeat(500);
    const outlet = document.createElement('router-outlet');
    expect(mainHtmlHasRouteContent(`${loader.outerHTML}<router-outlet></router-outlet>`)).toBe(
      false,
    );
    expect(mainElementHasRouteContent(makeMain([loader, outlet]))).toBe(false);
  });

  it('returns true when a routed component host follows the outlet', () => {
    const outlet = document.createElement('router-outlet');
    const home = document.createElement('app-home');
    home.innerHTML = '<section class="rr-hero">Six private A-frames on 70 acres.</section>';
    expect(mainElementHasRouteContent(makeMain([outlet, home]))).toBe(true);
  });
});

describe('shouldShowRouteContentLoader', () => {
  const base = {
    isBrowser: true,
    delayElapsed: true,
    mainHasContent: false,
    navigating: false,
    initialNavigationDone: false,
    suppressForHydratedPrerender: false,
  };

  it('never shows when hydrating a prerendered first route', () => {
    expect(
      shouldShowRouteContentLoader({ ...base, suppressForHydratedPrerender: true }),
    ).toBe(false);
  });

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

  it('shows on CSR when navigation completed but main is still empty', () => {
    expect(
      shouldShowRouteContentLoader({
        ...base,
        initialNavigationDone: true,
        navigating: false,
        mainHasContent: false,
        delayElapsed: true,
      }),
    ).toBe(true);
  });
});
