# AgriQuest — Load Testing Runbook & Results

**Date:** 2026-12-17

This document covers (1) the zero-dependency Node load generator (`scripts/loadtest.mjs`), which **was executed**, and
(2) the k6 suite in `load-tests/`, which was **authored, linted, syntax-checked and dry-run tested but not executed**
because the k6 binary is not installed in this environment. See `load-tests/README.md` for the quick-reference
version.

---

## 1. Targets and stop rules

| Metric | Target | Enforcement |
|---|---|---|
| HTTP failure rate | < 1 % | k6 `http_req_failed: rate<0.01` with `abortOnFail: true`, `delayAbortEval: 10s` |
| API latency | p95 < 2 s | k6 `http_req_duration: p(95)<2000` (+ per-flow tagged threshold for submissions) |
| Checks (correctness assertions) | > 99 % | k6 `checks: rate>0.99` |
| Escalation | 10 → 50 → 100 → 200 → 500 → 1000 VUs | `run-progressive.mjs` stops at the first step whose k6 exit code is non-zero |
| No lost progress | learner reads stay uncached; write RPCs transactional; `loadSeq` guards in Room | design + unit/DB tests |
| No duplicate scoring | repeat `submit_answer` returns `points: 0`; unique partial indexes `uq_ledger_task` / `uq_ledger_room` | in-flow check (flow 09) + `sql/verify_no_duplicate_scoring.sql` |
| No unauthorized access | anon `submit_answer` rejected; anon cannot read answer keys / ledger / joins / cache tables | in-flow check (flow 09) + `sql/verify_no_duplicate_scoring.sql` query 6 + PGlite tests |

---

## 2. Tooling status

| Component | Location | Executed here? |
|---|---|---|
| Node arrival-rate generator (static + Supabase probe + custom path/method) | `scripts/loadtest.mjs` | **Yes** — results in §3 |
| k6 config / thresholds / progressive stages | `load-tests/config.js` | syntax + lint only |
| k6 client + auth + discovery helpers | `load-tests/lib/{client,auth,discover,journeys}.js` | syntax + lint only |
| 10 flow scripts + `smoke.js` | `load-tests/01-…` … `10-mixed-journey.js`, `smoke.js` | syntax + lint only |
| Progressive runner (spawns k6 per step, stops on failure, writes summary JSON) | `load-tests/run-progressive.mjs` | `--dry-run` executed (prints all 6 k6 commands) + syntax + lint |
| Synthetic user provisioning via Admin API (`--delete` support) | `load-tests/setup-users.mjs` | syntax + lint only (no service_role key available) |
| Write-flow SQL (seed / verify / teardown) | `load-tests/sql/*.sql` | **Yes** — executed against the PGlite harness (seed idempotent, verify runs, teardown leaves 0 rooms/paths) |
| Bundle analyzer | `npm run analyze` → `artifacts/bundle-stats.html` | **Yes** |

Validation commands used for the k6 files:

```
node --check <each load-tests/**/*.js|mjs>     # parse OK
npx eslint load-tests                          # 0 errors, 0 warnings
node load-tests/run-progressive.mjs --dry-run  # prints k6 commands for 10/50/100/200/500/1000 VUs
```

---

## 3. Executed measurements

### 3.1 Local static preview — 1000 req/s

Command (after `npm run build`, with `vite preview --port 4173` running):

```
node scripts/loadtest.mjs --url http://localhost:4173 --rps 1000 --duration 5 --concurrency 150 --warmup 1 --json artifacts/loadtest-preview.json
```

Result (`artifacts/loadtest-preview.json`):

| Metric | Value |
|---|---|
| Offered rate | 1000.0 req/s |
| Completed rate | 1000.0 req/s |
| Requests | 5000 completed — 5000 OK, 0 failed (100.00 %) |
| Latency (OK) | min 1.1 ms · avg 2.9 ms · p50 2.2 ms · p90 4.8 ms · p95 **7.7 ms** · p99 **13.2 ms** · max 34.6 ms |
| Throughput | 9.15 MB (1.83 MB/s) |
| Verdict | **PASS** |

Earlier in the mission the same test (before the final asset/font changes) produced 5000/5000 OK, p95 10.4 ms,
p99 79.3 ms — PASS. Both runs measure the local preview server, not Cloudflare's edge.

### 3.2 Live Supabase read-only baseline (low volume, anonymous)

