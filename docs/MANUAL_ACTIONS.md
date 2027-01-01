# AgriQuest — Manual Actions Required

**Date:** 2026-12-17

Nothing below was performed automatically: this environment has no production database credentials, no
service_role key, no k6 binary and no deployment access. Steps are ordered by dependency; each has a verification
step. **Nothing in this file has been applied to production.**

---

## A. Apply the database migrations (required)

Migrations **035** and **036** are additive/idempotent and were validated in an in-process Postgres harness
(`npm run test:db`, 19/19 checks). They are now the first two sections of
`supabase/migrations/035_057_consolidated.sql` (migrations 035–057 were merged verbatim, each section delimited by
`-- >>> BEGIN <original file> >>>` / `-- <<< END <original file> <<<`). They must be executed on the real project by
someone with SQL Editor access.

1. **Back up / snapshot first.** In Supabase Dashboard → Database → Backups, confirm a recent backup (or take a
   manual snapshot). If possible, apply on a staging/branch project first and run `npm run test:db`-equivalent checks
   there.
2. Confirm the current schema is at **034** (i.e. 001–034 were applied in order; they are now stored in the repo as
   the single squashed `000_baseline_001_034.sql`, which must NOT be run on this existing project). The project applies migrations
   manually via the SQL Editor, so there is no migrations tracking table to consult; check that the latest objects
   exist and the new ones do not:
   ```sql
   select proname from pg_proc where proname in ('reset_all_progress', 'submit_question', 'leaderboard')
     order by proname;                                             -- 034: reset_all_progress + submit_question exist
   select to_regclass('public.leaderboard_cache') as cache_table;  -- expect null before applying 035
   ```
3. In **Supabase Dashboard → SQL Editor**, run `supabase/migrations/035_057_consolidated.sql` in order (the section
   `035_leaderboard_cache.sql` ends with `select refresh_leaderboard_cache();` which pre-populates the cache, and
   `036_query_optimization.sql` follows it; later sections 037–057 are the content/schema updates that followed):
   1. `supabase/migrations/035_057_consolidated.sql` — section `035_leaderboard_cache.sql`
   2. `supabase/migrations/035_057_consolidated.sql` — section `036_query_optimization.sql`
4. **Verify immediately** (SQL Editor):
   ```sql
   -- 1) Cache exists and has three periods:
   select period, count(*) as rows, max(refreshed_at) from leaderboard_cache group by period order by period;
   select * from leaderboard_cache_meta order by period;

   -- 2) Public RPC keeps its contract and shape (run as anon via the app or REST; in SQL Editor auth.uid() is null):
   select leaderboard('weekly', 50);
   select leaderboard('monthly', 100);
   select leaderboard('overall', 1);

   -- 3) Internal helpers / cache tables are not client-readable:
   select has_function_privilege('anon', 'public.refresh_leaderboard_cache()', 'execute');   -- expect false
   select has_function_privilege('authenticated', 'public._leaderboard_live(text, int)', 'execute'); -- expect false
   select has_table_privilege('anon', 'public.leaderboard_cache', 'select');               -- expect false
   select has_table_privilege('authenticated', 'public.leaderboard_cache_meta', 'select'); -- expect false

   -- 4) New indexes present:
   select indexname from pg_indexes where schemaname = 'public' and indexname in (
     'rooms_path_position_idx','tasks_room_position_idx','task_completions_task_idx','room_joins_room_idx',
     'saved_rooms_room_idx','room_prereqs_requires_idx','question_completions_question_idx',
     'user_badges_badge_idx','score_ledger_created_user_points_idx');
   ```
5. **REST-level permission check** (anonymous key, from a terminal or the app):
   ```powershell
   $h = @{ apikey = $env:SUPABASE_ANON_KEY; Authorization = "Bearer $env:SUPABASE_ANON_KEY" }
   (Invoke-WebRequest "$env:SUPABASE_URL/rest/v1/leaderboard_cache?select=period&limit=1" -Headers $h -SkipHttpErrorCheck).StatusCode
   # expect 401 (or 403), NOT 200 — before 035 this was 404 PGRST205
   (Invoke-WebRequest "$env:SUPABASE_URL/rest/v1/rpc/refresh_leaderboard_cache" -Method Post -Headers $h -ContentType 'application/json' -Body '{}' -SkipHttpErrorCheck).StatusCode
   # expect 401/403/404 permission denied, NOT 200
   ```
