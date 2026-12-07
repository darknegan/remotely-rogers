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

/**
 * Exclusive-create a marker so concurrent test files cannot both print. The name carries the
 * parent process and its start time, so a later run (even one that reuses a pid) starts fresh.
 */
function firstToAnnounce(): boolean {
  type Proc = { getBuiltinModule?: (id: string) => unknown; ppid?: number };
  const proc = (globalThis as { process?: Proc }).process;
  const fs = proc?.getBuiltinModule?.('node:fs') as typeof import('node:fs') | undefined;
  const os = proc?.getBuiltinModule?.('node:os') as typeof import('node:os') | undefined;
  if (!fs || !os || proc?.ppid == null) {
    return true;
  }
  let parentStart = '';
  try {
    // /proc/<pid>/stat: field 22 is the start time in clock ticks; the command name may hold spaces.
    const stat = fs.readFileSync(`/proc/${proc.ppid}/stat`, 'utf8');
    parentStart = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? '';
  } catch {
    return true;
  }
  const marker = `${os.tmpdir()}/rr-test-network-guard-off-${proc.ppid}-${parentStart}`;
  try {
    fs.closeSync(fs.openSync(marker, 'wx'));
    return true;
  } catch {
    return false;
  }
}

if (live) {
  if (firstToAnnounce())
    console.warn(
      `[test-network-guard] off: ${LIVE_TESTS_FLAG}=1 allows the live Bookingmood specs.`,
    );
} else {
  installNetworkGuard();
}
