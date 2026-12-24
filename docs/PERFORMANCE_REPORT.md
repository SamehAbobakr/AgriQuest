# AgriQuest — Autonomous Performance Engineering Report

**Date:** 2026-12-17
**Stack:** React 18 + Vite 6 (Cloudflare Pages, Pages Functions, R2) · Supabase Postgres + PostgREST + GoTrue (RLS)
**Scope:** Audit → caching/backend optimization → k6 load-test suite → scalability readiness. No hosting purchase, no platform migration, no paid plan, no production SQL executed, no deploy.

> **Status honesty:** all code, migrations, tests and load-test scripts are delivered and validated locally.
> Migrations 035/036 (now the first sections of `supabase/migrations/035_057_consolidated.sql`) were **not applied** at report time to the production Supabase project (no DB credentials/access in this
> environment). k6 is **not installed** here, so the k6 suite is authored, linted, syntax-checked and its runner
> is dry-run tested, but the k6 scenarios have **not been executed**. Everything claimed as measured below comes
> from local runs or low-volume read-only probes against production; evidence files are in `artifacts/`.

---

## 1. Executive summary

| Area | Before | After (delivered) |
|------|--------|-------------------|
| Leaderboard RPC | Re-aggregated the entire `score_ledger` (3 window functions + profile join + room_joins count per call) for every request | 30 s snapshot cache (`leaderboard_cache` + `leaderboard_cache_meta`, diff-based refresh under advisory lock, live fallback, identical JSON/ranking/grants) — **migration 035** |
| Read RPCs (`path_map`, `paths_overview`, `badge_status`) | Correlated subqueries per room, duplicate `_missing_prereqs()` calls, `_badge_value()` re-queried per badge | Set-based / single-pass rewrites with identical outputs — **migration 036** |
| Write path (`_award_badges`) | Evaluated every badge (and every metric query) on each submission | Evaluates only active, not-yet-earned badges — **migration 036** |
| Missing FK indexes | 9 FK/access paths without indexes | 9 new indexes incl. covering `score_ledger(created_at,user_id) INCLUDE (points)` — **migration 036** |
| Frontend data fetching | Dashboard: 10 Supabase requests on every visit incl. static levels/paths/rooms/leaderboard; Leaderboard: 2 requests per visit/period; Room: 4 sequential waves; PathDetail: 2 sequential requests | In-memory TTL cache + in-flight de-duplication (`dataCache.js`, `queries.js`); Dashboard drops to 6 learner requests + cached references; Leaderboard switches periods/returns within TTL with 0 requests; Room loads in 2 round trips (room+tasks embed, then one parallel batch); PathDetail runs both RPCs in parallel |
| Auth init | Duplicate profile fetch (getSession + onAuthStateChange) and out-of-order response risk | Single fetch per user, sequence guard against stale responses, deferred auth callback, retry + timezone logic preserved |
| Assets & delivery | No `_headers` (no immutable caching / security headers); Google Fonts stylesheet render-blocking; no bundle analyzer | `public/_headers` (immutable hashed assets, revalidating HTML, nosniff/referrer/frame/permissions headers); non-blocking font load with `display=swap` and `<noscript>` fallback; `npm run analyze` |
| Load testing | One zero-dependency arrival-rate script | + 10-flow k6 suite (anon, auth, profile, catalog, tasks/questions, leaderboard, progress, submissions, page delivery, mixed), progressive 10→1000 VU runner that stops at first failed threshold, SQL seed/verify/teardown for the write flow, synthetic-user setup script |
| Tests & tooling | No test/lint/typecheck scripts | Vitest + Testing Library (37 unit tests after the cleanup campaign), PGlite DB upgrade/equivalence suite (19 checks; migration files have since been consolidated into `000_baseline_001_034.sql` + `035_057_consolidated.sql` + 058?066), ESLint flat config (0 problems), Prettier config, `tsc` syntax/module check, npm audit 0 vulnerabilities |

Local evidence highlights:

* `npm run test` — **37/37** unit tests pass (cache, queries, leaderboard UI/RTL markup, leaderboard mobile CSS guard, AuthContext, upload function).
* `npm run test:db` — all migrations apply cleanly (at report time 3 files, now consolidated into `000_baseline_001_034.sql` + `035_057_consolidated.sql` + 058–066); **19/19** behavioural checks pass (pre-034 baseline → 035+036 in place).
* `npm run build` — succeeds; `npm run lint` — 0 errors, 0 warnings; `npm run typecheck` — exit 0; `npm audit` — 0 vulnerabilities.
* `node scripts/loadtest.mjs --url http://localhost:4173 --rps 1000 --duration 5` — **5000/5000 OK, p95 7.7 ms, p99 13.2 ms, PASS** (earlier baseline run this mission: p95 10.4 ms / p99 79.3 ms).
* Live read-only probe (8 sequential anon `leaderboard` calls): **8/8 HTTP 200**, min 176 / median 186 / p95 197 / max 197 ms. The live project currently has 3 ranked rows, so PostgREST/network latency dominates today; the cache win grows with ledger size.

