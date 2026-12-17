# AgriQuest — Files Changed (Performance Mission)

**Date:** 2026-12-17
The workspace is **not a git repository**, so this list is maintained manually from the work performed.
"Created" = did not exist before this mission; "Modified" = pre-existing and changed; "Inspected, unchanged" = reviewed
and left as-is (or deliberately untouched).

---

## Created

### Database migrations
| File | Purpose |
|---|---|
| `supabase/migrations/035_leaderboard_cache.sql` | Leaderboard snapshot cache tables + `refresh_leaderboard_cache()`, `_leaderboard_live()`, rewritten cached `leaderboard()`; privileges/RLS; initial refresh |
| `supabase/migrations/036_query_optimization.sql` | 9 indexes, `_award_badges`, `badge_status`, `path_map`, `paths_overview` rewrites, `analyze` |

### Database test harness (`tests/db/`)
| File | Purpose |
|---|---|
| `tests/db/harness.mjs` | PGlite bootstrap emulating Supabase (auth schema/users, `auth.uid()`, anon/authenticated/service_role, default privileges), applies migrations |
| `tests/db/fixture.mjs` | Deterministic seed data for equivalence/behaviour tests |
| `tests/db/smoke.mjs` | Applies all migrations from scratch (after cleanup: `000` baseline + 035 + 036) and prints table/function counts |
| `tests/db/upgrade.test.mjs` | Boots at the squashed 001–034 baseline, seeds, applies 035+036 in place, runs 19 equivalence/cache/grant/idempotency/e2e checks |

### Unit tests (`tests/unit/`)
| File | Purpose |
|---|---|
| `tests/unit/setup.js` | Vitest setup: jest-dom matchers, Testing Library cleanup |
| `tests/unit/dataCache.test.js` | 7 tests for TTL cache, in-flight dedupe, error handling, force, invalidation, cap |
| `tests/unit/queries.test.js` | 5 tests for cached query helpers and keys |
| `tests/unit/leaderboard.test.jsx` | 6 tests for Leaderboard rendering, RTL markup, period switching RPC args |
| `tests/unit/authContext.test.jsx` | 7 tests for AuthContext dedupe, retries, stale guard, timezone, signOut |
| `tests/unit/uploadFunction.test.js` | 8 tests for `functions/api/upload.js` authorization, scoping, limits |

### Load testing (`load-tests/`)
| File | Purpose |
|---|---|
| `load-tests/README.md` | Quick reference for the k6 suite, env vars, runbook, safety notes |
| `load-tests/config.js` | Targets, thresholds (`abortOnFail`), progressive stages 10→1000, env parsing |
| `load-tests/lib/client.js` | k6 HTTP helpers (REST/RPC/page/asset/GoTrue/batch, checks, think time) |
| `load-tests/lib/auth.js` | Synthetic-user password/refresh session cache per VU, config guards |
| `load-tests/lib/discover.js` | `setup()` discovery of published room/tasks/path |
| `load-tests/lib/journeys.js` | Shared journey steps + weighted mixed journey |
| `load-tests/01-page-delivery.js` | Flow 01 — page shell, hashed assets, SPA fallback, cache/security headers |
| `load-tests/02-anon-reading.js` | Flow 02 — anonymous catalogue + RPC reads |
| `load-tests/03-auth.js` | Flow 03 — token grant/refresh + `/auth/v1/user` |
| `load-tests/04-profile.js` | Flow 04 — profile, public profile, follows, badges |
| `load-tests/05-paths-modules.js` | Flow 05 — paths/modules catalogue + `paths_overview`/`path_map` |
| `load-tests/06-tasks-questions.js` | Flow 06 — room + embedded tasks + questions + learner status |
| `load-tests/07-leaderboard.js` | Flow 07 — leaderboard periods/limits, anon + signed-in |
| `load-tests/08-progress.js` | Flow 08 — dashboard learner reads |
| `load-tests/09-submissions.js` | Flow 09 — staging-only join/submit, anon rejection, no duplicate points |
| `load-tests/10-mixed-journey.js` | Flow 10 — mixed realistic journey for progressive load |
| `load-tests/smoke.js` | 2 VU / 30 s sanity smoke |
| `load-tests/run-progressive.mjs` | Node runner: 10→50→100→200→500→1000 VU steps, stops on first threshold failure, writes summary JSON; `--dry-run` |
| `load-tests/setup-users.mjs` | Node Admin API script to create/delete synthetic users (service_role from env only) |
| `load-tests/sql/write_test_seed.sql` | Staging-only synthetic room/tasks/answers seed (idempotent) |
| `load-tests/sql/verify_no_duplicate_scoring.sql` | Post-run verification queries (duplicate scoring, XP, cache drift, grants) |
| `load-tests/sql/write_test_teardown.sql` | Removes synthetic write-flow data |

### Application source
| File | Purpose |
|---|---|
| `src/lib/dataCache.js` | In-memory TTL cache with in-flight dedupe, prefix invalidation, 200-entry cap, stats |
| `src/lib/queries.js` | Cached query helpers + `ROOM_CATALOG_COLS`, TTL constants, leaderboard keying/invalidation |

