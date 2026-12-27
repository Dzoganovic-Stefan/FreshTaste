# Progress (handoff)

Read CLAUDE.md, plan.md and this file first when resuming.

## Plan

- Done: steps 1, 2, 5, 6 merged to main (PR #1–#4). Step 1 confirmed on Stefan's phone.
- Done: step 8 cart + pickup + orders on sample data, in-memory (merged, PR #5). With the database it is unresolved (see step 4).
- Done: step 3, merged 2026-12-27 (PR #6): schema, RLS, `place_orders`, seed applied to Stefan's project `fresh_taste`; checks.md `pass`. Branch also fixes `format:check` (config.jsonc formatted, lint-staged covers .jsonc).
- Step 4 merged 2026-12-27 (PR #7), before the manual check. Automated checks pass; checks.md stays `unresolved` until Stefan reports the result of docs/step4-manual-check.md (real email link and 6-digit code).
- Running: —
- Blocked: nothing. Step 4 waits for Stefan's manual check. Stefan merges, not Claude.
- Before the pilot (needs a migration, so Stefan's OK): `place_orders` must reject sellers and must not create a second order when the app retries after a lost response.
- Not started: 7a Moja farma, 7 Moji proizvodi, 9 seller orders, 10 push + counter, 10a account deletion, 11 final check.
- Status snapshot of 2026-12-27: docs/status.md and docs/status-map.html (written before the preparation for merging; where they say `npm run check` fails or app.json is uncommitted, that is fixed on step-4-auth).
- 2026-12-27: `npm run check` exit 0 on step-3-supabase (13 suites, 55 tests) and on step-4-auth (17 suites, 103 tests).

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

## Open issues

- Manual city entry for buyer location is not built.
- Step 4 manual check (real email link and code on web and phone) not done.
- Seller-only pages cannot be tested until steps 7a, 7 and 9 exist.
- `.env.example` in Stefan's working copy contains the real Supabase URL and publishable key; it is not committed. Keep it that way, or move the values to `.env`.

## Next action

- Stefan: run docs/step4-manual-check.md and report the result, after checking Supabase Authentication settings (README) and that both the Magic Link and Confirm signup email templates contain {{ .Token }}.
- Next build: step 7a Moja farma, then step 7 seller products (needs a storage bucket and policy: ask Stefan before writing to the hosted project), then 9, 10, 10a, 11.