6. **Rollback plan** (only if an issue is found and before any client depends on the new cache):
   036 can be left in place (functions are equivalent; indexes are additive). To revert 035's public function to the
   pre-035 body, restore `leaderboard(text, int)` from migration 017 and drop the new objects:
   ```sql
   drop function if exists leaderboard(text, int);
   -- recreate leaderboard(text, int) from section 017_leaderboard_order.sql in supabase/migrations/000_baseline_001_034.sql
   drop function if exists refresh_leaderboard_cache();
   drop function if exists _leaderboard_live(text, int);
   drop table if exists leaderboard_cache;
   drop table if exists leaderboard_cache_meta;
   ```
   (Do not edit the 035/036 sections in place; if changes are needed, add a new migration after `066_room_ratings_reset_progress.sql`.)

---

## B. Deploy the frontend (required for client/CDN optimizations)

The caching layer, `public/_headers`, non-blocking fonts and bundle fixes take effect only after a Cloudflare Workers
deploy from the updated source.

1. Run the local gates: `npm ci && npm run lint && npm run typecheck && npm test && npm run test:db && npm run build`.
2. Confirm `dist/_headers` exists in the build output, that no `dist/_redirects` SPA-fallback rule is emitted
   (`not_found_handling: "single-page-application"` handles it), and that `wrangler.jsonc` points at `dist`
   (`assets.directory`), with the Worker entry `worker.js` and the `MEDIA` R2 binding.
3. Deploy with `npm run deploy` (`wrangler deploy --config wrangler.jsonc --autoconfig=false`). **No deploy was
   performed from this environment.**
   - **Keep `worker.js` and `functions/` present whenever you deploy.** The Worker routes `/api/*`, `/verify/*`,
     `/robots.txt`, `/sitemap.xml` and `/assets/*` to those files; if any is missing, the deploy silently drops
     `/sitemap.xml`, `/robots.txt`, `/api/upload` and `/verify/:code` or falls back to SPA HTML / 405.
     `npm run build` runs `scripts/check-functions.mjs` first and fails fast if any required file is missing.
   - After each deploy run `npm run verify:live` (or `node scripts/verify-deploy.mjs <base-url>`) to confirm the sitemap
     (GET + HEAD XML), robots.txt and the `/api/upload` handler are actually live.
   - If Google Search Console still shows **Couldn't fetch** for `/sitemap.xml`, remove that entry and add
     `sitemap.xml` again (`https://questolabx.samehabobakr.workers.dev/sitemap.xml`) to trigger an immediate fresh fetch.
4. Post-deploy checks:
   ```powershell
   $u = 'https://questolabx.samehabobakr.workers.dev'
   $r = Invoke-WebRequest "$u/"
   ($r.Headers['Cache-Control']) -join ', '              # expect: public, max-age=0, must-revalidate
   ($r.Headers['X-Content-Type-Options'])                 # expect: nosniff
   # hashed asset referenced by index.html:
   $js = ([regex]'/assets/[^"]+\.js' | Select-Object -First 1).Matches($r.Content).Value
   (Invoke-WebRequest "$u$js").Headers['Cache-Control']   # expect: public, max-age=31536000, immutable
   ```
5. Hard-refresh once and check: Arabic RTL layout intact, `/leaderboard` weekly/monthly/overall switch works, a
   signed-in Dashboard loads, no console errors. The new `_headers` are static files; no Worker code change is needed.

---

## C. Run the load tests (required to produce VU-level evidence)

k6 is not installed here; no k6 results exist yet. Do **not** report VU numbers before running these.

1. Install k6: <https://k6.io/docs/get-started/installation/> and verify `k6 version`.
2. `npm run build`, then `npm run preview` for a local static check: `k6 run -e BASE_URL=http://localhost:4173 load-tests/01-page-delivery.js`.
3. Anonymous smoke against the deployment (anon key only):
   ```powershell
   $env:BASE_URL='https://questolabx.samehabobakr.workers.dev'; $env:SUPABASE_URL='https://<ref>.supabase.co'; $env:SUPABASE_ANON_KEY='<anon-key>'
   k6 run -e EXPECT_PAGES_HEADERS=true load-tests/01-page-delivery.js
   k6 run load-tests/smoke.js
   k6 run load-tests/02-anon-reading.js
   k6 run load-tests/07-leaderboard.js
   ```
