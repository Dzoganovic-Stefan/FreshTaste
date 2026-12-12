# CLAUDE.md — FreshTaste

Also follow AGENTS.md (Expo rules: use `npx expo install`, check versioned Expo docs, routes only in `src/app/`).

## Workflow (harness)

- Start every session by reading CLAUDE.md, plan.md, progress.md. Pick the next ready step.
- Plan before editing. A step is done only when its row in checks.md is `pass` with evidence (test output, CI link, screenshot path).
- Failed check → fix that step only, with the reason and evidence. Max 3 attempts, then report a blocker.
- Never weaken a check or skip/disable a test to get green.
- Update progress.md after each step. When a mistake is corrected, add the rule here under "Learned rules".

## Stack

Expo (React Native) + Expo Router + TypeScript strict; Supabase (Postgres, auth, storage); Jest + React Native Testing Library (unit); Playwright on the Expo web build (e2e, screenshots at 390px). Manual device check via Expo Go.

## Commands (enforced by hooks/CI, not by memory)

- `npm run check` = lint + format:check + typecheck + test (CI runs it on every PR and push to main)
- Pre-commit hook (simple-git-hooks + lint-staged): eslint --fix + prettier on staged files. Pre-push: typecheck + test.
- `npm run e2e` = web export + e2e/smoke.cjs (Playwright, system Chrome, 390x844). Screenshots go to `docs/evidence/`. Extend smoke.cjs with each new screen.

## Product rules

- Currency EUR, distances km. Categories: Veggies, Fruit, Dairy, Eggs, Honey, Bakery.
- MVP only: sellers, products with photos, cart, local pickup, nearby farms list. No map, rewards, delivery, online payment yet.
- Product, logo and cover images are real seller photos; icons must blend with them.

## Design

- Source: mockup canvas "New design" page. Vibrant, casual-friendly, not childish. No cartoon faces/animals.
- Sturdy farm icons (solid earthy fills, dark outline). Soft shadows, pastel tiles, tilted price stickers, bottom nav.
- Tap/hover feedback on every interactive element.

## Permissions

- Ask before deploying, submitting to app stores, running paid EAS builds, sending anything outside the repo, or spending money.
- Work on branches + PRs; never push to main directly.

## Learned rules

- api.expo.dev is blocked in the cloud sandbox: run `npx expo install` and `expo export` with `EXPO_OFFLINE=1`.
- Never put test files under `src/app/` (Expo Router treats every file there as a route). Tests live next to code in `src/lib` or in `src/__tests__`.
- RNTL v14: `render` and `fireEvent.*` are async, always `await` them (else "overlapping act()" errors).
- When mocking expo-router `Link` in tests, render children inside `<Text>`.
- Data access goes through src/data/catalog.ts so sample data can be swapped for Supabase without touching screens.
- Tab screens stay mounted on web, so e2e selectors can match hidden copies: add `.filter({ visible: true })` or a more specific name.
- When sample data changes, update test expectations to the new data; never loosen the assertion.
- `jest/setup.ts` mocks expo-location as denied; override per test with `jest.mocked(...).mockResolvedValueOnce`.
- Screen tests render through `renderApp` from src/test-utils.tsx (wraps StoreProvider; pass `initialCart` to preload).
- In e2e, stack screens (farm page, orders) cover the tab bar: go back before clicking a tab.
- TypeScript 6 needs `"types": ["jest"]` in tsconfig for test globals.
