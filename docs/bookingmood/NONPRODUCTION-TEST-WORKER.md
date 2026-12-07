# Nonproduction booking Worker (`remotely-rogers-booking-test`)

This repository includes **`wrangler.booking-test.jsonc`** — a standalone Wrangler profile for a future **test** booking Worker. It is **not** deployed by the safety-prep PR and **must not** be treated as production.

## What this PR provides

| Item | Purpose |
|------|---------|
| `wrangler.booking-test.jsonc` | Worker name `remotely-rogers-booking-test`, `BOOKINGMOOD_BOOKING_ENABLED=true` (committed; see [PER-ENV-BOOKING-FLAGS.md](PER-ENV-BOOKING-FLAGS.md)), dedicated test `BOOKING_STATE` KV + `BOOKING_COORDINATOR` DO (ids differ from production) |
| `npm run build:booking-worker-test` | Same Angular `booking-worker` static build used for packaging |
| `npm run dry-run:booking-worker-test` | **Local** `wrangler deploy --dry-run` only — bundles the Worker; does **not** create Cloudflare resources |

A dry run validates packaging and config shape. It **does not** prove live Bookingmood behavior, webhook delivery, or payment flows.

## Manual steps (separate approval required)

Do **not** perform these as part of the safety-prep PR:

1. **Create Cloudflare resources** for the test Worker (separate from production). Example commands (replace with real ids in `wrangler.booking-test.jsonc` before deploy):

   ```bash
   npx wrangler kv namespace create BOOKING_STATE --env="" -c wrangler.booking-test.jsonc
   # → note the returned id; set kv_namespaces[0].id and preview_id in wrangler.booking-test.jsonc
   ```

   Rate limiting and indeterminate checkout fingerprint blocking use the same `BOOKING_STATE` binding (no extra KV). Checkout idempotency uses the `BOOKING_COORDINATOR` Durable Object; the `migrations` block provisions the SQLite `BookingCoordinator` class on first deploy.

   **Placeholder in repo:** `00000000000000000000000100000001` — must be replaced with the id from `kv namespace create` before any real deploy (`npm run deploy:booking-worker-test` remains a separate approval).
2. **Install a test API key** (not production): `wrangler secret put BOOKINGMOOD_API_KEY -c wrangler.booking-test.jsonc` on the **test** Worker only, using a Bookingmood key scoped to nonproduction inventory.
3. **Verify cabin → product mapping**: populate `BOOKINGMOOD_PRODUCT_MAP`, `BOOKINGMOOD_CAPACITY_GROUP_ID`, and `BOOKINGMOOD_FORM_SERVICES` from verified Bookingmood dashboard values (see `src/environments/cabin-config.ts` ids). Run `npm run sync-bookingmood-products` read-only to list products — never commit secrets or real UUIDs until reviewed.
4. **Enable checkout writes** only when mapping, form services, bindings, and webhook registration are complete: set `BOOKINGMOOD_BOOKING_ENABLED=true` on that Worker (not on production until cutover approval).

Production deploy commands (`deploy:booking-worker`, default `wrangler.jsonc`) are unchanged.

## Isolation checklist

- Production Worker name remains `remotely-rogers-booking` in `wrangler.jsonc`.
- Test config has **no** `routes`, **no** `services`, and **no** shared KV/DO ids with production (`57d85ac3dce6486f8858f9ae327c9152` stays production-only).
- Webhooks remain inactive without signing secret and storage bindings (503 fail-closed).

Nothing in production (`remotely-rogers-booking`, `remotely-rogers-web`, DNS, secrets, or payment setup) is modified by merging this PR alone.
