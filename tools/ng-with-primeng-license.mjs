#!/usr/bin/env node
/**
 * Runs `ng` after syncing PrimeNG Community License key from PRIMENG_LICENSE_KEY into a generated TS module.
 * Never commit the license key — set the env var in CI/CD secrets or your shell / .env (gitignored).
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const injectedPath = path.join(
  repoRoot,
  'src/app/core/theme/primeng-license-key.injected.ts',
);

const key = (process.env.PRIMENG_LICENSE_KEY ?? '').trim();
const ngArgs = process.argv.slice(2);

if (ngArgs.length === 0) {
  console.error('Usage: node tools/ng-with-primeng-license.mjs <ng-args...>');
  process.exit(2);
}

const emptyInjected = `/** Overwritten at build time by \`tools/ng-with-primeng-license.mjs\` from \`PRIMENG_LICENSE_KEY\`. */\nexport const PRIMENG_LICENSE_KEY_INJECTED = '';\n`;

if (ngArgs[0] === 'build') {
  const content = `/** Overwritten at build time by \`tools/ng-with-primeng-license.mjs\` from \`PRIMENG_LICENSE_KEY\`. */\nexport const PRIMENG_LICENSE_KEY_INJECTED = ${JSON.stringify(key)};\n`;
  writeFileSync(injectedPath, content, 'utf8');
}

const result = spawnSync('npx', ['ng', ...ngArgs], {
  stdio: 'inherit',
  cwd: repoRoot,
});

if (ngArgs[0] === 'build') {
  writeFileSync(injectedPath, emptyInjected, 'utf8');
}

process.exit(result.status ?? 1);