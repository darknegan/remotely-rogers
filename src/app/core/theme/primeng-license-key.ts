import { PRIMENG_LICENSE_KEY_INJECTED } from './primeng-license-key.injected';

/** PrimeNG 22 `providePrimeNG({ license })` — omit when unset (CI, forks, local dev). */
export function readPrimengLicenseKey(): string | undefined {
  const trimmed = PRIMENG_LICENSE_KEY_INJECTED.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}