K6 could not be used, so a sequential read-only probe was run against the production REST/RPC endpoints with the
publishable anon key (no writes, 350 ms between calls). Raw evidence: `artifacts/live-supabase-probe.json`.

| Endpoint | HTTP | Latency | Payload |
|---|---|---|---|
| `GET levels?select=*` | 200 | 199 ms | 10 rows |
| `GET rooms?…published=eq.true` | 200 | 193 ms | 5 rows |
| `GET paths?…roadmap shape` | 200 | 202 ms | 4 rows |
| `GET modules?…published=eq.true` | 200 | 311 ms | 1 row |
| `RPC path_map(p_slug)` | 200 | 225 ms | 0 rooms / 0 modules for that path |
| `RPC paths_overview()` | 200 | 173 ms | 4 paths |
| `RPC badge_status()` | 200 | 161 ms | array |
| `RPC leaderboard` × 8 (weekly/monthly/overall, limits 50 and 100, repeated) | 200 × 8 | min 176 · median 186 · p95 **197** · max 197 ms | 3 rows, `me` absent |

Notes:

* These are single-connection sequential numbers dominated by network + PostgREST overhead on a project with only 3
  ranked rows. They are **not** a load test and do not show the 035 improvement, which only becomes visible as
  `score_ledger` grows or under concurrency.
* The production project returns `404 PGRST205` for `leaderboard_cache` and `404 PGRST202` for
  `refresh_leaderboard_cache` — confirming migration 035 is not applied yet.

### 3.3 Earlier probe context (5 rps via `scripts/loadtest.mjs --supabase`)

Before the migrations were authored, a 5 rps Supabase probe recorded 10/10 OK, min 136 ms / avg 468 ms / p95 1.13 s.
That variance is consistent with a fresh Supabase project waking up / network jitter rather than query cost; it is
why the write-up relies on the post-change low-volume baseline in §3.2 and flags production numbers after migration as
pending.

---

## 4. k6 flow catalogue

| # | Script | Journey | Requests per iteration (approx.) | Synthetic accounts |
|---|---|---|---|---|
| 01 | `01-page-delivery.js` | HTML shell `/`, up to 5 hashed JS/CSS assets, random SPA route (`/paths`, `/learn?tab=modules`, `/leaderboard`, `/verify`, `/privacy`); header checks when `EXPECT_PAGES_HEADERS=true` | 3–7 | no |
| 02 | `02-anon-reading.js` | Landing/roadmap data batch (rooms, paths+specializations+domains, modules, levels, domains), `paths_overview`, `path_map`, `leaderboard` | 7 batch + 4 single | no |
| 03 | `03-auth.js` | Session acquisition (password grant once per VU, refresh grant near expiry), `GET /auth/v1/user` | 1 + grant | yes |
| 04 | `04-profile.js` | Own profile, public profile by username, follow edges, badges catalogue | 4 | yes |
| 05 | `05-paths-modules.js` | `/paths` and `/learn?tab=modules` catalogue batch, `paths_overview`, `path_map` | 5 batch + 2 RPC | optional |
| 06 | `06-tasks-questions.js` | Room + embedded tasks, `task_questions`, and for signed-in users joins/completions/questions/`room_status`/`my_answers` | 2–4 batch + 2 RPC | optional |
| 07 | `07-leaderboard.js` | `leaderboard` for weekly/monthly/overall (limits 50/100) in one batch + one single random period; half anon, half signed-in when accounts exist | 2 batch + 1 | optional |
| 08 | `08-progress.js` | Dashboard reads: `paths_overview`, `activity_calendar`, `badge_status`, `my_certificates`, `room_joins` (with embedded rooms), `saved_rooms` | 4 RPC + 2 | yes |
| 09 | `09-submissions.js` | **Staging only** (`WRITE_TESTS=true`): anon rejection check, `join_room`, `submit_answer`, repeat-submission no-extra-points check | 3 RPC | yes + seed SQL |
| 10 | `10-mixed-journey.js` | Weighted mix: 18 % page delivery, 20 % anon catalogue, 20 % tasks/questions, 16 % leaderboard, 18 % progress (falls back to anon catalogue when no accounts), 8 % paths/modules, and submits only when `WRITE_TESTS=true` | mixed | yes for full mix |
| — | `smoke.js` | 2 VUs / 30 s: page delivery + anon catalogue + leaderboard | ~15 | optional |

Shared behaviour:

* `setup()` in discovery-based flows calls `discover()` once (k6 runs `setup` once, `__VU` is 0 there) to find a
  published room, its tasks/questions, and a published path slug; override with `ROOM_SLUG` / `PATH_SLUG`.
