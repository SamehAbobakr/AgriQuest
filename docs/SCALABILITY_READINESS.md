# AgriQuest — Scalability Readiness

**Date:** 2026-12-17
**Target:** sustain the 10 → 1000 virtual-user progressive load profile with error rate < 1 %, API p95 < 2 s, no lost
progress, no duplicate scoring and no unauthorized access.

**Verdict in one line:** after applying migrations 035/036 and deploying `public/_headers`, the application layer and
schema are ready for the k6 escalation; the remaining ceilings are operational (Supabase compute/connection limits,
rate limiting, observability, backup policy), which require dashboard access and are listed as manual actions.

---

## 1. Readiness matrix

| Dimension | State before | State after (delivered) | Remaining risk / owner |
|---|---|---|---|
| Leaderboard read path | Full `score_ledger` aggregation on every RPC call | Snapshot cache refreshed at most every 30 s; reads are an indexed range scan of ≤ ranked users; concurrent refreshes suppressed by advisory lock; stale-serve + live fallback | Refresh cost grows with ledger size: one scan per 30 s max. For very large ledgers enable the optional `pg_cron` schedule (§4) |
| Catalogue / room / map reads | Correlated subqueries per room; badges re-queried per badge | Set-based CTE rewrites + 9 missing FK/covering indexes (036) | Verify plans after apply with `EXPLAIN (ANALYZE, BUFFERS)` on production-sized data |
| Write path (join / submit) | `_award_badges` evaluated every badge on every call; unindexed FK checks | Only active, unearned badges evaluated; FK checks indexed; duplicate scoring still blocked by unique partial indexes | `room_joins` and `score_ledger` grow monotonically; archive/retention is a future product decision |
| Browser request volume | Every page visit re-fetched static references; duplicate auth profile fetch; Dashboard 11 requests each time | In-memory TTL cache with in-flight dedupe (static 5 min, content 60 s, leaderboard 10 s per caller); learner data never cached; AuthContext single fetch per user; Room 2 round trips; PathDetail parallel | In-memory cache is per tab (by design, no PII persisted). Cold visits still hit the backend |
| Static delivery | No `_headers`, blocking Google Fonts CSS | Immutable 1-year hashed assets, 7-day lab media, 1-day images, revalidating HTML; non-blocking fonts with `display=swap`; security headers | CDN absorbs arbitrary static load; origin is Cloudflare Pages |
| Auth | Duplicate profile load; race on user switch | Deduped, sequence-guarded, deferred callback, retry + timezone preserved | GoTrue password-grant rate limits and connection cost: use pre-issued sessions in k6 (the suite logs in once per VU and refreshes near expiry) |
| Load testing | One arrival-rate script for static/leaderboard | 10-flow k6 suite + progressive runner with abort thresholds + write-flow verification SQL | k6 is not installed in this environment; escalation must be executed by the operator (`LOAD_TESTING.md`) |
| Observability | None configured in repo | k6 summary JSON per step; in-memory cache behaviour covered by unit tests (the diagnostic `getCacheStats`/`resetCacheStats` exports were removed in the cleanup campaign) | Enable Supabase logs/alerts, Cloudflare analytics, uptime check; add RUM/Web Analytics if desired |
| Backups / DR | Supabase plan defaults | No schema change breaks existing backups; new tables are ordinary public tables | Confirm plan backup/PITR retention; test a restore on staging |
| Security controls | RLS on all tables; no rate limiting or CSP | Unchanged RLS; cache tables private; size/MIME checks on upload; `_headers` hardening | Cloudflare WAF/rate limiting for `/auth/v1` and write RPCs; optional CSP |

---

## 2. Capacity model (why the new shape holds at 1000 VUs)

### 2.1 Leaderboard

Let `L` = rows in `score_ledger`, `U` = distinct ranked profiles.

* **Before:** every `leaderboard()` call reads/scans `L`, ranks with 3 window functions, joins profiles, counts
  `room_joins` per ranked row. Cost per call = `O(L log L + U)`. The page calls it on load, on each period switch,
  and Dashboard calls it too.
* **After:** at most one refresh per 30 s does the aggregation. Every other call reads the requested period's top
  `limit ≤ 100` rows via the primary-key/index range on `(period, rnk, username)` plus one lookup for the caller's
  `me` row. Cost per call ≈ `O(limit + log U)`, effectively independent of `L`. The refresh itself benefits from
  the covering index `score_ledger_created_user_points_idx(created_at, user_id) INCLUDE (points)` (036).
* **Client:** 10 s per-caller TTL removes repeated tab-switch calls within the same tab.

