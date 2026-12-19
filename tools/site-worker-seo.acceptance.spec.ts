import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SITE_WORKER_CSR_ROUTE_DIRS } from './site-worker-csr-routes.mjs';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const browserDir = path.join(repoRoot, 'dist', 'remotely-rogers', 'browser');
const headersPath = path.join(repoRoot, 'public', '_headers');

function readHtml(relPath: string): string {
  const file = path.join(browserDir, relPath);
  expect(fs.existsSync(file), `expected ${file}`).toBe(true);
  return fs.readFileSync(file, 'utf8');
}

const SITEMAP_LOCS = [
  'https://remotelyrogers.com/',
  'https://remotelyrogers.com/cabins',
  'https://remotelyrogers.com/cabins/black-gum-getaway-cozy-forest-a-frame-near-bentonville',
  'https://remotelyrogers.com/cabins/dogwood-den--cozy-forest-a-frame-near-bentonville',
  'https://remotelyrogers.com/cabins/running-spring-retreat-cozy-forest-a-frame-near-bentonville',
  'https://remotelyrogers.com/cabins/black-walnut-bungalow-cozy-forest-a-frame-near-bentonville',
  'https://remotelyrogers.com/cabins/white-oak-haven-cozy-forest-a-frame-near-bentonville',
  'https://remotelyrogers.com/cabins/post-oak-perch-cozy-forest-a-frame-near-bentonville',
  'https://remotelyrogers.com/activities',
  'https://remotelyrogers.com/recommendations',
  'https://remotelyrogers.com/work-stays',
  'https://remotelyrogers.com/contact',
];

function distPathForUrl(loc: string): string {
  const url = new URL(loc);
  if (url.pathname === '/' || url.pathname === '') {
    return 'index.html';
  }
  return `${url.pathname.replace(/^\//, '')}/index.html`;
}

describe('site-worker SEO build artifacts', () => {
  it('public robots.txt and sitemap.xml exist and sitemap omits non-indexable routes', () => {
    const robots = fs.readFileSync(path.join(repoRoot, 'public', 'robots.txt'), 'utf8');
    const sitemap = fs.readFileSync(path.join(repoRoot, 'public', 'sitemap.xml'), 'utf8');
    expect(robots).toContain('Sitemap: https://remotelyrogers.com/sitemap.xml');
    expect(robots).not.toMatch(/workers\.dev/);
    expect(sitemap).toContain('<loc>https://remotelyrogers.com/cabins</loc>');
    expect(sitemap).not.toContain('/group-booking');
    expect(sitemap).not.toContain('/group-booking/checkout');
    expect(sitemap).not.toContain('/preview/');
    expect(sitemap).not.toContain('/not-found');
    for (const loc of SITEMAP_LOCS) {
      expect(sitemap).toContain(`<loc>${loc}</loc>`);
    }
  });

  it('_headers sets text/plain and XML types for crawlers', () => {
    const headers = fs.readFileSync(headersPath, 'utf8');
    expect(headers).toContain('/robots.txt');
    expect(headers).toContain('text/plain');
    expect(headers).toContain('/sitemap.xml');
    expect(headers).toMatch(/application\/xml|text\/xml/);
    expect(headers).toContain('remotely-rogers-web.drakedavisdev.workers.dev');
  });

  it('prerendered homepage and cabin HTML include SEO tags and VacationRental JSON-LD only', () => {
    const home = readHtml('index.html');
    expect(home).toContain('<title>Remotely Rogers | A-Frame Cabins on 70 Acres in Rogers, AR</title>');
    expect(home).toContain('meta name="description"');
    expect(home).toContain('link id="rr-canonical" rel="canonical" href="https://remotelyrogers.com/"');
    expect(home).toContain('property="og:title"');
    expect(home).toContain('LodgingBusiness');

    const cabin = readHtml(
      'cabins/dogwood-den--cozy-forest-a-frame-near-bentonville/index.html',
    );
    expect(cabin).toContain('Dogwood Den');
    expect(cabin).toContain('VacationRental');
    expect(cabin).not.toContain('FAQPage');
    expect(cabin).toContain(
      'href="https://remotelyrogers.com/cabins/dogwood-den--cozy-forest-a-frame-near-bentonville"',
    );
  });

  it('has an on-disk asset for every sitemap URL (no-slash paths)', () => {
    for (const loc of SITEMAP_LOCS) {
      const rel = distPathForUrl(loc);
      expect(fs.existsSync(path.join(browserDir, rel)), `missing asset for ${loc}`).toBe(true);
    }
  });

  it('prerendered group-booking is noindex and omitted from the sitemap', () => {
    const html = readHtml('group-booking/index.html');
    expect(html).toContain('meta name="robots" content="noindex, nofollow"');
    expect(html).toContain('link id="rr-canonical" rel="canonical" href="https://remotelyrogers.com/group-booking"');
    const sitemap = fs.readFileSync(path.join(repoRoot, 'public', 'sitemap.xml'), 'utf8');
    expect(sitemap.match(/<loc>/g)?.length).toBe(12);
  });

  it('emits CSR shells for valid client-only routes excluded from the sitemap', () => {
    const csr = readHtml('index.csr.html');
    for (const dir of SITE_WORKER_CSR_ROUTE_DIRS) {
      const shell = readHtml(`${dir}/index.html`);
      expect(shell).toBe(csr);
    }
  });

  it('writes Cloudflare 404.html from the prerendered not-found route', () => {
    const html = readHtml('404.html');
    expect(html).toContain('Page not found');
    expect(html).toContain('meta name="robots" content="noindex');
  });

  it('does not prerender unknown cabin slug paths', () => {
    const badPath = path.join(browserDir, 'cabins', 'does-not-exist', 'index.html');
    expect(fs.existsSync(badPath)).toBe(false);
  });
});