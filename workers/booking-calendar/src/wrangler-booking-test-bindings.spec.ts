import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface WranglerTestConfig {
  name: string;
  vars: Record<string, string>;
  kv_namespaces: Array<{ binding: string; id: string; preview_id?: string }>;
  durable_objects: { bindings: Array<{ name: string; class_name: string }> };
  migrations: Array<{ tag: string; new_sqlite_classes?: string[] }>;
}

function parseJsonc(raw: string): WranglerTestConfig {
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  return JSON.parse(stripped) as WranglerTestConfig;
}

const REQUIRED_BINDINGS = {
  kv: ['BOOKING_STATE'],
  durableObjects: ['BOOKING_COORDINATOR'],
} as const;

describe('wrangler.booking-test.jsonc bindings', () => {
  const repoRoot = path.resolve(__dirname, '../../..');
  const configPath = path.join(repoRoot, 'wrangler.booking-test.jsonc');
  const config = parseJsonc(readFileSync(configPath, 'utf8'));

  it('keeps checkout writes disabled on the test Worker', () => {
    expect(config.vars.BOOKINGMOOD_BOOKING_ENABLED).toBe('false');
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

  it('uses dedicated test KV ids separate from production BOOKING_STATE', () => {
    const kv = config.kv_namespaces.find((row) => row.binding === 'BOOKING_STATE');
    const prodKvId = '57d85ac3dce6486f8858f9ae327c9152';
    expect(kv?.id).toBe('a4f89534cd7d489ea349f77b2ee5716c');
    expect(kv?.id).not.toBe(prodKvId);
    expect(kv?.preview_id).toBe('c61b1268cf474926977c189870ae9e5d');
    expect(kv?.preview_id).not.toBe(prodKvId);
  });
});