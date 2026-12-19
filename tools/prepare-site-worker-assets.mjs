/**
 * Site Worker uses prerendered index.html — do not replace it with the CSR shell.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const browserDir = path.join(__dirname, '..', 'dist', 'remotely-rogers', 'browser');
const indexHtml = path.join(browserDir, 'index.html');
const prerenderedNotFound = path.join(browserDir, 'not-found', 'index.html');
const wrangler404 = path.join(browserDir, '404.html');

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

console.log(
  `[prepare-site-worker-assets] Kept prerendered ${indexHtml}; wrote ${wrangler404} from not-found`,
);