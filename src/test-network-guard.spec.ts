import { afterEach, describe, expect, it, vi } from 'vitest';

interface BlockedCall {
  via: string;
  target: string;
}
const guard = () =>
  (globalThis as unknown as { __testNetworkGuard: { take: () => BlockedCall[] } })
    .__testNetworkGuard;

const builtin = <T>(id: string): T =>
  (
    globalThis as unknown as { process: { getBuiltinModule: (id: string) => unknown } }
  ).process.getBuiltinModule(id) as T;

/**
 * The guard fails any spec that makes an unmocked network call. Each spec here makes one on
 * purpose, through one way out, and takes the record of it so this spec itself stays green.
 * Nothing leaves the process: every call is refused before it is sent (the targets below are
 * not real hosts).
 */
describe('test network guard', () => {
  afterEach(() => {
    guard().take();
  });

  it('blocks fetch and records it without the query string', async () => {
    await expect(
      fetch('https://guard.invalid/api/x?key=secret', { method: 'POST' }),
    ).rejects.toThrow(/unmocked network call blocked/);

    expect(guard().take()).toEqual([{ via: 'fetch POST', target: 'https://guard.invalid/api/x' }]);
  });

  it('lets a spec stub fetch itself, and does not record that', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok')),
    );
    try {
      await expect((await fetch('https://guard.invalid/api/x')).text()).resolves.toBe('ok');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(guard().take()).toEqual([]);
  });

  it('blocks XMLHttpRequest, as Angular HttpClient uses it under jsdom', async () => {
    const xhr = new XMLHttpRequest();
    const errored = new Promise<void>((resolve) => xhr.addEventListener('error', () => resolve()));
    xhr.open('GET', 'https://guard.invalid/xhr?token=secret');
    xhr.send();
    await errored;

    expect(guard().take()).toEqual([
      { via: 'XMLHttpRequest GET', target: 'https://guard.invalid/xhr' },
    ]);
  });

  it('blocks node http and https requests (request and get)', () => {
    const http = builtin<{
      request: (...a: unknown[]) => unknown;
      get: (...a: unknown[]) => unknown;
    }>('node:http');
    const https = builtin<{
      request: (...a: unknown[]) => unknown;
      get: (...a: unknown[]) => unknown;
    }>('node:https');

    expect(() => http.request('http://guard.invalid/a?x=1')).toThrow(
      /unmocked network call blocked/,
    );
    expect(() => http.get({ hostname: 'guard.invalid', path: '/b' })).toThrow(/blocked/);
    expect(() => https.request('https://guard.invalid/c')).toThrow(/blocked/);
    expect(() => https.get(new URL('https://guard.invalid/d'))).toThrow(/blocked/);

    expect(
      guard()
        .take()
        .map((call) => call.via),
    ).toEqual(['http.request', 'http.get', 'https.request', 'https.get']);
  });

  it('blocks a raw socket to a non-loopback host', () => {
    const net = builtin<{ connect: (...a: unknown[]) => unknown }>('node:net');
    expect(() => net.connect({ host: 'guard.invalid', port: 443 })).toThrow(/blocked/);
    expect(guard().take()).toEqual([{ via: 'socket', target: 'guard.invalid' }]);
  });

  it("blocks undici (the package and node's own fetch share one global dispatcher)", async () => {
    const undici = (await import('undici')) as unknown as {
      request: (url: string) => Promise<unknown>;
      fetch: (url: string) => Promise<unknown>;
    };

    // undici wraps the refusal ("fetch failed"), so the record is the evidence.
    await expect(undici.request('https://guard.invalid/u1?x=1')).rejects.toBeDefined();
    await expect(undici.fetch('https://guard.invalid/u2')).rejects.toBeDefined();

    const calls = guard().take();
    expect(calls.map((call) => call.via)).toEqual(['undici GET', 'undici GET']);
    expect(calls.map((call) => call.target)).toEqual([
      'https://guard.invalid/u1',
      'https://guard.invalid/u2',
    ]);
  });
});