* Checks are named per flow and requests are tagged with `flow` (and `step`) so `--summary-export` or k6 Cloud can
  break latency/errors down per journey.
* `K6_DEBUG=true` prints one sample response for VU 1 / iteration 0 only, and never prints tokens.
* Think time defaults to 1–3 s (`K6_THINK_MIN`, `K6_THINK_MAX`); `run-progressive.mjs` overrides VUs and duration
  with `K6_VUS` / `K6_DURATION` for constant-step runs.

### Progressive stages

`load-tests/config.js` → `PROGRESSIVE_STAGES` = `[10, 50, 100, 200, 500, 1000]`. Without `K6_VUS`, `rampingOptions()`
builds a single run that ramps through all six steps with a 30 s hold each. With `K6_VUS`/`K6_DURATION` (used by
`run-progressive.mjs`) it builds a constant-VU scenario so each step can be evaluated and stopped independently.

`run-progressive.mjs` arguments: `--script` (default `10-mixed-journey.js`), `--steps 10,50,100,200,500,1000`,
`--duration` seconds (default 120), `--out artifacts/loadtest`, `--k6 <path>`, `--dry-run`. For each step it exports
`step-<N>.json`, prints exit code/errors/p95/avg/rps/checks, and **breaks on the first non-zero exit** (threshold
failure) with `stoppedAt` recorded in `artifacts/loadtest/progressive-summary.json`.

---

## 5. Environment variables

| Variable | Used by | Notes |
|---|---|---|
| `BASE_URL` | 01, 10, smoke | `https://<project>.pages.dev` or `http://localhost:4173` |
| `SUPABASE_URL` | 02–10 | `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | 02–10 | publishable/anon key only — never `service_role` |
| `LOADTEST_USERS` | 03, 04, 08, 09, 10 | synthetic account count; VU `n` → account `(n-1) % LOADTEST_USERS` |
| `LOADTEST_EMAIL` | auth flows | template with `{n}`, e.g. `loadtest+{n}@example.com` |
| `LOADTEST_PASSWORD` | auth flows | synthetic account password (10+ chars for provisioning) |
| `ROOM_SLUG` / `PATH_SLUG` | discovery | optional overrides |
| `EXPECT_PAGES_HEADERS` | 01 | `true` only when running against Cloudflare Pages (asserts `_headers` values and RTL markup) |
| `WRITE_TESTS` | 09, 10 | 09 refuses to start unless `true`; 10 includes submissions only when `true` |
| `LOADTEST_ROOM_SLUG`, `LOADTEST_ROOM_ID`, `LOADTEST_TASK_IDS` | 09 | printed by `sql/write_test_seed.sql` |
| `LOADTEST_ANSWER` | 09 | default `loadtest-<vu>`; set to `loadtest-answer` for the correct-answer/scoring path |
| `K6_VUS`, `K6_DURATION` | 01–10 | constant-step override (used by the progressive runner) |
| `K6_THINK_MIN`, `K6_THINK_MAX`, `K6_DEBUG` | all | think time and one-shot debug output |
| `SUPABASE_SERVICE_ROLE_KEY` | `setup-users.mjs` only | environment only; never written to disk, never logged, never passed to k6 |
| `K6_BIN` | `run-progressive.mjs` | alternative to `--k6` |
| `SETUP_CONCURRENCY` | `setup-users.mjs` | parallel Admin API calls (default 4) |

---

## 6. Runbook (operator)

```powershell
# 0) Prerequisites
npm ci
npm run build
# install k6: https://k6.io/docs/get-started/installation/   (verify: k6 version)

# 1) Static preview smoke (no Supabase)
npm run preview    # terminal A
k6 run -e BASE_URL=http://localhost:4173 load-tests/01-page-delivery.js   # terminal B

# 2) Anonymous smoke against the deployment (discovery-based flows)
$env:BASE_URL='https://<project>.pages.dev'
$env:SUPABASE_URL='https://<ref>.supabase.co'
$env:SUPABASE_ANON_KEY='<anon-key>'
k6 run -e EXPECT_PAGES_HEADERS=true load-tests/01-page-delivery.js
k6 run load-tests/smoke.js
for ($f in '02-anon-reading','05-paths-modules','06-tasks-questions','07-leaderboard') { k6 run "load-tests/$f.js" }
#   05–07 run anonymously; add LOADTEST_USERS/EMAIL/PASSWORD to exercise the signed-in branches.

