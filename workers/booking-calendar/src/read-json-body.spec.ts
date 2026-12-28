import { describe, expect, it } from 'vitest';

import { readJsonObjectBody } from './read-json-body';
import { HttpError } from './bookingmood-client';

describe('readJsonObjectBody', () => {
  it('returns a generic UTF-8 error for invalid body bytes', async () => {
    const invalid = new Uint8Array([0xff, 0xfe, 0xfd]);
    const request = new Request('https://example.com/api/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: invalid,
    });

    await expect(readJsonObjectBody(request)).rejects.toMatchObject({
      status: 400,
      message: 'Request body must be valid UTF-8.',
    });
  });
});