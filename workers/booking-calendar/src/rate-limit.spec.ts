import { describe, expect, it, vi } from 'vitest';

import {
  enforceApiRateLimit,
  enforceCheckoutRateLimit,
  strictRateLimitClientIp,
} from './rate-limit';

function mockRateLimit(outcome: { success: boolean }): RateLimit {
  return {
    limit: vi.fn(async () => outcome),
  };
}

describe('rate limiting', () => {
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

  it('fails closed when the API rate-limit binding is missing', async () => {
    const result = await enforceApiRateLimit({}, '203.0.113.1', 'availability');
    expect(result.allowed).toBe(false);
    expect(result.serviceUnavailable).toBe(true);
  });

  it('allows requests when the binding reports success', async () => {
    const binding = mockRateLimit({ success: true });
    const result = await enforceApiRateLimit(
      { BOOKING_API_RATE_LIMIT: binding },
      '203.0.113.1',
      'products',
    );
    expect(result.allowed).toBe(true);
    expect(binding.limit).toHaveBeenCalledWith({ key: 'products:203.0.113.1' });
  });

  it('blocks when the checkout binding reports failure', async () => {
    const binding = mockRateLimit({ success: false });
    const result = await enforceCheckoutRateLimit(
      { BOOKING_CHECKOUT_RATE_LIMIT: binding },
      '203.0.113.1',
      'channel-checkout',
    );
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(60);
  });
});