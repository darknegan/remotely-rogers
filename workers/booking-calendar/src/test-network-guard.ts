/**
 * Worker test setup (vitest, node): no spec may reach the network, and above all not Bookingmood,
 * whose account is shared with production. Same guard as the app's unit tests (see
 * `src/test-network-guard-core.ts`): fetch, node http / https, raw sockets and undici are refused,
 * and the spec that made the call fails. A spec that needs a response passes the Worker a fake
 * client, or stubs `fetch` itself (`vi.stubGlobal('fetch', …)`).
 *
 * The live specs opt in explicitly (`BOOKINGMOOD_LIVE_TESTS=1`, see live-test-gate.ts) and are the
 * only ones allowed through, so the guard stands down for that run.
 */
import { installNetworkGuard } from '../../../src/test-network-guard-core';
import { LIVE_TESTS_FLAG } from './live-test-gate';

const live =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
    LIVE_TESTS_FLAG
  ]?.trim() === '1';

if (live) {
  console.warn(`[test-network-guard] off: ${LIVE_TESTS_FLAG}=1 allows the live Bookingmood specs.`);
} else {
  installNetworkGuard();
}