4. For authenticated flows (03, 04, 08, 10, and the write flow 09), **use a staging/isolated project or at least a
   synthetic-only setup** (see `load-tests/README.md` and `LOAD_TESTING.md` §6):
   * Create synthetic users with `node load-tests/setup-users.mjs` (reads `SUPABASE_SERVICE_ROLE_KEY` from the
     environment only; never commit it).
   * Ensure `LOADTEST_USERS ≥` the highest VU count you plan to test so each VU maps to its own account.
   * Never run `write_test_seed.sql`, `09-submissions.js` or `10-mixed-journey.js` with `WRITE_TESTS=true` against a
     shared production project: the seed room is published and visible.
5. Progressive escalation:
   ```powershell
   node load-tests/run-progressive.mjs --script 10-mixed-journey.js --duration 120
   ```
   It runs 10 → 50 → 100 → 200 → 500 → 1000 VUs, stops at the first step whose thresholds fail (error ≥ 1 %,
   p95 ≥ 2 s, checks ≤ 99 %), and writes `artifacts/loadtest/step-<N>.json` + `progressive-summary.json`.
   Keep Supabase Dashboard (DB CPU, connections, PostgREST errors) and Cloudflare analytics open; abort manually if
   the providers throttle.
6. After a write-flow run: execute `load-tests/sql/verify_no_duplicate_scoring.sql` in the SQL Editor (expect zero
   problem rows), then `load-tests/sql/write_test_teardown.sql`, then `node load-tests/setup-users.mjs --delete`.
7. Store `artifacts/loadtest/*.json` with the date/build for comparison. Record the VU level where anything first
   degrades in the performance report.

---

## D. Recommended hardening & operations (dashboard access; optional but advised)

1. **Schedule the leaderboard refresh** (optional, recommended once the ledger grows) — SQL Editor:
   ```sql
   create extension if not exists pg_cron;
   select cron.schedule('refresh-leaderboard-cache', '*/30 * * * * *',
     $$ select public.refresh_leaderboard_cache(); $$);
   ```
   Check `cron.job_run_details`; remove with `select cron.unschedule('refresh-leaderboard-cache');`.
2. **Rate limiting / WAF** (Cloudflare Dashboard):
   * `/auth/v1/token` and `/auth/v1/signup` → e.g. 10 requests/min/IP (managed challenge/block on exceed);
   * `/rest/v1/rpc/submit_*`, `/rest/v1/rpc/join_room` → e.g. 60 requests/min/IP;
   * Keep `/rest/v1/rpc/leaderboard` and static `/assets/*` uncapped (CDN/edge cache).
   * Enable Supabase Auth rate limits / CAPTCHA as appropriate for the plan.
3. **Response headers**: consider adding a `Content-Security-Policy` (start in report-only) allowing `self`,
   `https://*.supabase.co`, `https://fonts.googleapis.com`, `https://fonts.gstatic.com`, and the R2 public host.
4. **Monitoring & alerts**: Supabase DB CPU / connections / PostgREST 5xx / slow queries, GoTrue errors, Cloudflare
   Workers 5xx and bandwidth, external uptime check on `/` and `leaderboard` RPC, review of WAF events.
5. **Backups**: confirm plan backup/PITR retention and perform one restore drill to a staging project.
6. **Secrets hygiene**: confirm no `service_role` key is set in Cloudflare Workers variables or any `VITE_*` variable
   (anything `VITE_*` is embedded in the browser bundle). Rotate any key that may have been shared in chat/docs.
7. **Done in cleanup:** `supabase/reset_now.sql`, `engtest2.html` and `src/__engtest2.jsx` were removed from the repo
   (and 001–034 were squashed into `000_baseline_001_034.sql`; do **not** run the baseline on the existing project —
   it is for fresh databases only). Nothing further needed here.
8. **Already cleaned / remaining optional**: `@playwright/test` (unused) and `eslint-plugin-react-refresh` (rule was
   disabled) were removed from devDependencies. Still optional: patch updates `@supabase/supabase-js` 2.120.1 and
   `react-router-dom` 7.18.8 in a separate low-risk change.
9. **Re-run performance checks after migration** with the k6 leaderboard flow and compare against §3 of
   `LOAD_TESTING.md`; confirm `leaderboard_cache` rows and `refreshed_at` move every ≤ 30 s under load.

