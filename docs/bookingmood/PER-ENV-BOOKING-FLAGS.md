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

## Committed matrix

| Environment | `useCustomBookingComponents` | `bookingmoodChannelBookingEnabled` | `BOOKINGMOOD_BOOKING_ENABLED` |
| --- | --- | --- | --- |
| Production (`booking-worker`) | `false` | `false` | set on the Worker, not in `wrangler.jsonc` |
| Test (`booking-test-worker`) | `true` | `true` | `"true"` in `wrangler.booking-test.jsonc` |
| Site Worker / default prod / dev | `false` | `false` | n/a |

The specs in `environment.flags.spec.ts`, `booking-reservations-off.spec.ts` and
`wrangler-booking-test-bindings.spec.ts` pin this matrix and require the test Angular flag and the test Worker var to
agree.

## Switching production to the custom flow (deliberate, separate PR)

Production needs **both** `useCustomBookingComponents: true` (UI) and a working checkout path. Flipping only
`bookingmoodChannelBookingEnabled` changes nothing visible. Flipping only `useCustomBookingComponents` replaces the
stock widget (which can take bookings) with a browse-only preview. Before the production PR:

1. Confirm which Bookingmood channel production should use (the allowlist currently permits only the dev custom
   channel) and update `ALLOWED`/`environment.booking-worker.ts` accordingly.
2. Verify the Worker-side prerequisites on `remotely-rogers-booking`.
3. Update the matrix and specs in the same PR, deploy to test first, then production.
