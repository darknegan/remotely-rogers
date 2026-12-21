import { beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_CHECKOUT_RATE_LIMIT_MAX_REQUESTS,
  enforceCheckoutRateLimit,
  enforceRateLimit,
  strictRateLimitClientIp,
} from './rate-limit';

class MemoryKv {
  private store = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async put(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }
}

describe('enforceRateLimit', () => {
  let kv: MemoryKv;

  beforeEach(() => {
    kv = new MemoryKv();
  });

  it('allows requests under the limit', async () => {
    const env = {
      BOOKING_STATE: kv as unknown as KVNamespace,
      BOOKING_RATE_LIMIT_MAX: '3',
      BOOKING_RATE_LIMIT_WINDOW_MS: '60000',
    };
    for (let i = 0; i < 3; i++) {
      const result = await enforceRateLimit(env, '127.0.0.1', 'checkout');
      expect(result.allowed).toBe(true);
    }
  });

  it('strictRateLimitClientIp ignores X-Forwarded-For', () => {
    const request = new Request('https://example.com', {
      headers: { 'X-Forwarded-For': '198.51.100.1' },
    });
    expect(strictRateLimitClientIp(request)).toBeNull();
    const withCf = new Request('https://example.com', {
      headers: { 'CF-Connecting-IP': '203.0.113.5' },
    });
    expect(strictRateLimitClientIp(withCf)).toBe('203.0.113.5');
  });

  it('applies the stricter checkout default cap', async () => {
    const env = {
      BOOKING_STATE: kv as unknown as KVNamespace,
      BOOKING_RATE_LIMIT_WINDOW_MS: '60000',
    };
    for (let i = 0; i < DEFAULT_CHECKOUT_RATE_LIMIT_MAX_REQUESTS; i++) {
      const allowed = await enforceCheckoutRateLimit(env, '203.0.113.1', 'channel-checkout');
      expect(allowed.allowed).toBe(true);
    }
    const blocked = await enforceCheckoutRateLimit(env, '203.0.113.1', 'channel-checkout');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('returns 429 metadata after the limit', async () => {
    const env = {
      BOOKING_STATE: kv as unknown as KVNamespace,
      BOOKING_RATE_LIMIT_MAX: '2',
      BOOKING_RATE_LIMIT_WINDOW_MS: '60000',
    };
    await enforceRateLimit(env, '127.0.0.1', 'availability');
    await enforceRateLimit(env, '127.0.0.1', 'availability');
    const blocked = await enforceRateLimit(env, '127.0.0.1', 'availability');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});