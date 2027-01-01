import { SITE_EMAIL } from '../../../src/app/core/content/site-nav';
import {
  INQUIRY_MAX_LENGTH,
  InquiryRequest,
  InquiryVariant,
} from '../../../src/app/core/models/inquiry.models';
import { shortCabinName } from '../../../src/app/core/utils/reviews';
import { CABIN_CONFIG } from '../../../src/environments/cabin-config';
import { BookingWorkerEnv } from './booking-config';
import { HttpError } from './bookingmood-client';

const INQUIRY_UNAVAILABLE = 'Your message could not be sent.';

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function text(body: Record<string, unknown>, field: string, maxLength: number): string {
  const value = body[field] ?? '';
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new HttpError(400, `Check the ${field} field and try again.`);
  }
  return value.trim();
}

/** Single-line text: control characters, line breaks included, become spaces. */
function line(body: Record<string, unknown>, field: string, maxLength: number): string {
  return text(body, field, maxLength)
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .trim();
}

function dateKey(body: Record<string, unknown>, field: string): string {
  const value = line(body, field, 10);
  if (value && !DATE_KEY.test(value)) {
    throw new HttpError(400, `Check the ${field} field and try again.`);
  }
  return value;
}

export function parseInquiry(body: Record<string, unknown>): InquiryRequest {
  const variant = body['variant'];
  if (variant !== 'contact' && variant !== 'work') {
    throw new HttpError(400, 'Unknown inquiry type.');
  }

  const email = line(body, 'email', INQUIRY_MAX_LENGTH.email);
  if (!EMAIL.test(email)) {
    throw new HttpError(400, 'Enter a valid email.');
  }
  const firstName = line(body, 'firstName', INQUIRY_MAX_LENGTH.name);
  const lastName = line(body, 'lastName', INQUIRY_MAX_LENGTH.name);
  if (!firstName || !lastName) {
    throw new HttpError(400, 'First and last name are required.');
  }

  const guests = body['guests'] ?? undefined;
  if (guests !== undefined && (typeof guests !== 'number' || !Number.isFinite(guests))) {
    throw new HttpError(400, 'Check the guests field and try again.');
  }

  const rental = line(body, 'rental', 200);
  if (rental && !CABIN_CONFIG.cabins.some((cabin) => cabin.slug === rental)) {
    throw new HttpError(400, 'Choose a cabin from the list.');
  }

  return {
    variant,
    email,
    firstName,
    lastName,
    phone: line(body, 'phone', INQUIRY_MAX_LENGTH.phone),
    guests,
    checkIn: dateKey(body, 'checkIn'),
    checkOut: dateKey(body, 'checkOut'),
    date: dateKey(body, 'date'),
    time: line(body, 'time', INQUIRY_MAX_LENGTH.time),
    rental,
    notes: text(body, 'notes', INQUIRY_MAX_LENGTH.notes),
  };
}

const HEADING: Record<InquiryVariant, string> = {
  contact: 'Contact form message',
  work: 'Work stay inquiry',
};

export function buildInquiryEmail(inquiry: InquiryRequest): { subject: string; text: string } {
  const name = `${inquiry.firstName} ${inquiry.lastName}`;
  const cabin = CABIN_CONFIG.cabins.find((item) => item.slug === inquiry.rental);
  const rows: [string, string | number | undefined][] = [
    ['Name', name],
    ['Email', inquiry.email],
    ['Phone', inquiry.phone],
    ['Guests', inquiry.guests],
    ['Check-in', inquiry.checkIn],
    ['Check-out', inquiry.checkOut],
    ['Date', inquiry.date],
    ['Time', inquiry.time],
    ['Cabin', cabin ? shortCabinName(cabin.name) : undefined],
  ];
  const details = rows
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([label, value]) => `${label}: ${value}`);

  return {
    subject: `${HEADING[inquiry.variant]} from ${name}`,
    text: [
      ...details,
      '',
      inquiry.notes || '(No message was written.)',
      '',
      'Sent from the Remotely Rogers website. Reply to this email to answer the guest.',
    ].join('\n'),
  };
}

/** Emails a website inquiry to Jeff. Resolves only when the email service accepted the message. */
export async function sendInquiry(
  body: Record<string, unknown>,
  env: BookingWorkerEnv,
): Promise<void> {
  // Bots get the normal answer, so they don't learn to leave the hidden field empty.
  if (body['website']) {
    return;
  }

  const inquiry = parseInquiry(body);
  const from = env.INQUIRY_FROM_EMAIL?.trim();
  if (!env.INQUIRY_EMAIL || !from) {
    console.error('inquiry_email_not_configured');
    throw new HttpError(503, INQUIRY_UNAVAILABLE);
  }

  try {
    await env.INQUIRY_EMAIL.send({
      from: { email: from, name: 'Remotely Rogers website' },
      to: SITE_EMAIL,
      replyTo: inquiry.email,
      ...buildInquiryEmail(inquiry),
    });
  } catch (error) {
    // The code only: provider messages can repeat the guest's address.
    console.error('inquiry_email_failed', {
      code: (error as { code?: unknown } | null)?.code ?? 'unknown',
    });
    throw new HttpError(503, INQUIRY_UNAVAILABLE);
  }
}
