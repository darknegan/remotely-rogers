import { describe, expect, it, vi } from 'vitest';

import worker from './index';

function mockAssets(handlers: Record<string, { status: number; body: string }>) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url).pathname;
    const hit = handlers[path];
    return new Response(hit?.body ?? `missing:${path}`, {
      status: hit?.status ?? 404,
    });
  });
  return { ASSETS: { fetch } as unknown as Fetcher };
}

describe('site worker status routes', () => {
  it('returns CSR shell 200 with workers.dev X-Robots-Tag', async () => {
    const env = mockAssets({
      '/index.csr': { status: 200, body: '<html id="csr"></html>' },
    });
    const response = await worker.fetch(
      new Request(
        'https://remotely-rogers-web.drakedavisdev.workers.dev/group-booking/status/abc-123',
      ),
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('csr');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('omits X-Robots-Tag on production host', async () => {
    const env = mockAssets({
      '/index.csr': { status: 200, body: '<html></html>' },
    });
    const response = await worker.fetch(
      new Request('https://remotelyrogers.com/group-booking/status/abc-123'),
      env,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Robots-Tag')).toBeNull();
  });

  it('returns 404.html for bare /group-booking/status', async () => {
    const env = mockAssets({
      '/404': { status: 200, body: '<html id="nf"></html>' },
    });
    const response = await worker.fetch(
      new Request('https://remotelyrogers.com/group-booking/status'),
      env,
    );
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('nf');
  });
});