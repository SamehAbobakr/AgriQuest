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
| `tests/db/smoke.mjs` | Applies all 36 migrations from scratch and prints table/function counts |
| `tests/db/upgrade.test.mjs` | Boots at 034, seeds, applies 035+036 in place, runs 19 equivalence/cache/grant/idempotency/e2e checks |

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
| `supabase/migrations/001`–`034` | Already-applied migrations must not be edited; 035/036 are new files |
| `functions/api/upload.js` | Audited: avatar pruning is already scoped to `avatars/<uid>/`; folder/MIME/size checks adequate. Locked by 8 new unit tests |
| `functions/verify/[code].js` | Audited: code format validation, HTML escaping, safe fallback; no change needed |
| `public/_redirects` | Already correct SPA rewrite |
| `src/styles.css`, design system | No visual redesign; Leaderboard mobile card fix from earlier work preserved |
| `scripts/loadtest.mjs` | Pre-existing Node load generator; executed as-is |
| `src/__engtest2.jsx`, `engtest2.html` | Pre-existing manual test files, not imported by the app/build; left untouched (recommended for removal in `MANUAL_ACTIONS.md` §D.7) |
| `supabase/reset_now.sql` | Pre-existing destructive reset script; **not run**, left untouched (recommended for removal) |
| `artifacts/*` | Evidence outputs (build log, bundle treemap, load-test JSON, live probe JSON, DB test log, audit/outdated logs). `artifacts/` is git-ignored; temporary probe/check scripts were deleted after use |

---

## Not changed in production (nothing was deployed or applied)

| Action | State |
|---|---|
| Migrations 035 / 036 applied to production Supabase | **No** — pending manual SQL Editor execution (`MANUAL_ACTIONS.md` §A) |
| Frontend deployed to Cloudflare Pages | **No** — pending operator deploy (`MANUAL_ACTIONS.md` §B) |
| k6 scenarios executed | **No** — k6 binary unavailable here (`MANUAL_ACTIONS.md` §C) |
| Production data writes / destructive SQL | **None** |
| Secrets added or exposed | **None** (only anon/publishable key read from `.env`; never printed) |
