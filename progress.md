# Progress (handoff)

Read CLAUDE.md, plan.md and this file first when resuming.

## Plan

- Done: harness drafted and approved (2026-12-10); step 1 code on branch step-1-setup
- Done: step 2 design system (branch step-2-design-system, PR #2 stacked on PR #1)
- Done: step 5 home screen on sample data (branch step-5-home, stacked on step 2); tab bar with placeholder Farme/Korpa/Nalog
- Running: step 1 verification (Expo Go on phone; CI green)
- Blocked: —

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

- Merge PR 1, 2, 3 in order. Step 3 (Supabase schema) needs Supabase project URL + anon key from Stefan. Step 5 (home) can start on mock data meanwhile.
