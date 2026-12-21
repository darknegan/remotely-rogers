import { describe, expect, it, vi } from 'vitest';

import { TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION } from '../../../src/app/core/booking/channel/turnstile.constants';
import { BookingWorkerEnv } from './booking-config';
import {
  TURNSTILE_ALWAYS_PASS_SECRET,
  TurnstileSiteverifyFetch,
  allowedTurnstileHostnames,
  verifyTurnstileToken,
} from './turnstile';

function envWithSecret(secret = TURNSTILE_ALWAYS_PASS_SECRET): BookingWorkerEnv {
  return { TURNSTILE_SECRET_KEY: secret };
}

function mockSiteverify(
  body: Record<string, unknown>,
  ok = true,
): TurnstileSiteverifyFetch {
  return vi.fn(async () => {
    return new Response(JSON.stringify(body), {
      status: ok ? 200 : 500,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

describe('verifyTurnstileToken', () => {
  it('rejects missing tokens with 400', async () => {
    const result = await verifyTurnstileToken(envWithSecret(), undefined, '203.0.113.1', 'localhost');
    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
  });

  it('rejects failed siteverify success flag', async () => {
    const fetchImpl = mockSiteverify({ success: false, 'error-codes': ['timeout-or-duplicate'] });
    const result = await verifyTurnstileToken(
      envWithSecret(),
      'token-1',
      '203.0.113.1',
      'localhost',
      fetchImpl,
    );
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
  });

  it('requires matching action and hostname', async () => {
    const fetchImpl = mockSiteverify({
      success: true,
      action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
      hostname: 'localhost',
    });
    const result = await verifyTurnstileToken(
      envWithSecret(),
      'token-1',
      '203.0.113.1',
      'localhost',
      fetchImpl,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects wrong action', async () => {
    const fetchImpl = mockSiteverify({
      success: true,
      action: 'wrong_action',
      hostname: 'localhost',
    });
    const result = await verifyTurnstileToken(
      envWithSecret(),
      'token-1',
      '203.0.113.1',
      'localhost',
      fetchImpl,
    );
    expect(result.ok).toBe(false);
  });

  it('fails closed when secret is not configured', async () => {
    const result = await verifyTurnstileToken({}, 'token', '1.2.3.4', 'localhost');
    expect(result.ok).toBe(false);
    expect(result.status).toBe(503);
  });

  it('fails closed on upstream errors', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad', { status: 502 }));
    const result = await verifyTurnstileToken(
      envWithSecret(),
      'token',
      '1.2.3.4',
      'localhost',
      fetchImpl,
    );
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
  });

  it.each(['evil.workers.dev', 'attacker-site.workers.dev'])(
    'rejects foreign workers.dev hostname %s when request is production',
    async (forgedHostname) => {
      const fetchImpl = mockSiteverify({
        success: true,
        action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
        hostname: forgedHostname,
      });
      const result = await verifyTurnstileToken(
        envWithSecret(),
        'token-1',
        '203.0.113.1',
        'remotelyrogers.com',
        fetchImpl,
      );
      expect(result.ok).toBe(false);
    },
  );

  it.each(['localhost', '127.0.0.1'])(
    'rejects siteverify hostname %s when the request host is production',
    async (forgedHostname) => {
      const fetchImpl = mockSiteverify({
        success: true,
        action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
        hostname: forgedHostname,
      });
      const result = await verifyTurnstileToken(
        envWithSecret(),
        'token-1',
        '203.0.113.1',
        'remotely-rogers-booking.drakedavisdev.workers.dev',
        fetchImpl,
      );
      expect(result.ok).toBe(false);
    },
  );

  it.each(['localhost', '127.0.0.1'])(
    'accepts siteverify hostname %s when the request itself is local',
    async (localHostname) => {
      const fetchImpl = mockSiteverify({
        success: true,
        action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
        hostname: localHostname,
      });
      const result = await verifyTurnstileToken(
        envWithSecret(),
        'token-1',
        '203.0.113.1',
        localHostname,
        fetchImpl,
      );
      expect(result.ok).toBe(true);
    },
  );

  it('accepts exact built-in allowlisted production hostnames', async () => {
    const fetchImpl = mockSiteverify({
      success: true,
      action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
      hostname: 'www.remotelyrogers.com',
    });
    const result = await verifyTurnstileToken(
      envWithSecret(),
      'token-1',
      '203.0.113.1',
      'remotelyrogers.com',
      fetchImpl,
    );
    expect(result.ok).toBe(true);
  });

  it('accepts exact hostnames from TURNSTILE_ALLOWED_HOSTNAMES', async () => {
    const customHost = 'preview.example.com';
    const fetchImpl = mockSiteverify({
      success: true,
      action: TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION,
      hostname: customHost,
    });
    const result = await verifyTurnstileToken(
      { TURNSTILE_SECRET_KEY: TURNSTILE_ALWAYS_PASS_SECRET, TURNSTILE_ALLOWED_HOSTNAMES: customHost },
      'token-1',
      '203.0.113.1',
      'remotelyrogers.com',
      fetchImpl,
    );
    expect(result.ok).toBe(true);
  });
});

describe('allowedTurnstileHostnames', () => {
  it('does not include localhost for production request hosts', () => {
    const allowed = allowedTurnstileHostnames({}, 'remotelyrogers.com');
    expect(allowed.has('localhost')).toBe(false);
    expect(allowed.has('127.0.0.1')).toBe(false);
    expect(allowed.has('evil.workers.dev')).toBe(false);
  });

  it('includes localhost only for local request hosts', () => {
    const allowed = allowedTurnstileHostnames({}, 'localhost');
    expect(allowed.has('localhost')).toBe(true);
    expect(allowed.has('127.0.0.1')).toBe(true);
  });
});