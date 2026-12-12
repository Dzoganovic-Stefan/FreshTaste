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

## Open issues

- Payment-at-pickup, multi-farm cart split, buyer location method

## Next action

- Merge PR #5. Step 3 (Supabase schema) needs Supabase project URL + anon key from Stefan. Next without keys: step 7 seller product form UI (photo picker) or step 4 auth UI; both need Supabase to be real.
