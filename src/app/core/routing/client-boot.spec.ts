import { describe, expect, it, vi } from 'vitest';

import { runClientBootWith } from './client-boot';

describe('runClientBootWith', () => {
  it('bootstraps even when prefetch rejects', async () => {
    const bootstrapApp = vi.fn(() => Promise.resolve({}));

    await expect(
      runClientBootWith({
        pathname: '/',
        prefetch: () => Promise.reject(new Error('network')),
        bootstrapApp,
      }),
    ).resolves.toBeUndefined();

    expect(bootstrapApp).toHaveBeenCalledOnce();
  });

  it('bootstraps after prefetch succeeds', async () => {
    const bootstrapApp = vi.fn(() => Promise.resolve({}));
    const prefetch = vi.fn(() => Promise.resolve());

    await runClientBootWith({
      pathname: '/cabins',
      prefetch,
      bootstrapApp,
    });

    expect(prefetch).toHaveBeenCalledWith('/cabins');
    expect(bootstrapApp).toHaveBeenCalledOnce();
  });
});
