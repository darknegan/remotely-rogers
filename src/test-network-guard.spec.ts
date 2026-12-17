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

  describe('raw sockets, every Socket#connect argument shape', () => {
    type Net = { Socket: new () => { connect: (...a: unknown[]) => unknown; destroy: () => void } };
    const socket = () => new (builtin<Net>('node:net').Socket)();

    /** Blocked: throws and is recorded. Not blocked: returns a socket, which is closed at once. */
    const attempt = (...args: unknown[]): 'blocked' | 'passed' => {
      const s = socket();
      try {
        s.connect(...args);
      } catch (error) {
        if (String(error).includes('unmocked network call blocked')) {
          return 'blocked';
        }
        throw error;
      } finally {
        s.destroy();
      }
      return 'passed';
    };

    it.each([
      ['(port, host)', [443, '127.0.0.2']],
      ['(port, host, callback)', [443, '127.0.0.2', () => undefined]],
      ['({ host, port })', [{ host: '127.0.0.2', port: 443 }]],
      ['({ hostname, port })', [{ hostname: '127.0.0.2', port: 443 }]],
      ['normalised array [{ host, port }, callback]', [[{ host: '127.0.0.2', port: 443 }, null]]],
    ] as const)('blocks %s to 127.0.0.2, which is not 127.0.0.1', (_label, args) => {
      expect(attempt(...args)).toBe('blocked');
      expect(guard().take()).toEqual([{ via: 'socket', target: '127.0.0.2' }]);
    });

    it.each([
      ['(port)', [443]],
      ['(port, host)', [443, '127.0.0.1']],
      ['({ host, port })', [{ host: '127.0.0.1', port: 443 }]],
      ['(path)', ['/tmp/rr-guard-does-not-exist.sock']],
    ] as const)('lets %s through for 127.0.0.1 or a pipe', (_label, args) => {
      expect(attempt(...args)).toBe('passed');
      expect(guard().take()).toEqual([]);
    });
  });

  it('records the method of a Request object, and lets init.method override it', async () => {
    await expect(
      fetch(new Request('https://guard.invalid/r?x=1', { method: 'POST' })),
    ).rejects.toThrow(/blocked/);
    await expect(
      fetch(new Request('https://guard.invalid/r2', { method: 'POST' }), { method: 'PUT' }),
    ).rejects.toThrow(/blocked/);

    expect(guard().take()).toEqual([
      { via: 'fetch POST', target: 'https://guard.invalid/r' },
      { via: 'fetch PUT', target: 'https://guard.invalid/r2' },
    ]);
  });

  it('includes the port of a { hostname, port } request in what it records', () => {
    const http = builtin<{ get: (...a: unknown[]) => unknown }>('node:http');
    expect(() => http.get({ hostname: 'guard.invalid', port: 8080, path: '/p' })).toThrow(
      /blocked/,
    );
    expect(guard().take()).toEqual([{ via: 'http.get', target: '//guard.invalid:8080/p' }]);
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
