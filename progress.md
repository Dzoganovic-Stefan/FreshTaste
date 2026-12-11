# Progress (handoff)

Read CLAUDE.md, plan.md and this file first when resuming.

## Plan

- Done: steps 1, 2, 5 merged to main (PR #1–#3). Step 1 confirmed on Stefan's phone (Expo Go).
- Done: step 6 farms list + farm page + phone location (branch step-6-farms, PR #4)
- Running: —
- Blocked: step 3 (Supabase) waits for project URL + anon key from Stefan

## Outputs

- Repo github.com/Dzoganovic-Stefan/FreshTaste (harness files at root)
- docs/evidence/step1-home-390.png
- Step 2: src/theme/tokens.ts, src/ui/_, src/app/styleguide.tsx, docs/mockups/_.html (source mockups), docs/evidence/step2-*.png

## Decisions

- 2026-12-10: MVP = sellers, products+photos, cart, local pickup, nearby farms list. Map, rewards, delivery later.
- 2026-12-10: Stefan chose mobile app: Expo + Supabase, new private GitHub repo

- 2026-12-10: Category labels in Serbian (Povrće, Voće, Mliječni, Jaja, Med, Pekara); fonts via @expo-google-fonts; icons via react-native-svg, copied from mockup SVGs

## Open issues

- Payment-at-pickup, multi-farm cart split, buyer location method

## Next action

- Merge PR #4. Step 3 (Supabase schema) needs Supabase project URL + anon key from Stefan. Next without keys: step 8 cart + pickup on sample data (local state), or step 4 auth UI.
