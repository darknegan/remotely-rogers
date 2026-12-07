/**
 * Unit-test setup: no spec may reach the network. The Bookingmood account behind the dev channel is
 * shared with production, so even a read-only validate or a fake-id pay must never leave the test
 * process.
 *
 * Every way out is covered: `fetch`, `XMLHttpRequest` (Angular's HttpClient under jsdom), node
 * `http` / `https` (`request`, `get`), a raw non-loopback socket, and undici (node's own `fetch`
 * and the `undici` package, through the global dispatcher). Each blocked call is recorded and
 * refused with an error, and the spec that made it FAILS in `afterEach`, even when the code under
 * test swallows the error. A spec that needs a response stubs the call itself
 * (`vi.stubGlobal('fetch', …)`, a spy on `BookingmoodChannelClient`, a fake `BookingApiService`).
 */
import { afterAll, afterEach } from 'vitest';

interface BlockedCall {
  via: string;
  target: string;
}

const blocked: BlockedCall[] = [];

function refuse(via: string, target: string): Error {
  blocked.push({ via, target });
  return new Error(`[test-network-guard] unmocked network call blocked: ${via} ${target}`);
}

/** Drop the query string, which can carry keys or tokens, before a target is printed. */
function printable(url: string): string {
  return url.split('?')[0]!;
}

/**
 * For the guard's own spec: returns the calls blocked so far and forgets them, so the spec can
 * check them without failing itself. (A global, because a setup file and a spec are bundled
 * separately and would not share this module's state.)
 */
(globalThis as Record<string, unknown>)['__testNetworkGuard'] = {
  take: (): BlockedCall[] => blocked.splice(0),
};

function summary(): string | null {
  if (blocked.length === 0) {
    return null;
  }
  const lines = blocked.splice(0).map((call) => `  - ${call.via} ${call.target}`);
  return [
    `[test-network-guard] ${lines.length} unmocked network call(s) were blocked:`,
    ...lines,
    'Stub the call in the spec (vi.stubGlobal("fetch", ...), a spy on the client, or a fake service).',
  ].join('\n');
}

export interface NetworkGuardOptions {
  /**
   * Runs before a failing spec's error is thrown. Hooks run last-registered first and a throw
   * stops the rest, so a framework's own teardown (Angular's TestBed) would otherwise be skipped
   * and every later spec in the file would fail with a confusing error.
   */
  beforeFailing?: () => void;
}

export function installNetworkGuard(options: NetworkGuardOptions = {}): void {
  afterEach(() => {
    const message = summary();
    if (message) {
      options.beforeFailing?.();
      throw new Error(message);
    }
  });

  afterAll(() => {
    const message = summary();
    if (message) {
      throw new Error(message);
    }
  });

  patchEverything();
}

