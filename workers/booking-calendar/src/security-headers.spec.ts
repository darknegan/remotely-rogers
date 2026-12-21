import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  CONTENT_SECURITY_POLICY_ENFORCE,
  CONTENT_SECURITY_POLICY_REPORT_ONLY,
  PERMISSIONS_POLICY,
  REFERRER_POLICY,
  STRICT_TRANSPORT_SECURITY,
  WORKERS_DEV_HEADERS_HOSTS,
  X_CONTENT_TYPE_OPTIONS,
  X_ROBOTS_TAG_NOINDEX,
} from '../../../tools/security-headers.constants.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../../..');
const headersPath = join(repoRoot, 'public', '_headers');

/** Parse Cloudflare _headers into { pathOrUrl -> Record<header, value> }. */
function parseHeadersFile(contents: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  let currentKey: string | null = null;

  for (const rawLine of contents.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith('#')) {
      continue;
    }
    if (!line.startsWith(' ') && !line.startsWith('\t')) {
      currentKey = line.trim();
      rules.set(currentKey, {});
      continue;
    }
    const colon = line.indexOf(':');
    if (colon === -1 || currentKey == null) {
      continue;
    }
    const name = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    rules.get(currentKey)![name] = value;
  }

  return rules;
}

describe('public/_headers security (H2)', () => {
  const contents = readFileSync(headersPath, 'utf8');
  const rules = parseHeadersFile(contents);

  it('has a global /* rule with baseline security headers', () => {
    expect(rules.has('/*')).toBe(true);
    const global = rules.get('/*')!;

    expect(global['Strict-Transport-Security']).toBe(STRICT_TRANSPORT_SECURITY);
    expect(global['X-Content-Type-Options']).toBe(X_CONTENT_TYPE_OPTIONS);
    expect(global['Referrer-Policy']).toBe(REFERRER_POLICY);
    expect(global['Permissions-Policy']).toBe(PERMISSIONS_POLICY);
    expect(global['Content-Security-Policy']).toBe(CONTENT_SECURITY_POLICY_ENFORCE);
    expect(global['Content-Security-Policy-Report-Only']).toBe(
      CONTENT_SECURITY_POLICY_REPORT_ONLY,
    );
    expect(global['X-Frame-Options']).toBeUndefined();
    expect(global['X-Robots-Tag']).toBeUndefined();
  });

  it('does not set HSTS preload (safe until remotelyrogers.com cutover)', () => {
    const hsts = rules.get('/*')!['Strict-Transport-Security'] ?? '';
    expect(hsts).not.toMatch(/preload/i);
  });

  it.each(WORKERS_DEV_HEADERS_HOSTS)(
    'workers.dev host %s adds X-Robots-Tag without overriding global security',
    (host) => {
      const key = `https://${host}/*`;
      expect(rules.has(key)).toBe(true);
      const hostRule = rules.get(key)!;
      expect(hostRule['X-Robots-Tag']).toBe(X_ROBOTS_TAG_NOINDEX);
      expect(hostRule['X-Frame-Options']).toBeUndefined();
      expect(hostRule['Content-Security-Policy']).toBeUndefined();
    },
  );

  it('does not define hostname rules for remotelyrogers.com (no noindex there)', () => {
    expect(contents).not.toMatch(/https:\/\/remotelyrogers\.com\//);
    expect(contents).not.toMatch(/https:\/\/www\.remotelyrogers\.com\//);
  });

  it('keeps PR #72 crawler Content-Type rules for robots.txt and sitemap.xml', () => {
    expect(rules.get('/robots.txt')?.['Content-Type']).toMatch(/text\/plain/);
    expect(rules.get('/sitemap.xml')?.['Content-Type']).toMatch(/application\/xml|text\/xml/);
  });

  it('does not deny framing on group-booking paths (no global X-Frame-Options)', () => {
    expect(contents).not.toMatch(/X-Frame-Options:\s*(DENY|SAMEORIGIN)/i);
  });

  it('Report-Only CSP allows Cloudflare Managed Turnstile (script-src and frame-src)', () => {
    const reportOnly = rules.get('/*')!['Content-Security-Policy-Report-Only'] ?? '';
    expect(reportOnly).toMatch(/script-src[^;]*https:\/\/challenges\.cloudflare\.com/);
    expect(reportOnly).toMatch(/frame-src[^;]*https:\/\/challenges\.cloudflare\.com/);
  });

  it('enforcing CSP allows Lodgify parents to embed group-booking', () => {
    const csp = rules.get('/*')!['Content-Security-Policy'] ?? '';
    expect(csp).toContain('https://remotelyrogers.com');
    expect(csp).toContain('https://www.remotelyrogers.com');
    expect(csp).not.toMatch(/X-Frame-Options/i);
  });
});