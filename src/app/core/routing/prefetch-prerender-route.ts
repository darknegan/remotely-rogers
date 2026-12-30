import type { Route, Routes } from '@angular/router';

export type RouteLoadFn = NonNullable<Route['loadComponent']>;

type MatchResult = {
  loaders: RouteLoadFn[];
  matchedWildcard: boolean;
};

/**
 * Loads lazy `loadComponent` factories for the current URL before bootstrap so prerendered
 * HTML can hydrate without the router clearing `<main>` while waiting on a chunk.
 *
 * `withEnabledBlockingInitialNavigation()` does not replace this: it runs after
 * `bootstrapApplication` has started, so the outlet can still go empty before the lazy
 * factory resolves on a slow link.
 */
export async function prefetchPrerenderRouteChunk(pathname: string, config: Routes): Promise<void> {
  const loaders = getPrefetchLoadersForPath(pathname, config);
  if (!loaders.length) {
    return;
  }
  await Promise.all(
    loaders.map((load) =>
      Promise.resolve(load()).then(
        () => undefined,
        () => undefined,
      ),
    ),
  );
}

/** Resolved `loadComponent` calls for this pathname (empty when no prefetch applies). */
export function getPrefetchLoadersForPath(pathname: string, config: Routes): RouteLoadFn[] {
  const match = matchRouteForPrefetch(config, pathname);
  if (!match || match.matchedWildcard || !match.loaders.length) {
    return [];
  }
  return match.loaders;
}

export function matchRouteForPrefetch(config: Routes, pathname: string): MatchResult | null {
  const segments = pathnameToSegments(pathname);
  return matchAtLevel(config, segments, config);
}

function pathnameToSegments(pathname: string): string[] {
  const path = pathname.split('?')[0]?.split('#')[0] ?? '';
  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return trimmed ? trimmed.split('/') : [];
}

function matchAtLevel(
  routesAtLevel: Routes,
  segments: string[],
  rootConfig: Routes,
): MatchResult | null {
  for (const route of routesAtLevel) {
    if (route.redirectTo !== undefined) {
      const redirected = redirectTargetSegments(route, segments, rootConfig);
      if (redirected !== undefined) {
        return matchAtLevel(rootConfig, redirected, rootConfig);
      }
      continue;
    }

    const consumed = matchPathSegments(route.path ?? '', segments);
    if (consumed === null) {
      continue;
    }

    const rest = segments.slice(consumed);
    const loaders: RouteLoadFn[] = [];
    if (route.loadComponent) {
      loaders.push(route.loadComponent);
    }

    if (route.path === '**') {
      return { loaders, matchedWildcard: true };
    }

    if (route.children?.length) {
      const child = matchAtLevel(route.children, rest, rootConfig);
      if (!child && rest.length > 0) {
        continue;
      }
      if (child) {
        loaders.push(...child.loaders);
        return {
          loaders,
          matchedWildcard: child.matchedWildcard,
        };
      }
    }

    if (rest.length > 0) {
      continue;
    }

    return { loaders, matchedWildcard: false };
  }

  return null;
}

function matchPathSegments(path: string, segments: string[]): number | null {
  if (path === '**') {
    return segments.length;
  }
  const parts = path === '' ? [] : path.split('/');
  if (parts.length > segments.length) {
    return null;
  }
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const seg = segments[i];
    if (part.startsWith(':') || part === seg) {
      continue;
    }
    return null;
  }
  return parts.length;
}

function redirectTargetSegments(
  route: Route,
  segments: string[],
  rootConfig: Routes,
): string[] | undefined {
  if (typeof route.redirectTo === 'function') {
    return undefined;
  }
  const path = route.path ?? '';
  const pathSegs = path === '' ? [] : path.split('/');

  if (route.pathMatch === 'full') {
    if (!segmentsEqual(segments, pathSegs)) {
      return undefined;
    }
  } else if (pathSegs.length > 0 && !segmentsStartsWith(segments, pathSegs)) {
    return undefined;
  }

  const to = route.redirectTo;
  if (typeof to !== 'string') {
    return undefined;
  }

  if (to.includes('/') && !to.startsWith('/')) {
    return to.split('/').filter(Boolean);
  }
  if (to.startsWith('/')) {
    return pathnameToSegments(to);
  }
  return [to];
}

function segmentsEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function segmentsStartsWith(full: string[], prefix: string[]): boolean {
  return prefix.length <= full.length && prefix.every((v, i) => full[i] === v);
}