### Delivery / tooling / config
| File | Purpose |
|---|---|
| `public/_headers` | Cloudflare Pages cache + security headers |
| `eslint.config.js` | ESLint 9 flat config (browser, node, k6 globals, react-hooks classic rules, ignores) |
| `tsconfig.json` | `tsc` syntax/import gate (`allowJs`, `checkJs:false`, `noEmit`) |
| `vitest.config.js` | Vitest jsdom config for `tests/unit` |
| `.prettierrc.json` | Prettier formatting config |
| `.prettierignore` | Prettier ignores |

### Reports (`docs/`)
| File | Purpose |
|---|---|
| `docs/PERFORMANCE_REPORT.md` | Master audit, implementation, load-test, scalability, security and dependency report |
| `docs/SECURITY_RLS_VERIFICATION.md` | Security/RLS verification with PGlite + live probe evidence |
| `docs/SCALABILITY_READINESS.md` | Scalability model, readiness matrix, monitoring, future levers |
| `docs/LOAD_TESTING.md` | Load-test runbook, measured results, k6 catalogue, honest status |
| `docs/DEPENDENCY_INVENTORY.md` | Dependency versions, audit, outdated decisions |
| `docs/MANUAL_ACTIONS.md` | Steps only an operator with dashboard/DB/k6 access can perform |
| `docs/FILES_CHANGED.md` | This list |

---

## Modified

### Frontend source
| File | Change |
|---|---|
| `src/context/AuthContext.jsx` | Single profile fetch per uid (seq guard + uidRef dedupe), deferred auth callback, retry/timezone preserved, `clearCache()` on signOut, `refreshProfile` via uidRef |
| `src/lib/certSettings.js` | Uses shared `dataCache` with 60 s TTL; `resetCertSettingsCache` clears it; instant `last` value preserved |
| `src/pages/Room.jsx` | Room + embedded tasks in one query, remaining reads in one parallel batch, explicit columns, `loadSeq` stale guard, leaderboard invalidation after scoring, drag listener cleanup (`pointercancel` + unmount) |
| `src/pages/Dashboard.jsx` | Uses cached `getLevels/getPublishedPaths/getRoomsCatalog/getLeaderboard`; uncached learner reads kept fresh in parallel; `tabFromUrl` in `useCallback`; alive guard |
| `src/pages/Leaderboard.jsx` | Uses cached `getLevels`/`getLeaderboard` keyed by user; lazy/async avatars; **UI/classes/markup unchanged** |
| `src/pages/Paths.jsx` | Uses cached roadmap/domains/specializations; fresh `paths_overview`; alive guard |
| `src/pages/Modules.jsx` | Uses cached module paths/modules/rooms; fresh `room_joins`; alive guard |
| `src/pages/PathDetail.jsx` | `path_map` and `my_certificates` started in parallel |
| `src/pages/Profile.jsx` | Uses cached `getLevels`; lazy/async avatar |
| `src/pages/Landing.jsx` | Uses cached `getRoomsCatalog`; alive guard |
| `src/pages/admin/Crud.jsx` | `filter` prop held in a ref, effect deps include `select` (no eslint-disable) |
| `src/components/Layout.jsx` | Uses cached `getLevels`, `uid` deps, alive flags, lazy/async avatar |
| `src/components/Social.jsx` | `Avatar` lazy/async; `FollowBox` stale-response guard and `uid` deps |
| `src/components/ui.jsx` | `Avatar`/`Thumb` lazy + async decoding attributes |

### Delivery / tooling / config
| File | Change |
|---|---|
| `index.html` | Google Fonts CSS loaded non-blocking (preload + `media="print" onload` + `<noscript>` fallback); `display=swap` URL unchanged; RTL/theme script untouched |
| `vite.config.js` | Function config; `rollup-plugin-visualizer` only in `--mode analyze` → `artifacts/bundle-stats.html`; existing manualChunks preserved |
| `package.json` | Scripts (`lint`, `typecheck`, `test`, `test:watch`, `test:db`, `test:all`, `analyze`, `loadtest:k6` added; existing `dev/build/preview/cf:dev/loadtest/loadtest:supabase` kept), devDependencies for testing/lint/typecheck/PGlite/visualizer; pretty-printed |
| `package-lock.json` | Lockfile updated by `npm install` for the added devDependencies |
| `.gitignore` | Added `artifacts/`, `playwright-report/`, `test-results/`, `.wrangler/` (existing entries kept) |
| `README.md` | Appended Arabic sections: performance/testing/load-testing tooling, migrations 035/036, database validation, k6 suite reference |

### Build output (generated)
| Path | Note |
|---|---|
| `dist/` | Rebuilt by `npm run build`; includes `dist/_headers` and `dist/_redirects` (generated output, ignored by `.gitignore`) |

---

## Inspected, unchanged (deliberately)

