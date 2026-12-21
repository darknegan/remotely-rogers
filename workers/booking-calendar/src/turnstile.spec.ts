import { describe, expect, it, vi } from 'vitest';

import { TURNSTILE_GROUP_BOOKING_CHECKOUT_ACTION } from '../../../src/app/core/booking/channel/turnstile.constants';
import { BookingWorkerEnv } from './booking-config';
import {
  TURNSTILE_ALWAYS_PASS_SECRET,
  TurnstileSiteverifyFetch,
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
});