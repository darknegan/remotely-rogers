/**
 * Unit-test setup: no spec may reach the network. The Bookingmood account behind the dev channel is
 * shared with production, so even a read-only validate or a fake-id pay must never leave the test
 * process. A guarded call logs a warning and stays pending until its AbortSignal fires (like an
 * unreachable host). A spec that needs a response stubs `fetch` itself (`vi.stubGlobal`).
 */
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  console.warn(`[test-network-guard] blocked ${init?.method ?? 'GET'} ${url.split('?')[0]}`);
  return new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('The operation was aborted.', 'AbortError')),
    );
  });
}) as typeof fetch;