function patchEverything(): void {
  // --- fetch ------------------------------------------------------------------------------------
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    // A `Request` carries its own method; `init.method` overrides it, as fetch does.
    const method =
      init?.method ??
      (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET');
    return Promise.reject(refuse(`fetch ${method}`, printable(url)));
  }) as typeof fetch;

  // --- XMLHttpRequest (jsdom) -------------------------------------------------------------------
  if (typeof XMLHttpRequest !== 'undefined') {
    const proto = XMLHttpRequest.prototype as XMLHttpRequest & {
      __guardRequest?: { method: string; url: string };
    };
    const originalOpen = proto.open;
    proto.open = function (
      this: typeof proto,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      this.__guardRequest = { method, url: String(url) };
      return (originalOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
    } as typeof proto.open;
    proto.send = function (this: typeof proto) {
      const request = this.__guardRequest ?? { method: '?', url: '?' };
      refuse(`XMLHttpRequest ${request.method}`, printable(request.url));
      // Behave like an unreachable host: the request errors, it never gets a response.
      setTimeout(() => this.dispatchEvent(new ProgressEvent('error')), 0);
    };
  }

  // --- node http / https / net / undici ---------------------------------------------------------
  // `process.getBuiltinModule` (node >= 22.3) avoids bundling node builtins into the browser build.
  type Builtin = Record<string, unknown>;
  const getBuiltin = (
    globalThis as { process?: { getBuiltinModule?: (id: string) => Builtin | undefined } }
  ).process?.getBuiltinModule;

  function targetOf(args: unknown[]): string {
    const first = args[0];
    if (typeof first === 'string') {
      return printable(first);
    }
    if (first instanceof URL) {
      return printable(first.href);
    }
    if (first && typeof first === 'object') {
      const options = first as {
        protocol?: string;
        hostname?: string;
        host?: string;
        port?: number | string;
        path?: string;
      };
      const host = options.hostname ?? options.host ?? '?';
      const port = options.port != null && !host.includes(':') ? `:${options.port}` : '';
      return `${options.protocol ?? ''}//${host}${port}${printable(options.path ?? '')}`;
    }
    return '?';
  }

  if (getBuiltin) {
    for (const id of ['node:http', 'node:https']) {
      const mod = getBuiltin(id);
      if (!mod) {
        continue;
      }
      for (const fn of ['request', 'get']) {
        mod[fn] = (...args: unknown[]) => {
          throw refuse(`${id.slice(5)}.${fn}`, targetOf(args));
        };
      }
    }

    // Last line of defence: any socket to a non-loopback host (covers libraries that bypass http).
    const net = getBuiltin('node:net') as {
      Socket?: { prototype: { connect: (...a: unknown[]) => unknown } };
    };
    const socketProto = net?.Socket?.prototype;
    if (socketProto) {
      const originalConnect = socketProto.connect;

      /**
       * The host Node will connect to, from any of the `Socket#connect` argument shapes:
       * `(options[, cb])`, `(port[, host][, cb])`, `(path[, cb])`, and the normalised
       * `[options, cb]` array that `net.connect` / `net.createConnection` pass down.
       * `null` means a Unix socket path (no network host).
       */
      const connectHost = (rawArgs: unknown[]): string | null => {
        let args = rawArgs;
        if (Array.isArray(args[0])) {
          args = args[0];
        }
        const first = args[0];
        if (first !== null && typeof first === 'object') {
          const options = first as { host?: string; hostname?: string; path?: string };
          if (options.path != null && options.host == null && options.hostname == null) {
            return null;
          }
          return options.host ?? options.hostname ?? 'localhost';
        }
        if (typeof first === 'string' && Number.isNaN(Number(first))) {
          return null; // a pipe path (Node: a string that is not a port number)
        }
        if (args.length > 1 && typeof args[1] === 'string') {
          return args[1]; // (port, host[, cb])
        }
        return 'localhost'; // (port[, cb])
      };

      socketProto.connect = function (this: unknown, ...args: unknown[]) {
        const host = connectHost(args);
        if (host !== null && !['localhost', '127.0.0.1', '::1'].includes(host)) {
          throw refuse('socket', host);
        }
        return originalConnect.apply(this, args);
      };
    }

    const sync = (getBuiltin('node:module') as { syncBuiltinESMExports?: () => void } | undefined)
      ?.syncBuiltinESMExports;
    sync?.();
  }

  // undici: node's global `fetch` and the `undici` package both read this dispatcher.
  const blockingDispatcher = {
    dispatch(
      options: { method?: string; origin?: string | URL; path?: string },
      handler: { onError?: (error: Error) => void; onResponseError?: (...a: unknown[]) => void },
    ): boolean {
      const error = refuse(
        `undici ${options.method ?? 'GET'}`,
        printable(`${String(options.origin ?? '')}${options.path ?? ''}`),
      );
      if (handler.onResponseError) {
        handler.onResponseError(null, error);
      } else {
        handler.onError?.(error);
      }
      return true;
    },
    close: () => Promise.resolve(),
    destroy: () => Promise.resolve(),
  };
  (globalThis as Record<symbol, unknown>)[Symbol.for('undici.globalDispatcher.1')] =
    blockingDispatcher;
}
