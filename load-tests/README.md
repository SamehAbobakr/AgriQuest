# AgriQuest load-test suite (k6)

Ten k6 flows cover every user journey, plus a mixed journey used for the progressive
10 → 50 → 100 → 200 → 500 → 1000 VU escalation.

| # | Script | What it exercises | Needs synthetic accounts |
|---|--------|-------------------|--------------------------|
| 01 | `01-page-delivery.js` | Cloudflare Pages HTML shell, hashed JS/CSS assets, SPA fallback, cache headers (`EXPECT_PAGES_HEADERS=true`) | no |
| 02 | `02-anon-reading.js` | Anonymous landing/roadmap reads, `paths_overview`, `path_map`, `leaderboard` | no |
| 03 | `03-auth.js` | Password grant, refresh-token grant, `GET /auth/v1/user` | yes |
| 04 | `04-profile.js` | Own profile, public profile by username, follow edges, badges catalogue | yes |
| 05 | `05-paths-modules.js` | `/paths` + `/learn?tab=modules` catalogue queries, `paths_overview`, `path_map` | optional |
| 06 | `06-tasks-questions.js` | Room + embedded tasks, `task_questions`, `room_status`, completions, `my_answers` | optional |
| 07 | `07-leaderboard.js` | `leaderboard(period, limit)` weekly/monthly/overall, anon + signed-in | optional |
| 08 | `08-progress.js` | Dashboard reads: overview, calendar, badges, certificates, joins, saved rooms | yes |
| 09 | `09-submissions.js` | `join_room`, `submit_answer`, anonymous rejection, no duplicate points on repeat (staging only) | yes |
| 10 | `10-mixed-journey.js` | Weighted mix of all of the above; progressive stages to 1000 VUs | yes |

## Targets and stop rules

* `http_req_failed < 1%`
* `http_req_duration p(95) < 2 s` (API requests; page/asset delivery is included in the global metric too)
* `checks > 99%`
* Write flow: anonymous submissions rejected, repeated submissions award `0` points, and the post-run SQL
  verification returns no duplicate ledger/completion rows.

Thresholds are declared with `abortOnFail: true` (after a 10 s grace period). `run-progressive.mjs` additionally
runs each VU step as a separate `k6 run` and **stops escalating at the first step that exits non-zero** (threshold
failure), writing `artifacts/loadtest/progressive-summary.json` with the per-step metrics and failed thresholds.

## Environment variables

| Variable | Used by | Notes |
|----------|---------|-------|
| `BASE_URL` | 01, 10, smoke | Pages URL (`https://<project>.pages.dev`) or local `npm run preview` (`http://localhost:4173`) |
| `SUPABASE_URL` | 02–10 | e.g. `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | 02–10 | publishable/anon key only. **Never** pass a `service_role` key to k6. |
| `LOADTEST_USERS` | 03, 04, 08, 09, 10 | Number of synthetic accounts. VU `n` uses account `(n-1) % LOADTEST_USERS`. |
| `LOADTEST_EMAIL` | auth flows | Template containing `{n}`, e.g. `loadtest+{n}@example.com` |
| `LOADTEST_PASSWORD` | auth flows | Password of the synthetic accounts |
| `ROOM_SLUG` / `PATH_SLUG` | discovery | Optional override; otherwise `setup()` discovers published content |
| `EXPECT_PAGES_HEADERS` | 01 | `true` when running against Cloudflare Pages to assert `_headers` values |
| `WRITE_TESTS` | 09, 10 | Must be `true` for 09; 10 only includes submissions when `true` |
| `LOADTEST_ROOM_SLUG`, `LOADTEST_ROOM_ID`, `LOADTEST_TASK_IDS` | 09 | Values printed by `sql/write_test_seed.sql` |
| `LOADTEST_ANSWER` | 09 | Defaults to `loadtest-<vu>`; set to `loadtest-answer` to exercise the correct-answer/scoring path |
| `K6_VUS`, `K6_DURATION` | 01–10, 10 | Constant-step override used by `run-progressive.mjs` |
| `K6_THINK_MIN`, `K6_THINK_MAX` | all | Think time between iterations in seconds (default 1–3) |
| `K6_DEBUG` | all | Prints one sample response per VU 1 / iteration 0 (never tokens) |

## Running

Install k6 (binary, not an npm package): <https://k6.io/docs/get-started/installation/>.
`npm run loadtest:k6` runs `smoke.js`; the `k6` binary must be on `PATH` or passed via `K6_BIN` / `--k6`.

```powershell
# 0) Local static preview (no Supabase required for flow 01)
npm run build; npm run preview
k6 run -e BASE_URL=http://localhost:4173 load-tests/01-page-delivery.js