| File / area | Why untouched |
|---|---|
| `functions/api/upload.js` | Audited: avatar pruning is already scoped to `avatars/<uid>/`; folder/MIME/size checks adequate. Locked by 8 new unit tests |
| `functions/verify/[code].js` | Audited: code format validation, HTML escaping, safe fallback; no change needed |
| `public/_redirects` | Already correct SPA rewrite |
| `scripts/loadtest.mjs` | Pre-existing Node load generator; executed as-is |
| `artifacts/*` | Evidence outputs (build log, bundle treemap, load-test JSON, live probe JSON, DB test log, audit/outdated logs). `artifacts/` is git-ignored; temporary probe/check scripts were deleted after use |

> **Updated by the cleanup campaign (same day):** migrations `001`–`034` were then squashed into
> `supabase/migrations/000_baseline_001_034.sql` (verbatim content, originals removed); the stray files
> `src/__engtest2.jsx`, `engtest2.html` and `supabase/reset_now.sql` were deleted; the mobile Leaderboard CSS was
> adjusted. See the cleanup section at the end of this file for the authoritative list.

---

## Not changed in production (nothing was deployed or applied)

| Action | State |
|---|---|
| Migrations 035 / 036 applied to production Supabase | **No** — pending manual SQL Editor execution (`MANUAL_ACTIONS.md` §A) |
| Frontend deployed to Cloudflare Pages | **No** — pending operator deploy (`MANUAL_ACTIONS.md` §B) |
| k6 scenarios executed | **No** — k6 binary unavailable here (`MANUAL_ACTIONS.md` §C) |
| Production data writes / destructive SQL | **None** |
| Secrets added or exposed | **None** (only anon/publishable key read from `.env`; never printed) |

---

# Cleanup campaign + mobile Leaderboard fix (2026-12-17, same day)

## Removed (dead files / dead code / unused dependencies)
| Item | Reason |
|---|---|
| `src/__engtest2.jsx`, `engtest2.html` | Stray manual test page, never imported by app/router/build |
| `supabase/reset_now.sql` | Destructive data-reset script; not safe to keep in the repo (was never run) |
| `supabase/migrations/001_*.sql` … `034_*.sql` (34 files) | Already applied; squashed verbatim into `000_baseline_001_034.sql` (originals backed up outside the repo during the work, then removed) |
| `dataCache.js`: `hasFreshCache`, `getCacheStats`, `resetCacheStats` + internal counters | Diagnostic-only exports with no production caller (tests rewritten to assert behaviour through loader call counts) |
| Unused exports → now module-private: `diffLabel` (LearnCards), `Avatar` (Social), `blankQuestion` (QuestionsEditor), `useModulesData` (Modules), `ROOM_CATALOG_COLS` → `const` (queries) | No other module imports them |
| `@playwright/test`, `eslint-plugin-react-refresh` devDependencies + plugin registration in `eslint.config.js` | No Playwright specs exist; the react-refresh rule was disabled (`off`), so the plugin only slowed lint |

## Added / changed
| File | Change |
|---|---|
| `supabase/migrations/000_baseline_001_034.sql` | New consolidated baseline: verbatim concatenation of 001–034 in order, with header explaining it is for fresh databases only and a `-- @test-harness-content-fixture` marker before 023 where the PGlite harness injects its tiny fixture rows |
| `tests/db/harness.mjs` | Injects `CONTENT_FIXTURE` at the marker inside the baseline instead of via a `beforeFile['023_…']` hook; `createAppDb()` simplified |
| `tests/db/upgrade.test.mjs` | Asserts the single squashed baseline file before applying 035+036 in place (all 19 checks unchanged) |
| `src/styles.css` | Mobile Leaderboard: `.ldr-card{min-width:0}` on ≤900px; phones (≤640px) force single-column full-width (`width:100%;max-width:100%;min-width:0`), `viewport-fit`-aware bottom clearance `.ldr-page{padding-bottom:calc(36px + env(safe-area-inset-bottom))}` (28px on tablets), lone-card span reset |
| `index.html` | `viewport-fit=cover` so `env(safe-area-inset-bottom)` actually clears the fixed tab bar / home indicator on notched phones |
| `tests/unit/leaderboardLayout.test.js` | New CSS regression guard (4 tests): single-column phones, row cards, bottom-tab-bar clearance, tablet lone-card span |
| `tests/unit/dataCache.test.js` | Rewritten without the removed diagnostic exports; adds a 200-entry cap eviction test (7 tests) |
| `tests/unit/authContext.test.jsx` | Sign-out cache-clear assertion now proves it through loader call counts instead of `hasFreshCache` |
| `src/lib/dataCache.js`, `src/lib/queries.js`, `src/components/LearnCards.jsx`, `src/components/Social.jsx`, `src/pages/Modules.jsx`, `src/pages/admin/QuestionsEditor.jsx` | Removed stats/diagnostic code and un-exported module-private helpers |
| `eslint.config.js`, `package.json`, `package-lock.json` | Removed unused Playwright and eslint-plugin-react-refresh entries |

## Validation after cleanup
- `npm run lint` — exit 0, 0 errors / 0 warnings
- `npm run typecheck` — exit 0
- `npm run test` — 37/37 unit tests pass (6 files)
- `npm run test:db` — 3 migration files apply from scratch (28 tables, 36 functions); 19/19 upgrade/equivalence/cache checks pass
- `npm run build` — succeeds (dist/_headers + dist/_redirects present)