---

## E. Definition of done for this mission's rollout

- [ ] 035 applied, verified (cache populated, privileges denied to clients)
- [ ] 036 applied, verified (9 indexes present, functions equivalent via `select path_map(...)` spot checks)
- [ ] Frontend built and deployed; `_headers` visible on `https://questolabx.samehabobakr.workers.dev`
- [ ] `k6` smoke + anonymous flows + authenticated flows + progressive steps recorded; first failing step (if
      any) documented with metrics and mitigation
- [ ] Write-flow verification SQL returns zero rows on staging; synthetic data and users removed
- [ ] Optional pg_cron schedule, rate limits, alerting and backup drill done

---

## F. Migration 068 - word-aware answer mask (apply after deploying)

`supabase/migrations/068_answer_word_mask.sql` adds the derived public `task_questions.word_lengths int[]`
column and updates `_sync_question_letter_counts` so the existing 053/061 triggers keep it in sync with the
secret answer key. The student UI uses it to draw a space between underscore groups for multi-word answers
(e.g. `[6,7]` becomes `______ _______`) and falls back to the old contiguous mask until this migration is
applied. The answer key itself remains in `task_question_answers` and is not exposed.

1. In Supabase Dashboard -> SQL Editor, run the whole file `supabase/migrations/068_answer_word_mask.sql`.
   It is additive and safe to re-run; existing rows are backfilled in place.
2. Verify (SQL Editor):
   ```sql
   select column_name, data_type from information_schema.columns
    where table_schema = 'public' and table_name = 'task_questions' and column_name = 'word_lengths';
   -- expect: word_lengths | ARRAY
   select count(*) as mismatches from task_questions
    where kind <> 'ack' and word_lengths is not null
      and letter_count is distinct from (select sum(x)::int from unnest(word_lengths) x);
   -- expect: 0
   select id, kind, letter_count, word_lengths from task_questions order by id limit 5;
   ```
3. Before applying it, the deployed frontend retries the question query without `word_lengths` so questions
   keep working with the plain mask. Until the SQL is applied, an admin who opens the room (or saves the
   question in the admin editor) derives the mask from the protected answer and saves the spaced mask
   (`______ _______`) into the public `placeholder` for auto-mask text questions, so the spaced mask is
   visible to all students without any database migration. Applying 068 keeps this working automatically
   for every path without relying on the placeholder.

---

## G. Migration 086 - «جهّز لوحتك الهندسية» lab (engineering-drawing-tools room)

`supabase/migrations/086_engineering_drawing_lab.sql` adds the `engineering_drawing` lab type, the
`_ed_eval` evaluator, extends `submit_lab` (per-stage `check_stage` feedback + final `details`) and creates
the fourth task in the live room `engineering-drawing-tools` (flag `AQ{DRAWING_BOARD_READY}`, 100 points;
migration 088 later converts every stored flag to `QLX{...}`; tasks 1-3 are untouched). In clean/test databases
without that room it exits with a notice.

1. In Supabase Dashboard -> SQL Editor, run the whole file `supabase/migrations/086_engineering_drawing_lab.sql`.
   It is idempotent and safe to re-run.
2. Verify (SQL Editor):
   ```sql
   select position, title, kind, points, lab_type from tasks
    where room_id = (select id from rooms where slug = 'engineering-drawing-tools')
    order by position;
   -- expect 4 rows; the 4th: kind=lab, points=100, lab_type=engineering_drawing
   select answer from task_answers
    where task_id = (select id from tasks
      where room_id = (select id from rooms where slug = 'engineering-drawing-tools') and position = 4);
   -- expect AQ{DRAWING_BOARD_READY} before 088, and QLX{DRAWING_BOARD_READY} after 088
   ```
3. Until the SQL is applied, the deployed frontend shows the new lab type only once the task exists; the room
   keeps working with its original three tasks.

---

## H. Migration 087 - clearer, non-redundant copy for the engineering drawing lab

`supabase/migrations/087_engineering_drawing_copy.sql` updates only task 4 of room
`engineering-drawing-tools` after 086 has been applied:

- Shortens the task body (no repeated stage list / how-to that duplicates the lab UI).
- Refreshes stage intros, line/shape hints and the set-square description in `lab_config`.
- Leaves the flag (later converted to `QLX{DRAWING_BOARD_READY}` by 088), `lab_key` and tasks 1-3 untouched.

