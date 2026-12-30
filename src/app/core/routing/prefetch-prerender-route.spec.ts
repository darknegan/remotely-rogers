/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import { prefetchPrerenderRouteChunk } from './prefetch-prerender-route';

describe('prefetchPrerenderRouteChunk', () => {
  it('resolves for the homepage without throwing', async () => {
    await expect(prefetchPrerenderRouteChunk('/')).resolves.toBeUndefined();
  });

  it('resolves for cabin listing and detail paths', async () => {
    await expect(prefetchPrerenderRouteChunk('/cabins')).resolves.toBeUndefined();
    await expect(
      prefetchPrerenderRouteChunk('/cabins/black-gum-getaway-cozy-forest-a-frame-near-bentonville'),
    ).resolves.toBeUndefined();
  });
});