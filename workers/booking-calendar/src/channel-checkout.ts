import { assertBookingmoodChannelAllowed } from '../../../src/app/core/booking/channel/bookingmood-channel-allowlist';
import { BOOKINGMOOD_PUBLIC_API_BASE } from '../../../src/app/core/booking/channel/bookingmood-channel-client';
import { BookingmoodCartItemRequest } from '../../../src/app/core/booking/channel/bookingmood-channel.types';
import { BookingWorkerEnv, isBookingWriteEnabled } from './booking-config';
import { assertValidChannelCheckoutItems } from './channel-checkout-validation';
import { HttpError } from './bookingmood-client';

export interface ChannelCheckoutRequestBody {
  channelId: string;
  items: BookingmoodCartItemRequest[];
}

export interface BookingmoodChannelCheckoutResult {
  booking_id?: string;
  payment_url?: string | null;
  reference?: string | null;
  secret?: string | null;
}

export async function createChannelBookingCheckout(
  body: ChannelCheckoutRequestBody,
  env: BookingWorkerEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<BookingmoodChannelCheckoutResult> {
  if (!isBookingWriteEnabled(env)) {
    throw new HttpError(503, 'Live booking checkout is disabled on this worker.');
  }

  const channelId = body.channelId?.trim() ?? '';
  if (!channelId) {
    throw new HttpError(400, 'channelId is required.');
  }

  try {
    assertBookingmoodChannelAllowed(channelId);
  } catch {
    throw new HttpError(403, 'This booking channel is not allowed.');
  }

  const items = assertValidChannelCheckoutItems(body.items);

  const url = `${BOOKINGMOOD_PUBLIC_API_BASE}/channels/${encodeURIComponent(channelId)}/cart/checkout`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      cart: { coupon_codes: [], items },
      currency: null,
      language: 'en-US',
    }),
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = text;
    }
  }

  if (response.status === 429) {
    throw new HttpError(429, 'Too many requests. Please wait and try again.');
  }
  if (!response.ok) {
    console.error('bookingmood_channel_checkout_failed', {
      status: response.status,
      body: typeof parsed === 'string' ? parsed.slice(0, 200) : parsed,
    });
    if (response.status >= 400 && response.status < 500) {
      const message =
        typeof (parsed as { message?: string })?.message === 'string'
          ? (parsed as { message: string }).message
          : 'Unable to start checkout.';
      throw new HttpError(response.status, message);
    }
    throw new HttpError(502, 'Unable to start checkout.');
  }

  return parsed as BookingmoodChannelCheckoutResult;
}