Deliverables:

* [SECURITY_RLS_VERIFICATION.md](./SECURITY_RLS_VERIFICATION.md)
* [SCALABILITY_READINESS.md](./SCALABILITY_READINESS.md)
* [LOAD_TESTING.md](./LOAD_TESTING.md)
* [DEPENDENCY_INVENTORY.md](./DEPENDENCY_INVENTORY.md)
* [MANUAL_ACTIONS.md](./MANUAL_ACTIONS.md)

---

## 2. Method, constraints and what could not be done

| Constraint | Consequence |
|---|---|
| No direct Postgres / Supabase CLI / Docker / `psql` and only the publishable anon key in `.env` | 035/036 were validated in-process with PGlite (real Postgres SQL/PL/pgSQL, Supabase-like roles/auth schema/default privileges). They must be applied through the Supabase SQL Editor (see `MANUAL_ACTIONS.md`). No production SQL was run. |
| No k6 binary installed | Suite authored + `node --check` + ESLint + runner dry-run. Results must be produced by the operator. |
| Write load tests against production are forbidden | Flow 09 and SQL seed/verify/teardown are gated on `WRITE_TESTS=true` and staging data. |
| No production deploy | `public/_headers` and the `index.html` font change take effect at the next Cloudflare Pages build. |
| Repository is not a git repo | No history/undo. Pre-existing stray files (`engtest2.html`, `src/__engtest2.jsx`, `supabase/reset_now.sql` — a destructive data-reset script) were inspected and then **removed in the cleanup campaign**, which also squashed migrations 001–034 into `000_baseline_001_034.sql` and fixed the mobile Leaderboard layout. |
| Preserve Arabic RTL UI, design system and business logic | No redesign; CSS changed only for the mobile Leaderboard fix; Leaderboard markup/classes unchanged; all RPC outputs proven equivalent to pre-035/036 implementations. |

Validation commands run after the final change:

```
npm install            # devDependencies added (see dependency inventory); warnings: esbuild postinstall not covered by allowScripts (build works)
npm run build          # ✓ built; dist/_headers and dist/_redirects present
npm run lint           # eslint . → 0 problems
npm run typecheck      # tsc -p tsconfig.json (allowJs, checkJs:false) → exit 0
npm run test           # vitest run → 6 files, 37 tests passed (after cleanup)
npm run test:db        # smoke + upgrade.test.mjs → 19/19 checks passed
npm audit              # found 0 vulnerabilities
node --check functions/api/upload.js "functions/verify/[code].js"   # parse OK
```

---

## 3. Phase 1 — Audit findings

### 3.1 Database / RPC

