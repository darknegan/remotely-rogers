import { describe, expect, it } from 'vitest';

import { stubChannelFetch } from './stub-network';

describe('stubChannelFetch', () => {
  const stub = stubChannelFetch();

  it('records the method of a Request object', async () => {
    await fetch(new Request('https://guard.invalid/channels/x/cart/validate', { method: 'POST' }));

    expect(stub.calls().map((call) => call.method)).toEqual(['POST']);
  });

  it('lets init.method override the method of a Request object', async () => {
    await fetch(new Request('https://guard.invalid/channels/x/availability', { method: 'POST' }), {
      method: 'GET',
    });

    expect(stub.calls().map((call) => call.method)).toEqual(['GET']);
  });
});
