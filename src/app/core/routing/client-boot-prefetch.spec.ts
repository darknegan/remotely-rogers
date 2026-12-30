/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';

import {
  ROUTE_PREFETCH_TIMEOUT_MS,
  prefetchBeforeBootstrap,
  racePrefetchTimeout,
} from './client-boot-prefetch';

describe('racePrefetchTimeout', () => {
  it('resolves completed when prefetch finishes first', async () => {
    await expect(racePrefetchTimeout(Promise.resolve(), 500)).resolves.toBe('completed');
  });

  it('resolves timeout when prefetch is slow', async () => {
    const slow = new Promise<void>(() => {
      /* never resolves */
    });
    const outcome = await racePrefetchTimeout(slow, 20);
    expect(outcome).toBe('timeout');
  });
});

describe('prefetchBeforeBootstrap', () => {
  it('skips when there is no prerender transfer state', async () => {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = '<app-root></app-root>';
    const outcome = await prefetchBeforeBootstrap('/', [], doc);
    expect(outcome).toBe('skipped');
  });

  it('completes when prerender state is present and prefetch resolves', async () => {
    const doc = document.implementation.createHTMLDocument();
    const script = doc.createElement('script');
    script.id = 'ng-state';
    script.type = 'application/json';
    script.textContent = '{}';
    doc.body.appendChild(script);

    const outcome = await prefetchBeforeBootstrap(
      '/',
      [{ path: '', loadComponent: () => import('../../features/home/home').then((m) => m.Home) }],
      doc,
      ROUTE_PREFETCH_TIMEOUT_MS,
    );
    expect(outcome).toBe('completed');
  });

  it('times out but does not throw when prefetch hangs', async () => {
    vi.useFakeTimers();
    const doc = document.implementation.createHTMLDocument();
    const script = doc.createElement('script');
    script.id = 'ng-state';
    script.type = 'application/json';
    doc.body.appendChild(script);

    const config = [
      {
        path: '',
        loadComponent: () => new Promise<never>(() => undefined),
      },
    ];

    const pending = prefetchBeforeBootstrap('/', config, doc, 30);
    await vi.advanceTimersByTimeAsync(30);
    await expect(pending).resolves.toBe('timeout');
    vi.useRealTimers();
  });
});
