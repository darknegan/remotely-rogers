const ALLOWED_PAYMENT_HOSTS = new Set(['bookingmood.com', 'www.bookingmood.com', 'pay.bookingmood.com']);
/** The org's payment method is Stripe, so Bookingmood's `payment_url` is a Stripe Checkout link. Exact host only. */
const ALLOWED_EXACT_PAYMENT_HOSTS = new Set(['checkout.stripe.com']);

/** Payment links are HTTPS redirects to Bookingmood-hosted pages or Stripe Checkout. */
export function assertAllowedPaymentUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid payment URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Payment URL must use HTTPS.');
  }

  const host = parsed.hostname.toLowerCase();
  const allowed =
    ALLOWED_EXACT_PAYMENT_HOSTS.has(host) ||
    [...ALLOWED_PAYMENT_HOSTS].some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  if (!allowed) {
    throw new Error(`Payment URL host is not allowed: ${host}`);
  }

  return parsed.toString();
}