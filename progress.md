# Progress (handoff)

Read CLAUDE.md, plan.md and this file first when resuming.

## Plan

- Done: steps 1, 2, 5, 6 merged to main (PR #1–#4). Step 1 confirmed on Stefan's phone.
- Done: step 8 cart + pickup + orders on sample data, in-memory (merged, PR #5). With the database it is unresolved (see step 4).
- Done: step 3, merged 2026-12-27 (PR #6): schema, RLS, `place_orders`, seed applied to Stefan's project `fresh_taste`; checks.md `pass`. Branch also fixes `format:check` (config.jsonc formatted, lint-staged covers .jsonc).
- Step 4 merged 2026-12-27 (PR #7), before the manual check. Automated checks pass; checks.md stays `unresolved` until Stefan reports the result of docs/step4-manual-check.md (real email link and 6-digit code).
- Running: step 7a Moja farma + step 7 Moji proizvodi / Dodaj proizvod on branch `step-7-seller-products` (from main 3972343, not merged). Code, tests, e2e and migration are written; the migration is NOT applied to the real project and waits for Stefan's OK (see Next action).
- Blocked: nothing. Step 4 waits for Stefan's manual check. Stefan merges, not Claude.
- Before the pilot: `place_orders` must reject sellers and must not create a second order when the app retries after a lost response. Written in migration `20261229120000_seller_approval_images.sql` (branch step-7-seller-products), not applied yet. Applying it drops the old `place_orders(jsonb, jsonb)`, so the app on `main` cannot order after that: apply it only together with this branch's app.
- Not started: 9 seller orders (with phone, see plan.md), 10 push + counter, 10a account deletion, 11 final check.
- Status snapshot of 2026-12-27: docs/status.md and docs/status-map.html (written before the preparation for merging; where they say `npm run check` fails or app.json is uncommitted, that is fixed on step-4-auth).
- 2026-12-27: `npm run check` exit 0 on step-3-supabase (13 suites, 55 tests) and on step-4-auth (17 suites, 103 tests).

- 2026-12-29: `npm run check` exit 0 on step-7-seller-products (24 suites, 248 tests). `npm run e2e` 19/19 ok (sample data). `npm run e2e:seller` all ok (fake backend, see checks.md rows 7a/7). Local PGlite stand-in: migrations + seed + supabase/tests/rls.sql = `RLS_TESTS_PASSED: 99 checks`. Not the real project.

## Outputs

- Repo github.com/Dzoganovic-Stefan/FreshTaste (harness files at root)
- docs/evidence/step1-home-390.png
- Step 2: src/theme/tokens.ts, src/ui/_, src/app/styleguide.tsx, docs/mockups/_.html (source mockups), docs/evidence/step2-*.png

## Decisions

- 2026-12-10: MVP = sellers, products+photos, cart, local pickup, nearby farms list. Map, rewards, delivery later.
- 2026-12-10: Stefan chose mobile app: Expo + Supabase, new private GitHub repo

- 2026-12-10: Category labels in Serbian (Povrće, Voće, Mliječni, Jaja, Med, Pekara); fonts via @expo-google-fonts; icons via react-native-svg, copied from mockup SVGs

- 2026-12-11: Pickup = weekly window per farm (days + hours); buyer picks one of the next 3 pickup days per farm; today only if ≥1 h left. Orders split per farm, status starts 'pending'.
- 2026-12-11: Cart and orders live in React context (src/state/store.tsx), lost on restart until Supabase.

- 2026-12-12: Option A: farms/products read from Supabase now; cart and orders stay in memory until login (step 4). `public.place_orders()` and RLS exist and are tested but no screen calls them yet.
- 2026-12-12: Clients cannot INSERT orders/order_items; only `place_orders(lines, pickup_dates)` can, so prices and totals always come from `products`. Demo farms have owner_id null.
- 2026-12-12: A failed catalog request shows an error with retry; it never falls back to sample data.

- 2026-12-12: Login = Supabase magic link (PKCE) + 6-digit code from the same email. Register chooses role (buyer/seller) and name, stored via the sign-up trigger, role cannot change (column grant). Login mode never creates accounts.
- 2026-12-12: Browsing needs no account; login is asked when a buyer orders. Only buyers order (UI); the DB does not forbid sellers.
- 2026-12-12: Cart is kept in AsyncStorage (the magic link may open a fresh app/tab).
- 2026-12-12: Step 10 recorded in plan.md/checks.md: push notification + new-orders counter for sellers (not started); final check is now step 11.

- 2026-12-27: Stefan confirmed the four decisions in plan.md: no store release in the MVP, payment at pickup (cash or card), cart split into one order per farm, buyer location by phone permission or manual city. Manual city entry is not built yet (fallback is Podgorica).
- 2026-12-27: plan.md gets step 7a "Moja farma" (before 7) and step 10a "Brisanje naloga" (before the final check), numbered so that 7–11 keep their numbers.
- 2026-12-27: Account deletion. Seller: their farm and products are hidden from buyers (not deleted), buyer names are removed from old orders. Buyer: profile deleted, buyer name removed from old orders. It runs on the server (Edge Function), so deploying it needs Stefan's OK.
- 2026-12-27: Before the pilot, demo farms without an owner (`owner_id is null`) must be removed from the real database (needs Stefan's OK).
- 2026-12-27: app.json committed with EAS projectId, owner `dzoganovics` and foreground-only Android location permissions (ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION). Package id `me.freshtaste.app` unchanged. No background location. `extra.router.asyncRoutes.web` from the working copy was not committed (not agreed).

- 2026-12-29: Stefan approved the step 7 plan and decided: phone is out of 7a and moves to step 9 (farm and buyer see each other's phone only when an order exists); stock is an Ima / Nema switch; location = "Uzmi moju lokaciju" plus a town list, both always available, with a note that the seller may not be on the farm; images 2 MB on the server.
- 2026-12-29: A new farm has `approved = false`; only Stefan sets it (Supabase dashboard → farms → approved). Seller screens are for sellers only (`SellerGate` + `/seller/*` layout); the database enforces who may write (RLS, column grants, storage policies).
- 2026-12-29: Order key: one `request_id` per checkout attempt, valid only for the same cart and pickup dates (fingerprint), stored with the cart. After a failed send the orders are reloaded first. `place_orders(p_lines, p_pickup_dates, p_request_id)` returns the first orders for the same key and refuses the key for another cart.
- 2026-12-29: Orders of a farm that buyers cannot see (not approved or hidden) are shown as "Farma trenutno nije dostupna" instead of disappearing.
- 2026-12-29: Replaced or deleted pictures are also deleted from the bucket; pictures are shrunk to at most 1280 px, sent as JPEG, and the sent bytes are checked for EXIF/GPS (`src/lib/jpeg.ts`).
- 2026-12-29: New packages: expo-image-picker, expo-image-manipulator, expo-crypto (via `npx expo install`). `app.json` gets the `expo-image-picker` plugin with camera and photo permission texts (no microphone).
- 2026-12-29: `.env.example` restored from git (Stefan's copy had real values); `.env` has both values (checked without printing them).

## Open issues

- Manual city entry for buyer location is not built.
- Step 4 manual check (real email link and code on web and phone) not done.
- Seller screens exist on branch step-7-seller-products (not merged). Seller orders (step 9) do not exist yet.
- Migration `20261229120000_seller_approval_images.sql`: not applied, `npm run db:test` not run against it. Stefan linked the Supabase CLI on this Mac on 2026-12-29 (`supabase/.temp` exists); a login/link status check is still the first step of the apply.
- Step 7 and 7a manual check (docs/step7-manual-check.md) not done: a picture has not been stored in the real bucket yet.

## Next action

- Stefan: read the migration (supabase/migrations/20261229120000_seller_approval_images.sql) and say yes or no to applying it. Order after yes: (1) check CLI login and link, (2) optional dry run on the real database inside `begin; … rollback;`, approved separately, (3) `npx supabase db push` WITHOUT `--include-seed`, (4) `npm run db:test`, (5) record the result in checks.md row 7db.
- Stefan: after that, run docs/step7-manual-check.md and report; then rows 7a and 7 can become `pass`.
- Stefan: run docs/step4-manual-check.md (step 4 stays `unresolved`).
- Next build: step 9 seller orders (with phone), then 10, 10a, 11.
