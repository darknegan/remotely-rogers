import type { Routes } from '@angular/router';

import { routes } from '../../app.routes';
import { documentHasPrerenderState } from './route-content-presence';
import { prefetchPrerenderRouteChunk } from './prefetch-prerender-route';

/** Max wait for route chunks before boot on prerendered HTML. */
export const ROUTE_PREFETCH_TIMEOUT_MS = 1800;

export async function racePrefetchTimeout(
  prefetch: Promise<void>,
  timeoutMs: number,
): Promise<'completed' | 'timeout'> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    prefetch.then(() => 'completed' as const),
    new Promise<'timeout'>((resolve) => {
      timeoutId = setTimeout(() => resolve('timeout'), timeoutMs);
    }),
  ]);
  if (timeoutId) {
    clearTimeout(timeoutId);
  }
  return result;
}

export async function prefetchBeforeBootstrap(
  pathname: string,
  config: Routes,
  doc: Document,
  timeoutMs = ROUTE_PREFETCH_TIMEOUT_MS,
): Promise<'skipped' | 'completed' | 'timeout'> {
  if (!documentHasPrerenderState(doc)) {
    return 'skipped';
  }
  const outcome = await racePrefetchTimeout(
    prefetchPrerenderRouteChunk(pathname, config),
    timeoutMs,
  );
  return outcome;
}

export async function defaultClientPrefetch(pathname: string): Promise<'skipped' | 'completed' | 'timeout'> {
  if (typeof document === 'undefined') {
    return 'skipped';
  }
  return prefetchBeforeBootstrap(pathname, routes, document);
}
