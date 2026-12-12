# Progress (handoff)

Read CLAUDE.md, plan.md and this file first when resuming.

## Plan

- Done: steps 1, 2, 5, 6 merged to main (PR #1–#4). Step 1 confirmed on Stefan's phone.
- Done: step 8 cart + pickup + orders on sample data, in-memory (branch step-8-cart, PR #5)
- Running: —
- Blocked: step 3 (Supabase) waits for project URL + anon key from Stefan; steps 5/6/8 need re-verification on real data after it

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

## Open issues

- Payment-at-pickup, multi-farm cart split, buyer location method

## Next action

- Stefan: run docs/step4-manual-check.md, check Supabase Authentication settings (README) and that both the Magic Link and Confirm signup email templates contain {{ .Token }}. Then merge PR step 3, then step 4. Next build: step 7 seller products (needs storage bucket policy) or step 9 seller orders (then step 10 notifications).
