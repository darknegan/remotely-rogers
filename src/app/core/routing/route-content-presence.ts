/** Selector for the in-main route loader (must be excluded from content detection). */
export const ROUTE_CONTENT_LOADER_SELECTOR = 'app-route-content-loader';

/** True when the served HTML includes Angular transfer state from prerender/SSR. */
export function documentHasPrerenderState(doc: Document): boolean {
  return !!doc.querySelector('script#ng-state[type="application/json"]');
}

/** Minimum non-outlet markup in `<main>` before we treat route content as present. */
export const ROUTE_CONTENT_PRESENCE_MIN_CHARS = 80;

const OUTLET_ONLY = /^<router-outlet[^>]*>\s*<\/router-outlet>$/i;

/**
 * True when `main` has a routed component host in the DOM (not only outlet / loader).
 */
export function mainElementHasRouteContent(main: Element): boolean {
  for (const child of Array.from(main.children)) {
    if (!(child instanceof HTMLElement)) {
      continue;
    }
    if (child.matches(ROUTE_CONTENT_LOADER_SELECTOR)) {
      continue;
    }
    if (child.tagName === 'ROUTER-OUTLET') {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * @deprecated String/HTML check — use {@link mainElementHasRouteContent} in the browser.
 */
export function mainHtmlHasRouteContent(html: string): boolean {
  const trimmed = html.trim();
  if (trimmed.length < ROUTE_CONTENT_PRESENCE_MIN_CHARS) {
    return false;
  }
  const withoutOutlet = trimmed
    .replace(/<router-outlet[^>]*>\s*<\/router-outlet>/gi, '')
    .replace(/<app-route-content-loader[\s\S]*?<\/app-route-content-loader>/gi, '')
    .trim();
  if (withoutOutlet.length < ROUTE_CONTENT_PRESENCE_MIN_CHARS) {
    return false;
  }
  if (OUTLET_ONLY.test(trimmed)) {
    return false;
  }
  return true;
}

export type RouteContentLoaderInputs = {
  navigating: boolean;
  initialNavigationDone: boolean;
  delayElapsed: boolean;
  mainHasContent: boolean;
  /** Server render must never show the client loader. */
  isBrowser: boolean;
  /** First paint had prerendered route markup; hide loader until the user navigates away. */
  suppressForHydratedPrerender: boolean;
};

/** Whether the content-area route loader should be visible. */
export function shouldShowRouteContentLoader(input: RouteContentLoaderInputs): boolean {
  if (!input.isBrowser) {
    return false;
  }
  if (input.suppressForHydratedPrerender) {
    return false;
  }
  if (input.mainHasContent) {
    return false;
  }
  if (!input.delayElapsed) {
    return false;
  }
  return true;
}
