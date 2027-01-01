# Contact and Work Stays email

Both forms post to `POST /api/inquiry` on the booking Worker, which emails the message to Jeff through
Cloudflare Email Service. Replying to the email answers the guest. There is no API key.

## One-time Cloudflare setup

In the Cloudflare account that runs `remotely-rogers-booking`:

1. Set up `remotelyrogers.com` for [Email Sending](https://developers.cloudflare.com/email-service/).
2. Add `Jeff@remotelyrogers.com` as a destination address. Jeff confirms it from the email Cloudflare sends.
   On the Workers Free plan only confirmed addresses can receive mail.

To send from another domain, change `INQUIRY_FROM_EMAIL` in `wrangler.jsonc`.

Until the setup is done, guests see that the message could not be sent, with Jeff's phone and email. The
Worker logs `inquiry_email_not_configured` or `inquiry_email_failed` with Cloudflare's error code.

## Deploy order

Deploy the booking Worker (`wrangler.jsonc`) before the site Worker, because the site's forms call it.
The test Worker has no email binding, so its forms never email Jeff.

## Spam

Requests must come from the site's own origins and are limited to 5 a minute per IP. A hidden field catches
simple bots: those messages are dropped. There is no Turnstile check on these forms.
