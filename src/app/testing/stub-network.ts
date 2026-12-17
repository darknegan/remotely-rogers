import { afterEach, beforeEach, expect, vi } from 'vitest';

/** One request the code under test made to the stubbed `fetch`. */
export interface StubbedFetchCall {
  method: string;
  url: string;
}

/**
 * Specs that drive real channel state ask the Bookingmood channel for a cart validate (or the
 * channel's availability) as a side effect of picking dates. None of them is about the network, so
 * `fetch` is replaced for the whole describe: every call is answered with a stubbed refusal and
 * nothing leaves the process (the test network guard fails any call that is not stubbed).
 *
 * Only reads and validate are accepted. A checkout, pay, cancel or booking request fails the spec.
 * Call this at describe level; it registers its own `beforeEach` / `afterEach`.
 */
export function stubChannelFetch(): { calls: () => StubbedFetchCall[] } {
  let calls: StubbedFetchCall[] = [];

  beforeEach(() => {
    calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        // A `Request` carries its own method; `init.method` overrides it, as fetch does.
        const method =
          init?.method ??
          (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET');
        calls.push({ method, url });
        return new Response(JSON.stringify({ error: 'stubbed in spec' }), { status: 403 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const call of calls) {
      expect(`${call.method} ${call.url.split('?')[0]}`).toMatch(
        /^(POST [^ ]+\/cart\/validate|GET [^ ]+\/availability)$/,
      );
    }
  });

  return { calls: () => calls };
}
