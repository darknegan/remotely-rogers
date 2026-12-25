#!/usr/bin/env node
/**
 * Runs `ng` after syncing PrimeUI Community License key from PRIMEUI_LICENSE_KEY into a generated TS module.
 * Never commit the license key — set the env var in CI/CD secrets or your shell / .env (gitignored).
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const injectedPath = path.join(
  repoRoot,
  'src/app/core/theme/primeng-license-key.injected.ts',
);

const key = (process.env.PRIMEUI_LICENSE_KEY ?? '').trim();
const ngArgs = process.argv.slice(2);

if (ngArgs.length === 0) {
  console.error('Usage: node tools/ng-with-primeng-license.mjs <ng-args...>');
  process.exit(2);
}

const emptyInjected = `/** Overwritten at build time by \`tools/ng-with-primeng-license.mjs\` from \`PRIMEUI_LICENSE_KEY\`. */\nexport const PRIMEUI_LICENSE_KEY_INJECTED = '';\n`;

const isBuild = ngArgs[0] === 'build';
let ngChild = null;

function restoreInjectedPlaceholder() {
  if (!isBuild) {
    return;
  }
  try {
    writeFileSync(injectedPath, emptyInjected, 'utf8');
  } catch {
    // Best-effort — exit/signal handlers must not throw.
  }
}

const signalExitCodes = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };

function shutdownAfterSignal(signal) {
  if (ngChild && !ngChild.killed) {
    try {
      ngChild.kill(signal);
    } catch {
      // ignore
    }
  }
  restoreInjectedPlaceholder();
  process.exit(signalExitCodes[signal] ?? 1);
}

if (isBuild) {
  process.on('exit', restoreInjectedPlaceholder);
  for (const signal of Object.keys(signalExitCodes)) {
    process.on(signal, () => shutdownAfterSignal(signal));
  }

  const content = `/** Overwritten at build time by \`tools/ng-with-primeng-license.mjs\` from \`PRIMEUI_LICENSE_KEY\`. */\nexport const PRIMEUI_LICENSE_KEY_INJECTED = ${JSON.stringify(key)};\n`;
  writeFileSync(injectedPath, content, 'utf8');
}

let exitCode = 1;
try {
  exitCode = await new Promise((resolve) => {
    ngChild = spawn('npx', ['ng', ...ngArgs], {
      stdio: 'inherit',
      cwd: repoRoot,
      shell: false,
    });
    ngChild.on('error', () => resolve(1));
    ngChild.on('close', (code) => resolve(code ?? 1));
  });
} finally {
  restoreInjectedPlaceholder();
}

process.exit(exitCode);