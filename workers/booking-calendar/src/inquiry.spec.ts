import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SITE_EMAIL } from '../../../src/app/core/content/site-nav';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import type { BookingWorkerEnv } from './booking-config';
import worker from './index';

const ORIGIN = 'https://remotelyrogers.com';
const inquiry = {
  variant: 'contact',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  phone: '555-0100',
  date: '2027-02-03',
  time: '10:00 - 12:00',
  rental: CABIN_CONFIG.cabins[0].slug,
  notes: 'Hello\nJeff',
};

describe('POST /api/inquiry', () => {
  const send = vi.fn();
  const limit = vi.fn();
  let env: BookingWorkerEnv;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    send.mockReset().mockResolvedValue({ messageId: 'm1' });
    limit.mockReset().mockResolvedValue({ success: true });
    env = {
      ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
      BOOKING_CHECKOUT_RATE_LIMIT: { limit },
      INQUIRY_EMAIL: { send },
      INQUIRY_FROM_EMAIL: 'website@remotelyrogers.com',
    };
  });

  function post(body: unknown, origin = ORIGIN): Promise<Response> {
    return worker.fetch(
      new Request('https://booking.example.com/api/inquiry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '203.0.113.1',
          Origin: origin,
        },
        body: JSON.stringify(body),
      }),
      env,
    );
  }

  it('emails Jeff and sets the guest as the reply address', async () => {
    const response = await post(inquiry);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: true });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(send).toHaveBeenCalledTimes(1);
    const email = send.mock.calls[0][0];
    expect(email).toMatchObject({
      to: 'Jeff@remotelyrogers.com',
      replyTo: 'ada@example.com',
      subject: 'Contact form message from Ada Lovelace',
    });
    expect(email.text).toContain('Phone: 555-0100');
    expect(email.text).toContain('Cabin: Black Gum Getaway');
    expect(email.text).toContain('Hello\nJeff');
  });

  it('includes the stay details of a work inquiry', async () => {
    await post({
      ...inquiry,
      variant: 'work',
      guests: 3,
      checkIn: '2027-02-03',
      checkOut: '2027-02-10',
    });

    const email = send.mock.calls[0][0];
    expect(email.subject).toBe('Work stay inquiry from Ada Lovelace');
    expect(email.text).toContain('Guests: 3\nCheck-in: 2027-02-03\nCheck-out: 2027-02-10');
  });

  it('keeps line breaks out of the subject', async () => {
    await post({ ...inquiry, firstName: 'Ada\r\nBcc: x@example.com' });
    expect(send.mock.calls[0][0].subject).not.toMatch(/[\r\n]/);
  });

  it.each([
    { email: 'nope' },
    { email: 'a@example.com, b@example.com' },
    { firstName: ' ' },
    { rental: 'not-a-cabin' },
    { date: 'tomorrow' },
    { notes: 'x'.repeat(4001) },
    { variant: 'other' },
  ])('rejects %j without sending', async (change) => {
    expect((await post({ ...inquiry, ...change })).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('never reports success when the email was refused', async () => {
    send.mockRejectedValue(Object.assign(new Error('x'), { code: 'E_SENDER_NOT_VERIFIED' }));
    const response = await post(inquiry);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Your message could not be sent.' });
  });

  it('never reports success when email is not set up', async () => {
    delete env.INQUIRY_EMAIL;
    expect((await post(inquiry)).status).toBe(503);
  });

  it('drops messages that fill in the hidden field', async () => {
    expect((await post({ ...inquiry, website: 'spam' })).status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses other websites and rate-limited visitors', async () => {
    expect((await post(inquiry, 'https://evil.example')).status).toBe(403);
    limit.mockResolvedValue({ success: false });
    expect((await post(inquiry)).status).toBe(429);
    expect(send).not.toHaveBeenCalled();
  });

  it('binds production email to the address shown on the site, and leaves the test Worker unbound', () => {
    const root = path.resolve(__dirname, '../../..');
    const production = readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
    expect(production).toContain(`"destination_address": "${SITE_EMAIL}"`);
    expect(readFileSync(path.join(root, 'wrangler.booking-test.jsonc'), 'utf8')).not.toContain(
      'send_email',
    );
  });
});
