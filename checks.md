# Checks — step | requirement | verdict | evidence

Verdict: pass / fail / unresolved. Missing evidence stays visible. Written before the work, not after.

| step | requirement                                                                                                         | verdict    | evidence |
| ---- | ------------------------------------------------------------------------------------------------------------------- | ---------- | -------- |
| 1    | `npm run lint`, `npm run typecheck`, `npm test` all exit 0 on a clean clone; CI green on main; app opens in Expo Go | unresolved | —        |
| 1    | Pre-commit hook blocks commits that fail lint/format                                                                | unresolved | —        |
| 2    | Styleguide screen renders colors, fonts, buttons, cards, 6 category icons; screenshot side by side with mockup      | unresolved | —        |
| 3    | Migrations apply on a fresh DB; RLS test: buyer cannot edit another seller's product (test passes)                  | unresolved | —        |
| 4    | E2E: sign in, role saved, seller-only pages return redirect for buyer                                               | unresolved | —        |
| 5    | Home shows seeded products grouped by category with farm name + km; 390px screenshot (Expo web)                     | unresolved | —        |
| 6    | Farms list sorted by distance (unit test on distance fn + e2e); farm page lists its products                        | unresolved | —        |
| 7    | E2E: seller uploads product with photo, it appears on home; image stored in Supabase storage                        | unresolved | —        |
| 8    | E2E: add 2 products from 2 farms, checkout with pickup slot → 2 orders created, totals in EUR correct               | unresolved | —        |
| 9    | E2E: seller sees new order and confirms it; buyer sees status change                                                | unresolved | —        |
| 10   | Full buyer + seller e2e passes on final commit; screenshots of all MVP screens in report.md                         | unresolved | —        |
