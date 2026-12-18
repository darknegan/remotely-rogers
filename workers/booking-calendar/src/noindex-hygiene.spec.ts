import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookingWorkerEnv } from './booking-config';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../../..');

const WORKERS_DEV_HOSTS = [
  'remotely-rogers-booking.drakedavisdev.workers.dev',
  'remotely-rogers-booking-test.drakedavisdev.workers.dev',
] as const;

const PUBLIC_CUSTOM_HOSTS = [
  'remotelyrogers.com',
  'booking-api.remotelyrogers.com',
] as const;

const FRAME_ANCESTORS =
  "frame-ancestors 'self' https://remotelyrogers.com https://*.remotelyrogers.com http://localhost:*";

vi.mock('./bookingmood-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./bookingmood-client')>();
  return {
    ...actual,
    requireBookingmoodClient: vi.fn(() => ({
      listProducts: vi.fn(),
    })),
  };
});

import worker from './index';

function minimalEnv(assetsFetch: Fetcher['fetch']): BookingWorkerEnv {
  return {
    ASSETS: { fetch: assetsFetch } as unknown as Fetcher,
    BOOKINGMOOD_API_KEY: 'test-key',
  };
}

async function fetchAsset(
  url: string,
  assetBody = '<html></html>',
): Promise<Response> {
  const assetsFetch = vi.fn(async () => new Response(assetBody, { status: 200 }));
  const request = new Request(url);
  const response = await worker.fetch(request, minimalEnv(assetsFetch));
  expect(assetsFetch).toHaveBeenCalledTimes(1);
  return response;
}

describe('workers.dev noindex hygiene', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('asset passthrough (withEmbedHeaders)', () => {
    it.each(WORKERS_DEV_HOSTS)(
      'sets X-Robots-Tag on %s root and embed routes',
      async (host) => {
        for (const path of ['/', '/group-booking?embed=1']) {
          const response = await fetchAsset(`https://${host}${path}`);
          expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
          expect(response.headers.get('Content-Security-Policy')).toBe(FRAME_ANCESTORS);
          expect(response.headers.has('X-Frame-Options')).toBe(false);
        }
      },
    );

    it.each(PUBLIC_CUSTOM_HOSTS)(
      'omits X-Robots-Tag on %s asset routes',
      async (host) => {
        for (const path of ['/', '/group-booking?embed=1']) {
          const response = await fetchAsset(`https://${host}${path}`);
          expect(response.headers.get('X-Robots-Tag')).toBeNull();
          expect(response.headers.get('Content-Security-Policy')).toBe(FRAME_ANCESTORS);
          expect(response.headers.has('X-Frame-Options')).toBe(false);
        }
      },
    );
  });

  describe('API routes', () => {
    it('does not set X-Robots-Tag on workers.dev API responses', async () => {
      const assetsFetch = vi.fn();
      const request = new Request(
        'https://remotely-rogers-booking.drakedavisdev.workers.dev/api/products',
        {
          method: 'GET',
          headers: { Origin: 'https://remotelyrogers.com' },
        },
      );

      const response = await worker.fetch(request, minimalEnv(assetsFetch));
      expect(response.headers.get('X-Robots-Tag')).toBeNull();
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    it('does not set X-Robots-Tag on custom-domain API responses', async () => {
      const assetsFetch = vi.fn();
      const request = new Request('https://booking-api.remotelyrogers.com/api/products', {
        method: 'GET',
        headers: { Origin: 'https://remotelyrogers.com' },
      });

      const response = await worker.fetch(request, minimalEnv(assetsFetch));
      expect(response.headers.get('X-Robots-Tag')).toBeNull();
      expect(assetsFetch).not.toHaveBeenCalled();
    });
  });

  describe('static noindex sources', () => {
    const EXPECTED_WORKERS_DEV_HEADERS_HOSTS = [
      'remotely-rogers-web.drakedavisdev.workers.dev',
      'remotely-rogers-booking.drakedavisdev.workers.dev',
      'remotely-rogers-booking-test.drakedavisdev.workers.dev',
    ];

    it('public/_headers lists only the three workers.dev hostnames (no path-only rule)', () => {
      const headersPath = join(repoRoot, 'public', '_headers');
      const contents = readFileSync(headersPath, 'utf8');

      for (const host of EXPECTED_WORKERS_DEV_HEADERS_HOSTS) {
        expect(contents).toContain(`https://${host}/*`);
        expect(contents).toContain('X-Robots-Tag: noindex, nofollow');
      }

      const urlRuleLines = contents
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('https://'));

      expect(urlRuleLines).toHaveLength(3);
      expect(urlRuleLines.every((line) => line.endsWith('.workers.dev/*'))).toBe(true);
      expect(contents).not.toMatch(/^\s*\/\*\s*$/m);
    });

    it('src/index.html has no robots noindex meta tag', () => {
      const indexHtml = readFileSync(join(repoRoot, 'src', 'index.html'), 'utf8');
      expect(indexHtml).not.toMatch(/noindex/i);
    });
  });
});