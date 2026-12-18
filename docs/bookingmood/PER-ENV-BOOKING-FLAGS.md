# Per-environment booking flags

Which booking UI and which checkout behaviour an environment gets is decided by committed files, not by local edits
made at deploy time. Never `sed` a flag before a deploy; change the committed value in a reviewed PR instead.

## What is where

The public site `remotelyrogers.com` is a Lodgify site. Its only booking surface that comes from this repo is the
`/en/multi-cabin-stays` iframe, which loads `https://remotely-rogers-booking.drakedavisdev.workers.dev/group-booking?embed=1`
(the **production booking Worker**). `remotely-rogers-web` and `remotely-rogers-booking-test` are workers.dev-only
and are not wired to `remotelyrogers.com`.

| Environment | Worker | Wrangler config | Angular build profile | Environment file |
| --- | --- | --- | --- | --- |
| Production | `remotely-rogers-booking` | `wrangler.jsonc` | `npm run build:booking-worker` | `environment.booking-worker.ts` |
| Test | `remotely-rogers-booking-test` | `wrangler.booking-test.jsonc` | `npm run build:booking-worker-test` | `environment.booking-test-worker.ts` |
| Static site Worker | `remotely-rogers-web` | `wrangler.site.jsonc` | `npm run build:site-worker` | `environment.site-worker.ts` |

## The flags

| Flag | Where | Effect |
| --- | --- | --- |
| `useCustomBookingComponents` | `environment.*.ts` (baked into the bundle) | **Selects the UI.** `false` = stock Bookingmood timeline iframe on `/group-booking/checkout` and cabin pages. `true` = custom channel components (`BookingChannelStateService`, custom group shell). |
| `bookingmoodChannelBookingEnabled` | `environment.*.ts` | Gates the browser `POST …/cart/checkout` (`assertChannelCheckoutEnabled`) and the custom booking UI. With custom components on and this `false`, the UI is a browse-only "reservations off" preview. |
| `BOOKINGMOOD_BOOKING_ENABLED` | Worker var/secret (`wrangler.*.jsonc` `vars`, or set on the Worker) | Server-side write gate (`isBookingWriteEnabled`). Also needs API key, KV + DO bindings, capacity group id, form services and product map. Surfaces to the app as `bookingEnabled` from `/api/availability`. |
| `bookingmoodChannelId` / allowlist | `environment.*.ts`, `bookingmood-channel-allowlist.ts` | Only the dev custom channel is allowlisted; the production embed channel id is refused by the public channel client. |
| `bookingmoodPetServiceId` | `environment.*.ts` | Bookingmood form service id for the optional per-cabin “Bringing a pet?” checkbox. Empty hides the control and omits pet values from cart validation. |

## Committed matrix

| Environment | `useCustomBookingComponents` | `bookingmoodChannelBookingEnabled` | `bookingmoodPetServiceId` | `BOOKINGMOOD_BOOKING_ENABLED` | Channel |
| --- | --- | --- | --- | --- | --- |
| Production (`booking-worker`) | `true` | `true` | `138644ec-…` | `true`, set on the Worker (secret), not in `wrangler.jsonc` | dev custom channel `b36240bc-…` |
| Test (`booking-test-worker`) | `true` | `true` | `138644ec-…` | `"true"` in `wrangler.booking-test.jsonc` | dev custom channel `b36240bc-…` |
| Site Worker / default prod / dev | `false` | `false` | empty | n/a | n/a |

Decision (Dec 7, 2026): production's custom flow uses the dev custom channel `b36240bc-…`, the only channel on the
build allowlist, and production booking goes live together with the custom components.

The specs in `environment.flags.spec.ts`, `booking-reservations-off.spec.ts` and
`wrangler-booking-test-bindings.spec.ts` pin this matrix, require the test Angular flag and the test Worker var to
agree, and require both Worker profiles to use the allowlisted channel rather than the stock embed channel.

### Channel ids

- `bookingmoodChannelId` (`b36240bc-…`) is what the custom components validate carts and check out against.
- `bookingmoodWidgetUrl` (embed `4285e82a-…`) is only used by the stock timeline iframe on `/group-booking/checkout`,
  which renders only when `useCustomBookingComponents` is `false`. It stays in the production profile as the fallback
  for rollback to the stock embed. The public channel client refuses `4285e82a-…`.

## Production Worker prerequisites (names only; verify with read-only commands)

`wrangler secret list --name remotely-rogers-booking` must list `BOOKINGMOOD_API_KEY`, `BOOKINGMOOD_BOOKING_ENABLED`,
`BOOKINGMOOD_CAPACITY_GROUP_ID`, `BOOKINGMOOD_FORM_SERVICES`, `BOOKINGMOOD_PRODUCT_MAP`. `wrangler versions view`
must show the `BOOKING_STATE` KV and `BOOKING_COORDINATOR` Durable Object bindings. A read-only
`POST /api/availability` must return `bookingEnabled: true` (the Worker only reports true when the flag, API key, KV,
Durable Object and a valid capacity group id are all present).

## Switching production back to the stock embed

Set `useCustomBookingComponents` and `bookingmoodChannelBookingEnabled` to `false` in `environment.booking-worker.ts`
(update the specs), or roll the Worker back to the previous version with `wrangler rollback`.
