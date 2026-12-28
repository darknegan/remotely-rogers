import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface WranglerTestConfig {
  name: string;
  vars?: Record<string, string>;
  kv_namespaces: Array<{ binding: string; id: string; preview_id?: string }>;
  durable_objects: { bindings: Array<{ name: string; class_name: string }> };
  migrations: Array<{ tag: string; new_sqlite_classes?: string[] }>;
  ratelimits?: Array<{ name: string; namespace_id: string; simple: { limit: number; period: number } }>;
  observability?: { enabled?: boolean; redact_query_string?: boolean };
}

function parseJsonc(raw: string): WranglerTestConfig {
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  return JSON.parse(stripped) as WranglerTestConfig;
}

const REQUIRED_BINDINGS = {
  kv: ['BOOKING_STATE'],
  durableObjects: ['BOOKING_COORDINATOR'],
} as const;

const repoRoot = path.resolve(__dirname, '../../..');

function readEnvFlag(file: string, flag: string): boolean {
  const source = readFileSync(path.join(repoRoot, 'src/environments', file), 'utf8');
  const match = new RegExp(`^\\s*${flag}:\\s*(true|false)\\b`, 'm').exec(source);
  if (!match) {
    throw new Error(`${flag} not found in ${file}`);
  }
  return match[1] === 'true';
}

describe('wrangler.booking-test.jsonc bindings', () => {
  const configPath = path.join(repoRoot, 'wrangler.booking-test.jsonc');
  const config = parseJsonc(readFileSync(configPath, 'utf8'));

  it('keeps checkout writes off by default on the test Worker, matching its Angular environment file', () => {
    expect(config.vars?.BOOKINGMOOD_BOOKING_ENABLED).toBe('false');
    expect(readEnvFlag('environment.booking-test-worker.ts', 'bookingmoodChannelBookingEnabled')).toBe(false);
    expect(readEnvFlag('environment.booking-test-worker.ts', 'useCustomBookingComponents')).toBe(true);
  });

  it('keeps BOOKINGMOOD_BOOKING_ENABLED out of production wrangler.jsonc (set on the Worker) and turns the production Angular flags on', () => {
    const prod = parseJsonc(readFileSync(path.join(repoRoot, 'wrangler.jsonc'), 'utf8'));
    expect(prod.vars?.BOOKINGMOOD_BOOKING_ENABLED).toBeUndefined();
    expect(readEnvFlag('environment.booking-worker.ts', 'bookingmoodChannelBookingEnabled')).toBe(true);
    expect(readEnvFlag('environment.booking-worker.ts', 'useCustomBookingComponents')).toBe(true);
  });

  it('mirrors production checkout bindings (KV + BookingCoordinator DO)', () => {
    const kvBindings = new Set(config.kv_namespaces.map((row) => row.binding));
    for (const binding of REQUIRED_BINDINGS.kv) {
      expect(kvBindings.has(binding)).toBe(true);
    }

    const doBindings = new Set(config.durable_objects.bindings.map((row) => row.name));
    for (const binding of REQUIRED_BINDINGS.durableObjects) {
      expect(doBindings.has(binding)).toBe(true);
    }

    expect(config.durable_objects.bindings.find((row) => row.name === 'BOOKING_COORDINATOR')?.class_name).toBe(
      'BookingCoordinator',
    );

    expect(config.migrations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tag: 'v1-booking-coordinator-sqlite',
          new_sqlite_classes: ['BookingCoordinator'],
        }),
      ]),
    );
  });

  it('configures Workers Rate Limiting bindings for API and checkout routes', () => {
    const names = new Set(config.ratelimits?.map((row) => row.name));
    expect(names.has('BOOKING_API_RATE_LIMIT')).toBe(true);
    expect(names.has('BOOKING_CHECKOUT_RATE_LIMIT')).toBe(true);
    expect(config.observability?.redact_query_string).toBe(true);
  });

  it('uses dedicated test KV ids separate from production BOOKING_STATE', () => {
    const kv = config.kv_namespaces.find((row) => row.binding === 'BOOKING_STATE');
    const prodKvId = '57d85ac3dce6486f8858f9ae327c9152';
    expect(kv?.id).toBe('a4f89534cd7d489ea349f77b2ee5716c');
    expect(kv?.id).not.toBe(prodKvId);
    expect(kv?.preview_id).toBe('c61b1268cf474926977c189870ae9e5d');
    expect(kv?.preview_id).not.toBe(prodKvId);
  });
});