Expected steady-state refresh load at 1000 VUs: the browser TTL and 30 s server TTL bound refreshes to ~2 per
minute regardless of request rate.

### 2.2 Request fan-out per page

| Page | Requests per cold visit | Per warm visit (within TTL) |
|---|---|---|
| Dashboard | 4 cached references + 6 learner RPC/queries + `path_map` = 11 | 6 learner + `path_map` = 7 |
| Leaderboard | 2 (`levels` + `leaderboard`) | 1 the first time a period is opened; 0 when re-opening a cached period within 10 s |
| Room | room + embedded tasks, then parallel batch (up to 7 reads/RPCs) | same (learner data must stay fresh) |
| Path detail | `path_map` + `my_certificates` in parallel | same |
| Paths / Modules / Landing | cached catalogue reads + learner progress | catalogue served from cache |

Learner-specific data (`room_joins`, `saved_rooms`, `task_completions`, `question_completions`, `my_answers`,
`paths_overview`, `path_map`, `activity_calendar`, `badge_status`, `my_certificates`, profile rows) is deliberately
**not** cached, so progress is never stale or leaked between accounts; `clearCache()` runs on sign-out.

### 2.3 Database connections

Browsers talk to PostgREST/GoTrue/Realtime over HTTPS; each Supabase project has a bounded PostgREST connection
pool. 1000 k6 VUs are mostly concurrent HTTP requests, not 1000 Postgres sessions: k6 VUs spend time in think time
(1–3 s) and each iteration issues a handful of requests. Still, at the 500/1000 VU steps watch in the Supabase
dashboard:

* PostgREST pool saturation / `PGRST` 5xx or timeouts;
* DB CPU and active connections;
* GoTrue `/token` latency (only hit on first iteration and refresh).

If PostgREST saturates, options in order of cost: raise the Supabase compute tier (paid plan decision), reduce
per-iteration request count further (server-side combined RPCs), or add Cloudflare Worker caching for anonymous
catalogue GETs (not required for the 1000-VU target based on the profile above).

---

## 3. Load-test stop rules & escalation handling

The k6 suite enforces, per step:

* `http_req_failed < 1 %`;
* `http_req_duration p(95) < 2 s`;
* `checks > 99 %`;
* abort on threshold failure after a 10 s grace period.

`load-tests/run-progressive.mjs` runs 10 → 50 → 100 → 200 → 500 → 1000 VUs as separate `k6 run` invocations and
stops at the first non-zero exit (threshold failure), saving `artifacts/loadtest/progressive-summary.json` with
per-step metrics and the failed thresholds. Write-flow correctness (no lost progress, no duplicate scoring, anon
rejection) is checked in-flow and by the post-run SQL in `load-tests/sql/verify_no_duplicate_scoring.sql` (staging
only).

**If a step fails, do this before escalating:**

| Symptom | Likely cause | Action |
|---|---|---|
| p95 grows with VUs, errors `PGRST` / timeouts | PostgREST pool / DB CPU | Check Supabase DB metrics; confirm 035/036 applied; check slow queries; consider compute tier or pg_cron refresh |
| Errors at `/auth/v1/token` | GoTrue rate limit | Raise Supabase Auth rate limit within plan, or reduce login frequency (sessions already cached per VU) |
| Errors only on write flow | Row-level contention on `room_joins` / `score_ledger` unique index for hot tasks | Ensure each VU maps to a distinct synthetic user and spread tasks (`LOADTEST_TASK_IDS`), keep `LOADTEST_USERS` ≥ VUs |
| 429/5xx from Cloudflare edge | Hosting plan/WAF rule | Check Pages/WAF analytics; static assets should never 5xx (CDN) |
| `leaderboard` p95 high right after step starts | First refresh after 30 s TTL happened inside that request | Pre-warm with `select refresh_leaderboard_cache();`, or schedule it every 30 s via `pg_cron` (§4) |

---

## 4. Optional: schedule the leaderboard refresh (recommended at higher data volumes)

The public RPC refreshes lazily when its snapshot is older than 30 s, so the cache works without any scheduler. If
you prefer never to pay refresh cost inside a user request, enable `pg_cron` (available on Supabase) and run the
refresh every 30 s; `leaderboard()` will then always find a fresh snapshot:

```sql
-- Optional; run once in the SQL Editor after migration 035 is applied.
create extension if not exists pg_cron;

select cron.schedule(
  'refresh-leaderboard-cache',
  '*/30 * * * * *',            -- every 30 seconds (cron with seconds field)
  $$ select public.refresh_leaderboard_cache(); $$
);
```

