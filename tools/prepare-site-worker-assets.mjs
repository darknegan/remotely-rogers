/**
 * Site Worker uses prerendered index.html — do not replace it with the CSR shell.
 * Also emits CSR bootstrap HTML for valid client-only routes (checkout, redirects).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE_WORKER_CSR_ROUTE_DIRS } from './site-worker-csr-routes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const browserDir = path.join(__dirname, '..', 'dist', 'remotely-rogers', 'browser');
const indexHtml = path.join(browserDir, 'index.html');
const prerenderedNotFound = path.join(browserDir, 'not-found', 'index.html');
const wrangler404 = path.join(browserDir, '404.html');

/**
 * Valid Angular routes that are not prerendered but must return HTTP 200 on the
 * assets-only site Worker (noindex where §3.1 requires). Excluded from sitemap.xml.
 *
 * Dynamic `/group-booking/status/:bookingId` is served by `workers/site/src/index.ts`
 * (`run_worker_first` in `wrangler.site.jsonc`), not static assets.
 */
function ensureCsrBootstrap(relativeDir) {
  const csrEntry = path.join(browserDir, 'index.csr.html');
  if (!fs.existsSync(csrEntry)) {
    throw new Error(`Missing ${csrEntry} for CSR route bootstrap.`);
  }
  const destDir = path.join(browserDir, relativeDir);
  fs.mkdirSync(destDir, { recursive: true });
  const destFile = path.join(destDir, 'index.html');
  fs.copyFileSync(csrEntry, destFile);
  return destFile;
}

if (!fs.existsSync(indexHtml)) {
  throw new Error(`Missing ${indexHtml}. Run "ng build --configuration=site-worker" first.`);
}

if (!fs.existsSync(prerenderedNotFound)) {
  throw new Error(
    `Missing prerendered ${prerenderedNotFound}. Add /not-found to tools/prerender-routes.txt.`,
  );
}

fs.copyFileSync(prerenderedNotFound, wrangler404);
const csrEntry = path.join(browserDir, 'index.csr.html');
if (fs.existsSync(csrEntry) && fs.readFileSync(indexHtml, 'utf8') === fs.readFileSync(csrEntry, 'utf8')) {
  throw new Error(
    'index.html matches index.csr.html; prerendered homepage was overwritten. Do not run prepare-booking-worker-assets for site-worker.',
  );
}

const csrBootstraps = SITE_WORKER_CSR_ROUTE_DIRS.map((dir) => ensureCsrBootstrap(dir));

console.log(
  `[prepare-site-worker-assets] Kept prerendered ${indexHtml}; wrote ${wrangler404} from not-found; ` +
    `CSR shells for ${csrBootstraps.length} client routes`,
);