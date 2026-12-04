/** Unwrap cart/validate JSON (bare array or `{ items: [...] }` envelope). */
export function coerceCartValidateRows(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    for (const key of ['data', 'results', 'items'] as const) {
      const nested = record[key];
      if (Array.isArray(nested)) {
        return nested;
      }
    }
  }

  return [];
}