# 1) Smoke
$env:SUPABASE_URL='https://<ref>.supabase.co'; $env:SUPABASE_ANON_KEY='<anon-key>'
$env:BASE_URL='https://<project>.pages.dev'
k6 run load-tests/smoke.js
k6 run -e SUPABASE_URL=$env:SUPABASE_URL -e SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY load-tests/02-anon-reading.js

# 2) Synthetic accounts (staging / isolated project only; service_role key stays in the environment)
$env:SUPABASE_SERVICE_ROLE_KEY='<service-role-key>'   # never commit or paste into k6
$env:LOADTEST_USERS='300'; $env:LOADTEST_EMAIL='loadtest+{n}@example.com'; $env:LOADTEST_PASSWORD='<strong-password>'
node load-tests/setup-users.mjs

# 3) Individual authenticated flows (threshold abort stops a run as soon as a target is breached)
k6 run -e LOADTEST_USERS=300 -e LOADTEST_EMAIL='loadtest+{n}@example.com' -e LOADTEST_PASSWORD=$env:LOADTEST_PASSWORD -e SUPABASE_URL=$env:SUPABASE_URL -e SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY load-tests/07-leaderboard.js

# 4) Progressive mixed journey 10 -> 1000 VUs (stops at first failing step)
node load-tests/run-progressive.mjs --script 10-mixed-journey.js --duration 120
node load-tests/run-progressive.mjs --dry-run          # prints the exact k6 commands without running

# 5) Write flow (STAGING ONLY)
#    run load-tests/sql/write_test_seed.sql in the SQL editor, copy room_id / task_ids, then:
k6 run -e WRITE_TESTS=true -e LOADTEST_ROOM_SLUG=loadtest-room -e LOADTEST_ROOM_ID=<uuid> -e LOADTEST_TASK_IDS=<uuid>,<uuid>,<uuid> -e LOADTEST_ANSWER=loadtest-answer -e LOADTEST_USERS=300 -e LOADTEST_EMAIL='loadtest+{n}@example.com' -e LOADTEST_PASSWORD=$env:LOADTEST_PASSWORD -e SUPABASE_URL=$env:SUPABASE_URL -e SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY load-tests/09-submissions.js
#    verify (expect zero problem rows), then clean up:
#      load-tests/sql/verify_no_duplicate_scoring.sql
#      load-tests/sql/write_test_teardown.sql
node load-tests/setup-users.mjs --delete

# 6) Remove synthetic accounts
node load-tests/setup-users.mjs --delete
```

## Safety notes

* Never point `09-submissions.js` or `write_test_seed.sql` at production: the seed room is published and visible.
* The read flows only issue SELECTs / read-only RPCs; `leaderboard` may refresh its snapshot (bounded, one caller).
* Prefer off-peak windows and a staging project for the 500 / 1000 VU steps; Supabase Free has connection and
  egress limits (see the scalability report). Stop immediately if Supabase or Cloudflare dashboards show
  throttling/5xx — the suite records errors but cannot know your plan limits.
* `setup-users.mjs` and `run-progressive.mjs` are plain Node scripts (node >= 20) and are not part of the Vite
  bundle. `load-tests/**` is excluded from `tsconfig.json`.

## Verification status

k6 is not installed in the build environment where this suite was authored, so **these k6 scripts have not been
executed yet**; they are syntax-checked with ESLint and `node --check`, and their runner/setup scripts are tested in
dry-run mode. Run `smoke.js` first when k6 is available.
