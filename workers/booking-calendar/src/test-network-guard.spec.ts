import { afterEach, describe, expect, it, vi } from 'vitest';

interface BlockedCall {
  via: string;
  target: string;
}
const guard = () =>
  (globalThis as unknown as { __testNetworkGuard?: { take: () => BlockedCall[] } })
    .__testNetworkGuard;

/**
 * The Worker's suite is guarded like the app's: a spec that reaches the network fails. These specs
 * reach for it on purpose, take the record of each blocked call so
 * they stay green, and nothing leaves the process (the host is not real).
 */
describe('worker test network guard', () => {
  afterEach(() => {
    guard()?.take();
  });

  it('is installed for this suite', () => {
    expect(guard()).toBeDefined();
  });

  it('refuses fetch and records it without the query string', async () => {
    await expect(
      fetch('https://guard.invalid/api/x?key=secret', { method: 'POST' }),
    ).rejects.toThrow(/unmocked network call blocked/);

    expect(guard()!.take()).toEqual([{ via: 'fetch POST', target: 'https://guard.invalid/api/x' }]);
  });

  it('refuses node http and https', async () => {
    const http = (
      globalThis as unknown as { process: { getBuiltinModule: (id: string) => unknown } }
    ).process.getBuiltinModule('node:https') as { get: (url: string) => unknown };

    expect(() => http.get('https://guard.invalid/x?y=1')).toThrow(/unmocked network call blocked/);
    expect(guard()!.take()).toEqual([{ via: 'https.get', target: 'https://guard.invalid/x' }]);
  });

  it('lets a spec stub fetch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('[]')),
    );
    try {
      await expect((await fetch('https://guard.invalid/x')).text()).resolves.toBe('[]');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(guard()!.take()).toEqual([]);
  });
});
