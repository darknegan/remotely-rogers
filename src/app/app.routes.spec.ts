import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { describe, expect, it, beforeEach } from 'vitest';

import { routes } from './app.routes';
import { SITE_LINKS } from './core/content/site-nav';
import { getPrefetchLoadersForPath } from './core/routing/prefetch-prerender-route';

const prerenderRoutesFile = path.join(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  'tools/prerender-routes.txt',
);

function runRedirect(path: string): UrlTree {
  const route = routes.find((entry) => entry.path === path);
  expect(route?.redirectTo).toBeDefined();
  const redirectTo = route!.redirectTo!;
  expect(typeof redirectTo).toBe('function');
  return TestBed.runInInjectionContext(() => (redirectTo as () => UrlTree)());
}

describe('app routes', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('redirects multi-cabin to /cabins#group', () => {
    const url = runRedirect('multi-cabin');
    expect(url.toString()).toBe('/cabins#group');
  });

  it('redirects preview/multi-cabin-stays to /cabins#group', () => {
    const url = runRedirect('preview/multi-cabin-stays');
    expect(url.toString()).toBe('/cabins#group');
  });

  it('does not expose Multi-Cabin in primary nav links', () => {
    expect(SITE_LINKS.some((link) => link.path === '/multi-cabin')).toBe(false);
  });

  it('maps every prerender route to a client prefetch loader', () => {
    const lines = fs
      .readFileSync(prerenderRoutesFile, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    for (const routePath of lines) {
      expect(
        getPrefetchLoadersForPath(routePath, routes).length,
        `expected prefetch for ${routePath}`,
      ).toBeGreaterThan(0);
    }
  });

  it('does not prefetch unknown paths that only match the catch-all', () => {
    expect(getPrefetchLoadersForPath('/this-route-does-not-exist', routes)).toEqual([]);
  });
});