| # | Finding | Impact | Resolution |
|---|---------|--------|------------|
| DB-1 | `leaderboard(period, limit)` aggregated the full `score_ledger` with three window functions, joins and a correlated `room_joins` count on **every** call (called on page load, on period switch, and by Dashboard) | Linear in ledger size per request; the likely first bottleneck at scale. Live sample today: median 186 ms / p95 197 ms for only 3 rows (dominated by network/PostgREST), growth will be linear in rows | **035**: snapshot cache with 30 s TTL, diff-based refresh (`ON CONFLICT … WHERE row IS DISTINCT FROM excluded`), all three periods in one transaction under `pg_try_advisory_xact_lock(7420035001)`, stale-serve behaviour, live fallback (`_leaderboard_live`) when the cache meta is empty, same JSON keys/order/limits/grants |
| DB-2 | `path_map(slug)` ran per-room correlated subqueries for task counts, points, done count, prereq array, `_missing_prereqs()` twice per room, and module lookup | O(rooms²)-ish work per path view; duplicated prereq logic | **036**: single set-based CTE aggregation; deterministic `order by pr.id` for prereq arrays |
| DB-3 | `paths_overview()` used per-room `EXISTS` / scalar subqueries | Repeated scans of `room_joins` / `rooms` per path | **036**: one grouped pass over rooms + joins and one over modules |
| DB-4 | `badge_status(p_user)` called `_badge_value()` per badge (up to 11+ separate metric queries) | Each badge re-scans joins/completions/ledger | **036**: metric values computed once in a CTE, `_streak` via lateral; inactive badges skipped |
| DB-5 | `_award_badges(uid)` evaluated every badge (including already earned) on every join/submit | Write-path overhead grows with badge count | **036**: only active badges not yet awarded for the learner (alias `bd` avoids PL/pgSQL variable/alias ambiguity); returned "new badges" list identical |
| DB-6 | No index on several FKs/unindexed access paths: `tasks.room_id`, `rooms.path_id`, `room_joins.room_id`, `saved_rooms.room_id`, `task_completions.task_id`, `room_prereqs.requires_room_id`, `question_completions.question_id`, `user_badges.badge_id`; `score_ledger(created_at,user_id)` not covering `points` | Sequential scans on RLS checks, cascades, embeds and leaderboard refresh | **036**: 9 new indexes (`rooms_path_position_idx`, `tasks_room_position_idx`, `task_completions_task_idx`, `room_joins_room_idx (room_id) INCLUDE (user_id, completed_at)`, `saved_rooms_room_idx`, `room_prereqs_requires_idx`, `question_completions_question_idx`, `user_badges_badge_idx`, `score_ledger_created_user_points_idx (created_at,user_id) INCLUDE (points)`) + `analyze` |
| DB-7 | Privilege shape pre-035 | Potentially accidental future grants | Verified and re-asserted: public RPCs keep `anon, authenticated`; `_leaderboard_live`, `refresh_leaderboard_cache`, `_award_badges` revoked from `public/anon/authenticated`; `refresh_leaderboard_cache` granted to `service_role` when the role exists; cache tables RLS on with **no policies** and **no grants** |

### 3.2 Frontend