1. In Supabase Dashboard -> SQL Editor, run `supabase/migrations/087_engineering_drawing_copy.sql`
   (after 086; idempotent and safe to re-run).
2. Verify (SQL Editor):
   ```sql
   select body, lab_config->'stages' from tasks
    where room_id = (select id from rooms where slug = 'engineering-drawing-tools')
      and position = 4;
   -- body is short and does not contain 'مراحل اللاب'; lab_config stages carry concise intros
   ```

---

## I. Migration 088 - unify all flags on the QLX{...} prefix

`supabase/migrations/088_qlx_flags.sql` rewrites every stored flag to the `QLX{...}` platform prefix
and removes Arabic diacritics from flags:

- Existing values in `task_answers`, `task_question_answers` and `question_completions` are converted
  in place (`AGRI{...}` / `AQ{...}` / `QLX{...}` → `QLX{...}`, tashkeel removed).
- The existing `trg_normalize_flag_*` triggers now call `_canon_flag`, so every future write is stored
  as canonical `QLX{...}` without tashkeel.
- `submit_answer` and `submit_question` compare flags in the same canonical form (learners can submit
  the revealed `QLX{...}` flag; legacy `AQ{...}` input and diacritics still match).
- Lab flags are revealed by `submit_lab` only after solving the lab, then completed through
  `submit_answer` as before. Nothing is deleted; completions and answer keys are preserved.

1. In Supabase Dashboard -> SQL Editor, run `supabase/migrations/088_qlx_flags.sql` (after 087;
   idempotent and safe to re-run).
2. Verify (SQL Editor):
   ```sql
   -- no stored flag may keep an old prefix
   select 'task_answers' as src, count(*) from task_answers
    where answer ~* '^\s*(AGRI|AQ)\s*\{'
   union all
   select 'task_question_answers', count(*) from task_question_answers
    where answer ~* '^\s*(AGRI|AQ)\s*\{'
   union all
   select 'question_completions', count(*) from question_completions
    where answer ~* '^\s*(AGRI|AQ)\s*\{';
   -- expect 0 in every row
   select answer from task_answers
    where task_id = (select id from tasks
      where room_id = (select id from rooms where slug = 'engineering-drawing-tools') and position = 4);
   -- expect QLX{DRAWING_BOARD_READY}
   ```

---

## J. Migration 089 - remove Arabic diacritics (tashkeel) system-wide

`supabase/migrations/089_no_arabic_diacritics.sql` enforces the no-tashkeel rule for all platform
content:

- One-time cleanup strips diacritics from every `text` / `character varying` / `character` / `json` /
  `jsonb` column in `public` (including content added after 081, such as the engineering drawing lab copy).
- It then installs a `BEFORE INSERT OR UPDATE` trigger (`zz_strip_arabic_diacritics`) with a generated
  trigger function (`_strip_diacritics_<table>`) on every public base table that has text/JSON columns,
  so future writes from the admin UI, SQL or RPCs are stored without tashkeel automatically.
- Idempotent: safe to re-run (re-runs clean and refresh helpers/triggers; no content is deleted).

1. In Supabase Dashboard -> SQL Editor, run `supabase/migrations/089_no_arabic_diacritics.sql`
   (after 088; idempotent and safe to re-run). Note: this trigger cleans rows written after it runs;
   if new tables are created later with text/JSON columns and you want the same guard, re-run 089.
2. Verify (SQL Editor):
   ```sql
   -- triggers installed on tables with text/json columns
   select count(*) from pg_trigger
    where tgname = 'zz_strip_arabic_diacritics' and not tgisinternal;
   -- expect > 0 (every public base table with text/json/jsonb columns)
   -- spot-check the lab copy is now plain (no tashkeel)
   select title, body from tasks
    where room_id = (select id from rooms where slug = 'engineering-drawing-tools') and position = 4;
   ```
3. Optional full scan (SQL Editor): generate one query per text/json column with
   `select format('select %L as col, count(*) from public.%I where %I::text ~ %L', ...)` over
   `information_schema.columns`, or spot-check any table with
   `select count(*) from public.<table_name> where <column_name>::text ~ U&'[\0610-\061A\064B-\065F\0670\06D6-\06ED]';`
   — expect 0.