Verify with `select * from cron.job;` and `select * from cron.job_run_details order by start_time desc limit 5;`.
To remove: `select cron.unschedule('refresh-leaderboard-cache');`. The refresh takes an advisory lock, so overlap
with a lazy refresh from `leaderboard()` is harmless (`{refreshed:false, reason:"busy"}`).

Also consider after measuring with real data sizes:

```sql
-- Faster weekly/monthly scans if the ledger is large and mostly older than 30 days.
-- (036 already adds score_ledger(created_at, user_id) INCLUDE (points).)
-- Vacuum/analyze are handled by autovacuum; 036 runs ANALYZE once after creating indexes.
```

---

## 5. R2 / media

* Avatars: per-user prefix `avatars/<uid>/`, pruning keeps the newest 3 (unit-tested). Remaining cost is read
  bandwidth through the R2 public URL; Cloudflare caches at the edge. No change needed for 1000 VUs.
* Content images: uploaded by admins under fixed folders with 1–5 MB caps; lab media under `/labs/*` is static on
  Pages and cached for 7 days (`stale-while-revalidate=1d`).
* Legacy objects outside the per-user prefix are not pruned automatically (manual bucket audit if desired).

---

## 6. Monitoring & alerting checklist (manual, dashboard access required)

| Where | What | Suggested threshold |
|---|---|---|
| Supabase → Reports / Logs | DB CPU, memory, active connections, PostgREST 5xx, slow queries (`pg_stat_statements`) | Warn CPU > 70 % for 5 min; any sustained PostgREST 5xx |
| Supabase → Auth | `/token` error rate, signup rate | Alert on spikes (abuse signal) |
| Cloudflare Pages | Requests, 4xx/5xx, bandwidth | Alert on 5xx > 0 for 5 min |
| Cloudflare WAF | Rate-limit events for `/auth/v1` and RPC write paths | Review daily |
| Uptime check | `GET /` and `POST /rest/v1/rpc/leaderboard` | 2 regions, 1 min, alert on 2 failures |
| Load tests | Store `artifacts/loadtest/*.json` per run + date | Compare p95/error across runs |
| Backups | Confirm Supabase automated backup/PITR retention on the current plan; do one restore drill to a staging project | Quarterly |

---

## 7. Future scaling levers (in rough cost/benefit order)

1. **Apply 035/036 and deploy `_headers`** — done in code; manual apply pending.
2. **pg_cron refresh** (§4) — removes the periodic latency spike from user requests.
3. **Rate limiting/WAF + CSP** — protects GoTrue and write RPCs from abuse.
4. **Server-side composite RPC for the Dashboard** — would cut the 6 learner requests to 1–2; only worthwhile if
   the k6 Dashboard flow becomes the bottleneck (not expected at 1000 VUs with current fan-out).
5. **Cloudflare custom cache rules for anonymous catalogue GETs** — PostgREST supports `Cache-Control` via a
   Worker proxy; more moving parts, only if catalog reads dominate.
6. **Self-host fonts** — removes a third-party dependency; requires adding font binaries to the repo.
7. **Partition/archive `score_ledger` and `room_joins`** — only if tables reach millions of rows; the cache already
   decouples leaderboard read latency from ledger size.
8. **Supabase compute tier** — paid decision; take it only if measured CPU/connection limits are the ceiling.

---

## 8. Readiness conclusion

| Requirement | Status |
|---|---|
| Error rate < 1 % at target load | Enforced by k6 thresholds; expected pass at 10–200 VUs on any plan, 500–1000 VUs must be verified against the project's plan limits |
| API p95 < 2 s | Local static baseline p95 7.7 ms; live Supabase tiny-payload baseline ~176–197 ms (dominated by network); leaderboard is now O(top-N) instead of O(ledger) |
| No lost progress | Learner reads stay uncached; writes happen inside transactional RPCs; AuthContext no longer races; Room guards stale responses with `loadSeq` |
| No duplicate scoring | Existing unique indexes + verified by PGlite end-to-end test and the post-run SQL script |
| No unauthorized access | RLS unchanged; cache private; anon rejected by write RPCs; live anon probes deny answer keys/ledger/joins |
| UI preserved (Arabic RTL) | No CSS redesign; Leaderboard markup/classes incl. mobile cards unchanged; tests assert RTL markup/podium rows |

**Not yet proven:** k6 results at any VU level (k6 binary unavailable here) and production behaviour after 035/036
(must be applied via SQL Editor). Both are documented step-by-step in `MANUAL_ACTIONS.md`; do not report load-test
numbers until those runs exist.
