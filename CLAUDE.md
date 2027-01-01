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
- Supabase CLI runs through `npx supabase ...` (also inside npm scripts). Writes to the hosted project need Stefan's OK each time (CLAUDE.md permissions); `--yes` is only for commands he approved.
- Clients never INSERT orders/order_items: only `public.place_orders()` does (prices come from `products`). New order features go through that function.
- Sample data is used only when Supabase keys are missing/invalid, never after a failed request. Tests must not create a real client (jest/setup.ts throws): pass a fake.
- `npm run e2e` blanks the Supabase env so it stays on sample data; use `npm run e2e:live` for the real project. On Windows and on a Mac without Chrome set `CHROME_PATH` (Edge works: `/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`).
- A stale generated `.expo/types/router.d.ts` makes `typecheck` fail on routes that exist; it is gitignored, delete it and let Expo regenerate.
- When migrations change, update supabase/seed.sql and `src/__tests__/db-parity.test.ts` expectations together; run `npm run db:test` before opening the PR.
- Do not pass `queryParams` to `Linking.createURL` for the magic-link redirect: on web it encodes them twice (found by e2e:live). `redirectUrl()` in src/lib/auth.ts builds `?next=` by hand; `next` is checked against an allowlist (`safeNext`).
- `Squish` styles an inner Animated.View, so `flex`/`alignSelf` are mirrored onto its Pressable; without that, `flex: 1` buttons collapse in a row.
- Tests: `renderApp(ui, cart, { client, user, profile, persistCart })` wraps catalog + auth + store. Use `fakeClient()` and the `buyer`/`seller` fixtures from src/test-supabase.ts; `AsyncStorage` and `expo-linking` are mocked in jest/setup.ts.
- Magic-link and OTP emails cannot be received in automation: e2e intercepts `**/auth/v1/otp*`; the real click is checked by hand with docs/step4-manual-check.md.
- Orders never come from the client: signed in = `place_orders` RPC, then re-read `orders` (RLS). Without Supabase keys orders stay in memory.
- lint-staged must list every file type that `format:check` covers. `supabase/config.jsonc` slipped through because the glob was `*.{json,md,yml}`; it is now `*.{json,jsonc,md,yml}`. When adding a new tracked file type, add it to lint-staged too.
- `supabase link` writes local state to `supabase/.temp/` (git-ignored). It is in `.prettierignore`, otherwise `format:check` fails on the CLI's own files right after linking.
- A policy that reads another table with row security can loop ("infinite recursion in policy"). Use a small `security definer` helper (see `public.is_seller()`), and write `objects.name` in full inside storage policies (a bare `name` means the other table's column).
- `expo-crypto`, `expo-image-picker` and `expo-image-manipulator` have no native side in Jest: tests mock them (see `jest/setup.ts` and `src/__tests__/seller-screens.test.tsx`).
- A write whose answer never arrived (network, 5xx, 408, thrown error) may still have happened. Delete a freshly uploaded file only after a 4xx refusal (`writeOutcome` in `src/data/outcome.ts`); otherwise read the row again. Clients cannot choose a row `id` (column grants), so find a repeated insert by its unique picture link.
- `npx supabase db push` and `db query` target a LOCAL Docker stack by default (CLI 3.8). The hosted project needs `--remote`; the `db:*` npm scripts already have it. Say which target a command hits before running it.
- Every `expo-router` mock in a test needs `useFocusEffect` once a screen uses `useAutoRefresh`: `useFocusEffect: (e) => jest.requireActual('@/test-focus').useFocusEffect(e)`. Quiet refresh = `useAutoRefresh(fn)` (open + every 30 s); `fn` must not set a loading state and a failure must keep what is shown. Test it with fake timers and a held (slow) answer, not only after the refresh ended.
- `AsyncStorage.setItem` in Jest is already a `jest.fn`: `jest.spyOn` does not wrap it, so a "real" bound copy calls your own mock forever and the test hangs. Take `getMockImplementation()` before, change it, and put it back with `mockImplementation(original)` in `afterEach` (`mockRestore` would wipe it).
- Do not `await fireEvent.press` on a handler you want to hold open (it waits for it, then "overlapping act()" breaks the next tests). Test order of events with a slow fake, or call the handler twice in one `act` with `tapOf` from `src/test-tap.ts` for double-tap cases.
- A conditional write (`.update(...).eq('status', shown).select()`) that matches no row is NOT an error: it answers `[]`. Treat that as "the order moved on" (stale), reload and tell the seller. `changeOrder` in `src/data/seller-orders.ts` is the pattern.
- In a trigger, the `seller_note` check must come BEFORE the early exit `if new.status = old.status`, otherwise a note-only change or a buyer's cancel skips it. `db-parity.test.ts` checks the order; strip SQL comments before searching a function body for words such as `security definer`.
- A unique index (`products_farm_photo_uniq`) gives error 23505 on insert. In `saveProduct` that means "this product exists": read the row by its picture, edit it, never delete its picture. Create one `client.from('products')` builder per write (the test fake records one call per builder).
- `npm run e2e` and `npm run e2e:seller` rewrite tracked screenshots in `docs/evidence/` with pixel noise. Commit only the ones whose screen really changed; `git checkout --` the rest.
- In markdown, write paths with `__tests__` inside backticks, otherwise prettier turns them into bold (`**tests**`).
- `npx supabase db query --remote` in an agent run refuses even a SELECT without `--read-only`; a write needs `--yes` and Stefan's OK for that exact step. `migration list --remote` is read-only and shows which migrations are on the real project.
- When a manual check by Stefan is written down, copy only what he said (where he ran it, what he did NOT check). Adding detail ("a picture from the computer") that he did not say made rows 7 and 7a over-claim and had to be corrected.
- A change that makes `orders` newer than a read in flight (a placed or cancelled order) bumps `changes` before the write and again when it settles, and the open-screen load in `store.tsx` also checks `changes`; otherwise a slower read brings the old status back. Test it with a held read that carries the old rows (a fake that reads the table only after the gate passes proves nothing).
- A buyer's write on `orders` is `update({ status }).eq('id', id).eq('status', 'pending')`: no row matched is `[]`, not an error (see `cancelOrder` in `src/data/orders.ts`). The store keeps one cancel per order in flight, so two quick taps share one write.
- Database limits live twice: `src/data/limits.ts` and the migration (db-parity.test.ts compares them). Picture links must start with `public.farm_images_base()` (the real project's address), so SQL fixtures build links with it.
- In web e2e the other tabs stay visible to Playwright (`filter({ visible: true })` counts them too): to assert what one tab shows, check which element is on top (`elementFromPoint`, see smoke.cjs).