| # | Finding | Impact | Resolution |
|---|---------|--------|------------|
| FE-1 | `AuthContext` loaded the profile from both `getSession()` and `onAuthStateChange` (INITIAL_SESSION), and a slow earlier response could overwrite a newer session | Duplicate query per page load, race on account switch | Single fetch per user id (`uidRef` dedupe), monotonic `seq` guard, auth callback deferred out of the Supabase lock (existing behaviour kept), 800 ms retry + `set_timezone` preserved, `clearCache()` on sign-out |
| FE-2 | Dashboard fired 10 Supabase requests on every mount/visit (levels, published paths, published rooms, leaderboard, `paths_overview`, joins, saved, calendar, badges, certs) and then `path_map` for the current path | 11 requests per dashboard visit; 4 of them are visitor-independent reference data; each tab switch back refetched everything | `getLevels`, `getPublishedPaths`, `getRoomsCatalog`, `getLeaderboard` served from the TTL cache; learner-specific reads stay uncached and parallel; effect keyed on `user?.id` |
| FE-3 | Leaderboard refetched `levels` and `leaderboard(period, 50)` on every mount and on every period switch | Repeated load on the heaviest RPC with no client reuse | `getLevels()` cached; `getLeaderboard(period, 50, userId)` cached for 10 s keyed by caller (because the response includes the caller's `me` row) and invalidated after a scored submit; on error nothing is cached |
| FE-4 | Room page load waterfall: room (with `select('*')`) → `room_status` → 4 parallel queries → questions + completions → `my_answers` → dynamic Lab import; `room_joins` used `select('*')`; every submit re-ran the whole `load()` plus `refreshProfile()` | 8+ sequential round trips on open; heavy payloads | Room + embedded `tasks(...)` in one request, then one parallel batch (`room_status`, joins, completions, saved, questions, question completions, `my_answers`); stale-response guard `loadSeq`; explicit column lists; cache invalidation after scoring; drag listeners cleaned up on pointerup/pointercancel/unmount |
| FE-5 | PathDetail ran `my_certificates` only after `path_map` resolved | Extra sequential round trip for signed-in users | Both RPCs start in parallel via `Promise.all` |
| FE-6 | Static reference reads (`levels`, `paths`, `domains`, `specializations`, `modules`, `rooms`, `certificate_settings`) were fetched with raw `supabase.from(...)` in 7 files | Same data re-requested across pages and after StrictMode double-mount | Shared cached query helpers (`src/lib/queries.js`) with TTLs: static 5 min, content 60 s, leaderboard 10 s; in-flight de-duplication; `alive` flags added in effects |
| FE-7 | `certSettings.js` cached forever with no TTL / in-flight dedupe | Stale admin design until reload; duplicate fetch on parallel mounts | Reuses `dataCache` with 60 s TTL; `resetCertSettingsCache()` preserved |
| FE-8 | Several effects lacked cleanup/alive guards (`Landing`, `Dashboard`, `Paths`, `Modules`, `Profile`, `Layout`, `Social.FollowBox`, `Room` drag) | State updates after unmount, listener leaks | Guards added; `Crud.load` no longer re-fetches in a loop and uses a ref for the inline `filter` prop |
| FE-9 | Images mostly lacked `decoding="async"`; `Thumb` had lazy loading only | Main-thread image decode jank | `loading="lazy" decoding="async"` on `Thumb`, `Avatar`, Leaderboard avatars, Profile/Layout avatars |
| FE-10 | `index.html` loaded Google Fonts CSS as a render-blocking stylesheet from a third-party origin | Delays first paint/FCP on slow networks | `preload as=style` + `media="print" onload="this.media='all'"` + `<noscript>` fallback; URL already has `display=swap`; same fonts/families |

### 3.3 Delivery / platform

| # | Finding | Impact | Resolution |
|---|---------|--------|------------|
| PL-1 | No `public/_headers` | Hashed `/assets/*` had no long-lived immutable cache; no baseline security headers | `public/_headers`: `/*` nosniff / referrer / frame / permissions policy; `/assets/*` `public, max-age=31536000, immutable`; `/labs/*` 7 days + SWR; images 1 day; `/` and `/index.html` `max-age=0, must-revalidate` |
| PL-2 | No visibility into bundle composition | Hard to catch regressions | `rollup-plugin-visualizer` only in `--mode analyze` (`npm run analyze` → `artifacts/bundle-stats.html`); normal builds unaffected |
| PL-3 | No lint / typecheck / test scripts | No regression safety net | ESLint 9 flat config + Prettier config + `tsconfig.json` + Vitest config + npm scripts (`lint`, `typecheck`, `test`, `test:db`, `test:all`, `analyze`, `loadtest:k6`) |
| PL-4 | `functions/api/upload.js` review (prompted by a suspected global avatar cleanup) | — | Current code already namespaces keys as `avatars/<uid>/<uuid>.<ext>` and prunes with `list({ prefix: 'avatars/<uid>/' })` keeping the newest 3. Verified by new unit tests (incl. folder traversal attempts mapping to `misc/`, admin gate, MIME/size limits). **No code change was needed.** |

### 3.4 Bundle snapshot (post-change, `artifacts/build-after.txt`)

| Chunk | Raw | gzip |
|-------|-----|------|
| `vendor-supabase` | 232.04 kB | 60.58 kB |
| `vendor-react` | 183.46 kB | 60.38 kB |
| `index-*.css` | 106.36 kB | 22.04 kB |
| `Admin` (lazy) | 55.22 kB | 16.94 kB |
| `Lab` (lazy) | 52.05 kB | 15.48 kB |
| `index-*.js` | 39.32 kB | 13.32 kB |
| `vendor-icons` | 39.14 kB | 8.27 kB |
| `browser` (QR, lazy via index? see note) | 25.78 kB | 10.14 kB |
| `Room` (lazy) | 22.07 kB | 7.32 kB |
| `Dashboard` (lazy) | 21.66 kB | 6.80 kB |
| `Profile` / `PathDetail` / `certSvg` / `Auth` / others (lazy) | ≤17.1 kB each | ≤6.2 kB each |
| `index.html` | 1.28 kB | 0.68 kB |

Critical-path gzip transfer for the shell (HTML + CSS + index JS + vendor-react + vendor-supabase + vendor-icons) ≈ **163 kB**. Chunk split is unchanged from the start-of-mission build (vendor 232/183 kB, Admin 55 kB, Lab 52 kB, CSS 106 kB); the wins here are fewer Supabase requests, non-blocking fonts, caching headers and lazy route payloads kept intact. Full treemap: `artifacts/bundle-stats.html`.

---

## 4. Phase 2 — Implemented optimizations

### 4.1 Migration 035 — section `035_leaderboard_cache.sql` in `supabase/migrations/035_057_consolidated.sql`

* New tables `leaderboard_cache(period, user_id, rnk, pts, chg, username, avatar_url, level, rooms, pk(period,user_id))` and `leaderboard_cache_meta(period, refreshed_at)`, index `(period, rnk, username)`.
* Both tables: RLS enabled, **no policies**, `revoke all … from public, anon, authenticated`.
* `refresh_leaderboard_cache()` (SECURITY DEFINER, `set search_path = public`, advisory xact lock `7420035001`, returns `{refreshed:true, rows, changed, refreshed_at}` or `{refreshed:false, reason:"busy"}`):
  upserts only changed rows (`WHERE row IS DISTINCT FROM excluded`), deletes rows for users no longer ranked, computes weekly/monthly/overall in one transaction, updates `refreshed_at` in the same transaction. Execute granted to `service_role` only (when the role exists). The migration ends with `select refresh_leaderboard_cache();` to pre-populate during deployment.
* `_leaderboard_live(p_period, p_limit)` — verbatim pre-035 logic kept as a fallback when the cache meta row is absent; revoked from clients.
* `leaderboard(p_period, p_limit default 50)` — same signature, `bad period` error, `LEAST(GREATEST(p_limit,1),100)` (including null → 1, matching original `GREATEST/LEAST` semantics), same ordering (`rnk`, `username`), same row keys (`user_id, rnk, pts, chg, username, avatar_url, level, rooms`), same `me` out-of-limit behaviour, same tie-breaks (score desc, `last_at` asc, `user_id`), non-positive sums excluded, 24 h `chg`. Reads meta; refreshes if older than 30 s or missing; serves rows + `me` from the snapshot.

### 4.2 Migration 036 — section `036_query_optimization.sql` in `supabase/migrations/035_057_consolidated.sql`

Summarised in §3.1 (DB-2…DB-6). Safe to re-run (`create index if not exists`, `create or replace function`, idempotent rewrites); ends with `analyze;`.

### 4.3 Frontend caching layer

* `src/lib/dataCache.js` — in-memory only (dies with the tab; never `localStorage`/`sessionStorage`), max 200 entries (oldest evicted), single in-flight promise per key, only successful results cached (any `{ error }` result is returned but not stored), `force` option, `invalidateCache(prefix)`, `clearCache()`, diagnostics (`hasFreshCache`, `getCacheStats`, `resetCacheStats`).
* `src/lib/queries.js` — cached wrappers and TTLs: `TTL.STATIC = 5 min` (levels, domains, specializations), `TTL.CONTENT = 60 s` (published paths, roadmap paths, room catalogue, module catalogue, module rooms), `TTL.LEADERBOARD = 10 s` keyed `leaderboard:<userId|anon>:<period>:<limit>`; `invalidateLeaderboard()`.
* Only visitor-independent data and caller-keyed leaderboard rows are cached. Learner-specific data (`paths_overview`, `path_map`, `room_joins`, `saved_rooms`, `task_completions`, `question_completions`, `my_answers`, `activity_calendar`, `badge_status`, `my_certificates`, profile rows) is **never** cached. Sign-out calls `clearCache()`; a scored task/question/lab submission calls `invalidateLeaderboard()` before `load()` + `refreshProfile()` as before.
* `src/lib/certSettings.js` uses the same helper (60 s TTL) with its existing `force`/`reset` API.

### 4.4 Page-level changes

* `AuthContext.jsx` — see FE-1. `ready` still flips after the initial `getSession()`; error strings unchanged; `refreshProfile` re-fetches the current uid.
* `Leaderboard.jsx` — consumes `getLevels` / `getLeaderboard`; rendering, Arabic text, `.ldr-page` mobile card layout, podium/grid/line/me rows and period buttons unchanged.
* `Dashboard.jsx` — cached references + uncached learner reads; `tabFromUrl` wrapped in `useCallback` and added to the effect deps (no behaviour change).
* `Room.jsx` — embedded task list in the room query, single parallel batch for the remaining reads, `loadSeq` stale guard, drag cleanup (`pointercancel` + unmount), leaderboard invalidation on scoring. UI/render code otherwise untouched.
* `PathDetail.jsx` — `path_map` and `my_certificates` in parallel.
* `Landing.jsx`, `Paths.jsx`, `Modules.jsx`, `Profile.jsx`, `Layout.jsx` — cached reference queries, alive guards, lazy/async avatars.
* `Social.jsx` — `Avatar` lazy/async; `FollowBox` ignores stale responses and uses `uid` in deps; `Crud.jsx` uses a ref for `filter` and includes `select` in deps.

### 4.5 Delivery

* `public/_headers` as in PL-1. `dist/_headers` and `dist/_redirects` are both emitted by `npm run build`.
* `index.html` non-blocking fonts with RTL/theme script untouched.
* `vite.config.js`: visualizer plugin only for `mode === 'analyze'`; chunk logic unchanged (qrcode stays lazy).

### 4.6 Tooling & tests

* `eslint.config.js`: ESLint 9 flat config, `@eslint/js` recommended, browser+node globals, `react-hooks/rules-of-hooks: error`, `exhaustive-deps: warn` (v7's new React-Compiler rules deliberately not enabled for this React 18 codebase), k6 globals block for `load-tests/**`, ignores for build/test artifacts.
* `tsconfig.json`: `allowJs`, `checkJs: false`, `noEmit` — a practical syntax + import-resolution gate for a JS codebase.
* `vitest.config.js` + `tests/unit/setup.js`: jsdom + `@testing-library/jest-dom/vitest`, `cleanup` after each test.
* Unit tests (33):
  * `dataCache.test.js` (7) — TTL, concurrent de-dupe, errors not cached, force, prefix invalidation, cap 200.
  * `queries.test.js` (5) — levels shared cache, published filter, roadmap select shape, caller/period/limit leaderboard keys, invalidation.
  * `leaderboard.test.jsx` (6) — podium/grid/line/me rows, 8 cards, level names, up/down/— markers, `/u/` links, lazy image attrs, period switch RPC args, no duplicate `me`, empty state, error alert, loading state.
  * `authContext.test.jsx` (7) — single profile fetch under duplicate auth events, timezone RPC once/never, signed-out state, missing-row error + retry, signup-race retry recovery, stale response guard on user switch, refreshProfile + signOut cache clear.
  * `uploadFunction.test.js` (8) — 401 paths, avatar key prefix + scoped pruning (keeps newest 3), no delete for ≤3, admin gate, admin content upload, traversal → `misc/`, MIME/size limits (1 MB avatar vs 5 MB content).
* DB tests (Node + PGlite, `tests/db/`): `harness.mjs` (applies migrations with Supabase-like auth schema/users, `auth.uid()`, roles anon/authenticated/service_role, default privileges), `fixture.mjs` (deterministic users, paths/modules/rooms/prereqs/tasks/answers/joins/completions/ledger rows/activity days/badges), `smoke.mjs`, `upgrade.test.mjs` (boots at 034, seeds, captures outputs, applies 035+036 in place, compares).
* `upgrade.test.mjs` coverage: equivalence of `path_map`, `paths_overview`, `badge_status` (incl. `p_user`), `_award_badges`, `leaderboard` across periods/limits/callers; bad period; limit clamping incl. null → 1; cache lifecycle (stale-serve then refresh equals live, meta updated together, ties, deletions, empty-meta fallback, `chg`); new indexes exist; grants/RLS; idempotent re-apply; end-to-end join → submit_answer (repeat awards 0) → badge → leaderboard refresh with no duplicate points.

---

## 5. Phase 3 — Load testing & performance comparison

### 5.1 Measured locally (executed)

| Test | Command | Result |
|------|---------|--------|
| Static preview @1000 req/s (after optimization, current dist) | `node scripts/loadtest.mjs --url http://localhost:4173 --rps 1000 --duration 5 --concurrency 150 --warmup 1` | Offered/completed 1000.0 req/s, **5000/5000 OK**, avg 2.9 ms, p50 2.2 ms, p95 **7.7 ms**, p99 **13.2 ms**, max 34.6 ms — **PASS** (`artifacts/loadtest-preview.json`) |
| Same test earlier in the mission (baseline) | `--rps 1000 --duration 5` (prior run) | 5000/5000 OK, p95 10.4 ms, p99 79.3 ms — PASS |
| Live Supabase read-only baseline (anon, sequential 350 ms apart) | table GETs + RPCs | `levels` 199 ms, `rooms` 193 ms, roadmap `paths` 202 ms, `modules` 311 ms, `path_map` 225 ms, `paths_overview` 173 ms, `badge_status` 161 ms; `leaderboard` 8/8 200: min 176 / median 186 / p95 197 / max 197 ms (`artifacts/live-supabase-probe.json`) |

Interpretation: static hosting/CDN is not the bottleneck. Supabase REST/RPC latency has a ~150–200 ms floor from this vantage point for tiny payloads; the live leaderboard has only 3 ranked rows today, so 035's benefit is not visible in latency now but removes the per-request O(ledger) aggregation that grows with usage. Post-035/036 production numbers must be collected after applying the migrations (see `MANUAL_ACTIONS.md`).

### 5.2 Request-count comparison (analytical, from code)

| Page/action | Before | After (first visit) | After (repeat within TTL) |
|---|---|---|---|
| Dashboard mount | 10 Supabase requests + `path_map` = **11** | 4 cached references (levels, published paths, room catalogue, weekly leaderboard) + 6 uncached learner requests (`paths_overview`, `room_joins`, `saved_rooms`, `activity_calendar`, `badge_status`, `my_certificates`) + `path_map` = 11 on a cold cache | **7** requests: 6 learner requests + `path_map` (the 4 references are served from the TTL cache; learner data is never cached) |
| Leaderboard open + switch weekly→monthly→overall | 2 per mount (`levels` + `leaderboard`) + 1 per switch | 2 on a cold cache (or 1 if `levels` is already cached) | **0** new requests per switch within 10 s for a period already loaded; 1 request the first time each period is opened |
| Room open | ~8 queries in 4+ sequential waves, `rooms select *`, `room_joins select *` | 2 waves: (room + tasks embed) then 7 parallel queries with explicit columns | same (no caching of learner data) |
| PathDetail load | `path_map` then `my_certificates` (2 sequential) | 2 parallel | same |
| `/paths`, `/learn?tab=modules`, `/` | 4 + 1 + 2 raw queries per visit | reference queries cached 60 s–5 min; learner progress still fresh | 1 fresh progress RPC + cached references |

### 5.3 k6 suite (authored, not executed)

See [LOAD_TESTING.md](./LOAD_TESTING.md) for the full flow table, thresholds, environment variables, safety rules and runbook. Summary: 10 flows + `smoke.js` + `10-mixed-journey.js` with progressive stages 10→50→100→200→500→1000 VUs, `run-progressive.mjs` (stops at first threshold failure, writes `artifacts/loadtest/progressive-summary.json`), `setup-users.mjs` (Admin API synthetic users, `--delete`), and SQL `write_test_seed.sql` / `verify_no_duplicate_scoring.sql` / `write_test_teardown.sql`. The SQL scripts were executed against PGlite (seed creates 3 answerable tasks with answer `loadtest-answer`, idempotent re-run, verify SQL executes, teardown leaves 0 rooms/paths). The k6 JS was syntax-checked (`node --check`) and linted; **no k6 scenario results exist yet**.

---

## 6. Phase 4 — Scalability readiness (summary)

Full analysis in [SCALABILITY_READINESS.md](./SCALABILITY_READINESS.md). Headlines:

* **Ready now (after applying 035/036 + deploying `_headers`)**: leaderboard reads are O(top-N) from an indexed cache table with bounded refresh rate; read RPCs are set-based with supporting indexes; static delivery is CDN-cached with immutable hashed assets; the frontend does not hammer the backend on navigation.
* **Watch items / next steps**:
  1. Supabase connection limits and compute tier (Free/paid) — PostgREST pool size vs 1000 VUs; run the progressive k6 test to find the real ceiling; use Supabase's pooler (transaction mode, port 6543) for server-side connections if needed (the browser uses PostgREST over HTTPS and is unaffected).
  2. `leaderboard_cache` refresh cost at scale: refresh scans `score_ledger` at most every 30 s by one caller; with large ledgers, schedule `refresh_leaderboard_cache()` with `pg_cron` every 30–60 s and let `leaderboard()` read only the cache (the RPC already reuses a fresh snapshot). Optional index `score_ledger(created_at) INCLUDE (user_id, points)` tune after measuring.
  3. Rate limiting / abuse protection for GoTrue auth endpoints and write RPCs (Cloudflare WAF/rate limiting rules, Supabase Auth limits, optional CAPTCHA). Not configured here (needs dashboard access).
  4. Observability: enable Supabase logs/alerts and Cloudflare Analytics/Web Analytics; add a small uptime check; k6 results should be stored per run.
  5. Backups & maintenance: Supabase automated backups / PITR by plan, `ANALYZE`/autovacuum defaults, alert on DB size; keep the new cache tables in the same backup scope.
  6. R2/media: avatars are capped at 3 per user; old objects outside the per-user prefix (legacy) are not pruned automatically.
  7. Frontend: consider self-hosting fonts (removes third-party dependency, needs binary assets), route-level prefetch on idle, and replacing `select('*')` in remaining admin screens if they become hot.

---

## 7. Security & RLS verification (summary)

Full matrix and evidence in [SECURITY_RLS_VERIFICATION.md](./SECURITY_RLS_VERIFICATION.md).

* All migrations apply cleanly from scratch (at report time 3 files after squashing: `000_baseline_001_034.sql` + 035 + 036; now `000_baseline_001_034.sql` + `035_057_consolidated.sql` + 058–066; 28 public tables, 36 public functions).
* Cache tables are invisible to clients: RLS on, no policies, no grants; verified in PGlite (`permission denied`) and via grants assertions; live probe shows the tables do not exist yet in production (PGRST205 → 035 not applied).
* `refresh_leaderboard_cache` and `_leaderboard_live` are not executable by anon/authenticated (PGlite assertions); `leaderboard` remains executable by both with unchanged output.
* Live anon probes: `task_answers`, `task_question_answers`, `score_ledger`, `room_joins` → HTTP 401 (`42501` permission denied). `tasks` → HTTP 200 by design (`read published tasks` policy for published rooms; `main_answer` is a boolean switch, real answer keys stay in the unreadable tables).
* `submit_answer`/`submit_lab`/`submit_question` still require `auth.uid()`, a room join, and validate server-side; repeat submissions award 0 points (PGlite end-to-end check + unique partial indexes `uq_ledger_task` / `uq_ledger_room`).
* Upload function validated by 8 unit tests (scoped per-user avatar pruning, admin gate for content folders, MIME/size, path traversal → `misc/`, public URL composition, no service key exposure).
* OG certificate function escapes interpolated values, validates the code format and falls back to the plain SPA on errors/revocations.
* Residual recommendations: Cloudflare rate limiting/WAF for `/auth/v1` and `/rest/v1/rpc/submit_*`, optional CSP (needs `fonts.googleapis.com`, `fonts.gstatic.com`, Supabase and R2 origins), ensure no `service_role` key is ever set in Cloudflare Pages or Vite env. (`supabase/reset_now.sql` has since been removed in the cleanup campaign.)

---

## 8. Dependency inventory (summary)

Full table in [DEPENDENCY_INVENTORY.md](./DEPENDENCY_INVENTORY.md).

* Production: `@supabase/supabase-js` 2.120.0, `lucide-react` 0.383.0, `qrcode` 1.5.4, `react` 18.3.1, `react-dom` 18.3.1, `react-router-dom` 7.18.7 — **0 vulnerabilities**.
* Dev: added/reconciled `vitest` 5.1.2, `@testing-library/react` 16.3.3, `@testing-library/jest-dom` 8.0.0, `@testing-library/dom` 10.4.2, `jsdom` 31.3.0, `eslint` 9.39.5, `@eslint/js` 9.39.5, `globals` 17.15.0, `eslint-plugin-react-hooks` 7.1.1, `prettier` 3.10.3, `typescript` 7.0.2, `rollup-plugin-visualizer` 7.3.0, `@electric-sql/pglite` 0.6.3, plus existing `vite` 6.4.6, `@vitejs/plugin-react` 4.7.0 — **0 vulnerabilities** (`npm audit`: 0 total). `@playwright/test` and `eslint-plugin-react-refresh` were removed in the cleanup campaign as unused.
* `npm outdated` majors deliberately not taken during a performance mission: React 19.3.1, Vite 8.4.4, `@vitejs/plugin-react` 6.3.1, ESLint 10.17.0, `@eslint/js` 10.0.1, lucide-react 1.94.0; patch/minor available: `@supabase/supabase-js` 2.120.1, `react-router-dom` 7.18.8.

---

## 9. Manual actions required

Ordered checklist in [MANUAL_ACTIONS.md](./MANUAL_ACTIONS.md). Short version:

1. Back up / snapshot the Supabase project (or apply on staging first).
2. Run `supabase/migrations/035_057_consolidated.sql` in the Supabase SQL Editor (after 034; migrations 035 and 036 are its first two sections, `035_leaderboard_cache.sql` then `036_query_optimization.sql`, both idempotent, followed by 037–057). 035 pre-populates the cache.
3. Verify: `leaderboard('weekly',50)` returns the same shape; `refresh_leaderboard_cache()` callable only server-side; cache tables return 401/403 for anon; run `load-tests/sql/verify_no_duplicate_scoring.sql` query 5/6.
4. Deploy the updated frontend (Cloudflare Pages build `npm run build`, output `dist`) so `_headers` and the non-blocking font markup go live.
5. Install k6, run `smoke.js` then the 10 flows and `run-progressive.mjs`; run the write flow only on staging with the seed script; collect results.
6. Optional: schedule `refresh_leaderboard_cache()` via `pg_cron`; add Cloudflare rate limiting / alerts; remove stray destructive script `supabase/reset_now.sql` from the repo.

---

## 10. Limitations & honest status

* Migrations 035/036 are validated against real Postgres semantics in PGlite, but not yet executed on production Postgres; real execution time (index creation locks, initial refresh) must be observed during rollout (tables are small today: 5 published rooms, 3 leaderboard rows at probe time).
* Live probe latency (~176–197 ms for `leaderboard`) was measured with anonymous sequential requests from this machine and only 3 ranked rows; it is not a load test and must be repeated after migration under the k6 suite.
* k6 suite not executed (binary unavailable); thresholds/abort logic are k6-standard but unverified at runtime.
* Static preview load test measures local Node/Vite serving, not Cloudflare's edge; it validates the script and the asset payload only.
* The `_headers` cache assertions in flow 01 require `EXPECT_PAGES_HEADERS=true` against a real Pages deployment; local `vite preview` does not process `_headers`.
* No production data was changed; no deployment was performed.
