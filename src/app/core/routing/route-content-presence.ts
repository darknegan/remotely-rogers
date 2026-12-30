/** Minimum non-outlet markup in `<main>` before we treat route content as present. */
export const ROUTE_CONTENT_PRESENCE_MIN_CHARS = 80;

const OUTLET_ONLY = /^<router-outlet[^>]*>\s*<\/router-outlet>$/i;

/**
 * True when `main` HTML includes prerendered or hydrated route UI, not only an empty outlet.
 */
export function mainHtmlHasRouteContent(html: string): boolean {
  const trimmed = html.trim();
  if (trimmed.length < ROUTE_CONTENT_PRESENCE_MIN_CHARS) {
    return false;
  }
  const withoutOutlet = trimmed
    .replace(/<router-outlet[^>]*>\s*<\/router-outlet>/gi, '')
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
};

/** Whether the content-area route loader should be visible. */
export function shouldShowRouteContentLoader(input: RouteContentLoaderInputs): boolean {
  if (!input.isBrowser) {
    return false;
  }
  if (input.mainHasContent) {
    return false;
  }
  if (!input.delayElapsed) {
    return false;
  }
  if (input.navigating) {
    return true;
  }
  return !input.initialNavigationDone;
}