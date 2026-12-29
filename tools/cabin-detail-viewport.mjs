/**
 * Full-page cabin detail screenshots + horizontal overflow checks at 390px and 1440px.
 * Usage: CABIN_DETAIL_BASE_URL=http://127.0.0.1:4200 node tools/cabin-detail-viewport.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const SLUGS = [
  'black-gum-getaway-cozy-forest-a-frame-near-bentonville',
  'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville',
  'dogwood-den--cozy-forest-a-frame-near-bentonville',
  'post-oak-perch-cozy-forest-a-frame-near-bentonville',
  'running-spring-retreat-cozy-forest-a-frame-near-bentonville',
  'white-oak-haven-cozy-forest-a-frame-near-bentonville',
];

const BASE = process.env.CABIN_DETAIL_BASE_URL ?? 'http://127.0.0.1:4200';
const OUT_DIR = process.env.CABIN_DETAIL_ARTIFACT_DIR ?? '/opt/cursor/artifacts';

function slugShort(slug) {
  if (slug.startsWith('black-gum')) return 'black-gum';
  if (slug.startsWith('black-walnut')) return 'black-walnut';
  if (slug.startsWith('dogwood')) return 'dogwood';
  if (slug.startsWith('post-oak')) return 'post-oak';
  if (slug.startsWith('running-spring')) return 'running-spring';
  if (slug.startsWith('white-oak')) return 'white-oak';
  return slug.slice(0, 24);
}

async function waitForLazyImages(page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.85));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 80));
    }
    window.scrollTo(0, 0);
    const imgs = [...document.images];
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true });
              img.addEventListener('error', resolve, { once: true });
            }),
      ),
    );
  });
  await page.waitForTimeout(300);
}

async function assertNoHorizontalOverflow(page, slug, width) {
  const bad = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (bad) {
    const dims = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    throw new Error(
      `Horizontal overflow on ${slug} at ${width}px: scrollWidth=${dims.scrollWidth} innerWidth=${dims.innerWidth}`,
    );
  }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  for (const slug of SLUGS) {
    const short = slugShort(slug);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${BASE}/cabins/${slug}`, { waitUntil: 'load', timeout: 90_000 });
      await page.waitForSelector('.rr-cd-tb', { timeout: 60_000 });
      await waitForLazyImages(page);
      await assertNoHorizontalOverflow(page, slug, width);
      const file = path.join(OUT_DIR, `cabin-${short}-full-${width}.jpg`);
      await page.screenshot({
        path: file,
        fullPage: true,
        type: 'jpeg',
        quality: 82,
      });
      console.log('wrote', file);
    }
  }

  const sampleSlug = 'black-walnut-bungalow-cozy-forest-a-frame-near-bentonville';
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/cabins/${sampleSlug}`, { waitUntil: 'load', timeout: 90_000 });
  await waitForLazyImages(page);
  await page.screenshot({
    path: path.join(OUT_DIR, 'cabin-detail-header-1440.jpg'),
    type: 'jpeg',
    quality: 85,
    clip: { x: 0, y: 0, width: 1440, height: 520 },
  });

  const showAll = page.getByRole('button', { name: /Show all .* photos/i }).first();
  await showAll.click({ timeout: 15_000 });
  await page.waitForSelector('.rr-tour', { timeout: 15_000 });
  await page.waitForTimeout(400);
  await page.screenshot({
    path: path.join(OUT_DIR, 'cabin-photo-tour-1440.jpg'),
    type: 'jpeg',
    quality: 85,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: path.join(OUT_DIR, 'cabin-photo-tour-390.jpg'),
    type: 'jpeg',
    quality: 85,
  });

  await browser.close();
  console.log('overflow checks passed for all cabins at 390 and 1440');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});