# 3) Staging / isolated project: synthetic accounts
$env:SUPABASE_SERVICE_ROLE_KEY='<service-role-key>'      # environment only
$env:LOADTEST_USERS='300'; $env:LOADTEST_EMAIL='loadtest+{n}@example.com'; $env:LOADTEST_PASSWORD='<strong-pw>'
node load-tests/setup-users.mjs

# 4) Authenticated flows
$e = @('-e', "LOADTEST_USERS=$env:LOADTEST_USERS", '-e', "LOADTEST_EMAIL=$env:LOADTEST_EMAIL",
       '-e', "LOADTEST_PASSWORD=$env:LOADTEST_PASSWORD", '-e', "SUPABASE_URL=$env:SUPABASE_URL",
       '-e', "SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY")
foreach ($f in '03-auth','04-profile','08-progress') { k6 run @e "load-tests/$f.js" }

# 5) Progressive mixed journey 10 -> 1000 VUs (stops at first failing step)
$env:BASE_URL='https://<staging-project>.pages.dev'
node load-tests/run-progressive.mjs --script 10-mixed-journey.js --duration 120

# 6) Write flow — STAGING ONLY
#    run load-tests/sql/write_test_seed.sql in the SQL Editor; copy room_id / room_slug / task_ids
k6 run @e -e WRITE_TESTS=true -e LOADTEST_ROOM_SLUG=loadtest-room -e LOADTEST_ROOM_ID=<uuid> `
         -e LOADTEST_TASK_IDS=<uuid>,<uuid>,<uuid> -e LOADTEST_ANSWER=loadtest-answer load-tests/09-submissions.js
#    then in SQL Editor:
#      load-tests/sql/verify_no_duplicate_scoring.sql   (expect zero problem rows)
#      load-tests/sql/write_test_teardown.sql

# 7) Cleanup synthetic accounts
node load-tests/setup-users.mjs --delete
```

For the progressive run against the production project, get written approval first, prefer an off-peak window, and
keep a dashboard open on Supabase (DB CPU, connections, PostgREST 5xx) and Cloudflare (requests, 5xx, WAF). The k6
script cannot see plan limits; abort manually if either dashboard shows throttling or 5xx.

---

## 7. Interpreting results & failure handling

* `k6 run` exits non-zero when a threshold fails (`http_req_failed`, p95, checks). `abortOnFail` stops the test after
  the 10 s grace period instead of continuing to load a failing system.
* `run-progressive.mjs` prints one summary line per VU step and writes `progressive-summary.json`:
  `{ script, duration, steps, stoppedAt, targets, rows: [{ vus, exitCode, rps, errorRate, avgMs, p95Ms, p99Ms,
  checksRate, iterations, failedThresholds }] }`. `stoppedAt` is the VU level to fix before re-running from there.
* Tag breakdown: per-flow latency is visible via `http_req_duration{flow:...}` in the k6 end-of-test summary.
* Flow 09 asserts: anon `submit_answer` → 400/401/403 (never 5xx); `join_room` succeeds (idempotent); `submit_answer`
  returns `{correct: boolean}`; repeat submission on the same task by the same VU returns `points: 0`.
* Post-run SQL (`verify_no_duplicate_scoring.sql`) returns zero rows for: duplicate ledger rows per user/task, ledger
  rows without a completion, duplicate completions, profile XP below the tested ledger total, cache vs live drift
  (after a forced refresh), and client-readable cache/answer tables. Run it as the postgres/service role.

---

## 8. Honest verification status

| Item | Status |
|---|---|
| Static preview 1000 req/s (local) | **Executed — PASS** (5000/5000, p95 7.7 ms, p99 13.2 ms) |
| Live Supabase low-volume baseline | **Executed** (8/8 leaderboard 200, p95 197 ms; catalogue GET/RPC 161–311 ms) |
| k6 JS (`load-tests/**/*.js`) | Syntax (`node --check`) + ESLint clean; **not executed** |
| `run-progressive.mjs` | `--dry-run` prints all six steps; **not executed against k6** |
| `setup-users.mjs` | Authored, linted, syntax-checked; **not executed** (no service_role key) |
| Write-flow SQL | **Executed in PGlite harness** (seed idempotent, verify runs, teardown clean) |
| 10 / 50 / 100 / 200 / 500 / 1000 VU results | **Not available yet** — must be produced by the operator with the runbook above; do not cite VU-level numbers before then |
