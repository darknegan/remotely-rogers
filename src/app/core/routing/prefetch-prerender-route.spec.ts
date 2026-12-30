/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import type { Route, Routes } from '@angular/router';

import {
  getPrefetchLoadersForPath,
  matchRouteForPrefetch,
  prefetchPrerenderRouteChunk,
  type RouteLoadFn,
} from './prefetch-prerender-route';

const groupBookingRoutes: Routes = [
  {
    path: 'group-booking',
    loadComponent: () => import('../../features/home/home').then((m) => m.Home),
    children: [
      {
        path: '',
        loadComponent: () => import('../../features/home/home').then((m) => m.Home),
      },
    ],
  },
];

describe('getPrefetchLoadersForPath', () => {
  it('includes parent and child loadComponent for /group-booking', () => {
    const loaders = getPrefetchLoadersForPath('/group-booking', groupBookingRoutes);
    expect(loaders.length).toBe(2);
  });

  it('includes cabin detail loader for slug paths', () => {
    const cabinRoutes: Routes = [
      {
        path: 'cabins/:slug',
        loadComponent: () => import('../../features/home/home').then((m) => m.Home),
      },
    ];
    const loaders = getPrefetchLoadersForPath(
      '/cabins/black-gum-getaway-cozy-forest-a-frame-near-bentonville',
      cabinRoutes,
    );
    expect(loaders.length).toBe(1);
  });

  it('returns no loaders for wildcard-only matches', () => {
    const wildcard: Routes = [
      {
        path: '**',
        loadComponent: () => import('../../features/home/home').then((m) => m.Home),
      },
    ];
    expect(getPrefetchLoadersForPath('/unknown', wildcard)).toEqual([]);
  });
});

describe('prefetchPrerenderRouteChunk', () => {
  it('does not throw when a matched loader rejects', async () => {
    const failing: RouteLoadFn = () => Promise.reject(new Error('stale chunk'));
    const ok: RouteLoadFn = () => import('../../features/home/home').then((m) => m.Home);

    const config: Routes = [
      { path: '', loadComponent: failing },
      { path: 'ok', loadComponent: ok },
    ];

    await expect(prefetchPrerenderRouteChunk('/', config)).resolves.toBeUndefined();
    await expect(prefetchPrerenderRouteChunk('/ok', config)).resolves.toBeUndefined();
  });

  it('resolves when loaders succeed', async () => {
    const config: Routes = [
      { path: '', loadComponent: () => import('../../features/home/home').then((m) => m.Home) },
    ];
    await expect(prefetchPrerenderRouteChunk('/', config)).resolves.toBeUndefined();
  });
});

describe('matchRouteForPrefetch (redirects)', () => {
  it('follows string redirects when matching loaders', () => {
    const testRoutes: Routes = [
      { path: 'preview/activities', redirectTo: 'activities', pathMatch: 'full' },
      {
        path: 'activities',
        loadComponent: () => import('../../features/home/home').then((m) => m.Home),
      },
    ];
    const match = matchRouteForPrefetch(testRoutes, '/preview/activities');
    expect(match?.loaders.length).toBe(1);
  });

  it('skips function redirects', () => {
    const fnRedirect: Routes = [
      {
        path: 'multi-cabin',
        redirectTo: () => null as never,
        pathMatch: 'full',
      },
    ];
    expect(matchRouteForPrefetch(fnRedirect, '/multi-cabin')).toBeNull();
  });
});
