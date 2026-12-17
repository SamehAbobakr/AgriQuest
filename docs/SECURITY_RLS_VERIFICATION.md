# AgriQuest — Security & RLS Verification

**Date:** 2026-12-17
**Scope:** migration 035 (leaderboard cache) and 036 (query optimisation) security properties, regression check of the
existing RLS model, live low-volume read-only probes, and review of the two Cloudflare Pages Functions.

**Method:** (1) static review of every `create policy`, `revoke`/`grant`, `security definer` and function
`search_path` in `supabase/migrations` 001–036; (2) in-process Postgres (PGlite) harness that emulates Supabase
(`auth` schema, `auth.uid()`, roles `anon` / `authenticated` / `service_role`, default privileges) and executes the
real migrations; (3) `tests/db/upgrade.test.mjs` behavioural checks, including an end-to-end write flow;
(4) a few **read-only**, unauthenticated requests to the live project with the publishable key (no writes, no SQL
executed on production). Evidence: `artifacts/test-db-final.txt`, `artifacts/live-supabase-probe.json`.

> Nothing in this report claims that migrations 035/036 are live. The live probes confirm they are **not** applied yet
> (`leaderboard_cache` → `PGRST205`, `refresh_leaderboard_cache` → `PGRST202`).

---

## 1. What changed in the security surface

| Object | Change | Access after migration | Verified by |
|---|---|---|---|
| `leaderboard_cache` | new table | RLS **enabled**, **no policies**, `revoke all … from public, anon, authenticated` | `upgrade.test.mjs`: direct `select` as anon/authenticated raises `permission denied`; grants check |
| `leaderboard_cache_meta` | new table | same | same |
| `refresh_leaderboard_cache()` | new `security definer`, `set search_path = public` | `revoke … from public, anon, authenticated`; `grant execute … to service_role` only when the role exists | `upgrade.test.mjs`: callable as `service_role`, denied to clients; grants check |
| `_leaderboard_live(text, int)` | previous `leaderboard` body kept as fallback | `revoke … from public, anon, authenticated` | grants check (internal helper, not callable via PostgREST by clients) |
| `leaderboard(text, int)` | rewritten to read the cache | `revoke … from public, anon`; `grant execute … to anon, authenticated` (unchanged exposure) | equivalence tests + live probe (8/8 HTTP 200 as anon) |
| `path_map(text)` | rewritten set-based | `revoke … from public`; `grant … to anon, authenticated` (unchanged) | equivalence tests + grants check |
| `paths_overview()` | rewritten single-pass | `revoke … from public`; `grant … to anon, authenticated` (unchanged) | equivalence tests + grants check |
| `badge_status(uuid)` | rewritten CTE | `revoke … from public, anon`; `grant … to anon, authenticated` (unchanged; `p_user` was already accepted) | equivalence tests + grants check |
| `_award_badges(uuid)` | rewritten to skip earned badges | `revoke … from public, anon, authenticated` (unchanged) | equivalence test + grants check |
| 9 indexes (036) | new indexes | no privilege change | schema check |
| `analyze` (036) | statistics refresh | no privilege change | — |

Every `security definer` function introduced or replaced keeps `set search_path = public` and qualifies its
references, so the cache tables and `auth.uid()` cannot be hijacked through a caller-controlled search path.

**Privilege model for the cache:** the cache tables are reachable only inside `security definer` functions. The
browser (anon or authenticated) can only call `leaderboard()`, which returns `{rows, me}` with the same row keys as
before. There is no client-callable way to write the cache directly; `refresh_leaderboard_cache()` is for
`service_role`/`postgres` (SQL Editor or a scheduled job).

**Refresh concurrency safety:** `refresh_leaderboard_cache()` takes `pg_try_advisory_xact_lock(7420035001)` for the
duration of the refresh transaction. Concurrent callers get `{refreshed:false, reason:"busy"}` and the public
`leaderboard()` keeps serving the previous snapshot. Refresh deletes and upserts cache rows and stamps
`leaderboard_cache_meta.refreshed_at` in the same transaction, so readers never observe a half-refreshed snapshot
(migration runs in one transaction; meta is updated atomically with the rows).

`leaderboard()` logic:

1. Reads `refreshed_at` for the requested period.
2. If missing or older than 30 s → calls `refresh_leaderboard_cache()`; if that returns busy/fails or meta is still
   missing → falls back to `_leaderboard_live(period, limit)`.
3. Serves the top `v_limit` rows from the cache (`v_limit := least(greatest(p_limit,1),100)`, null → 1, matching the
   original `GREATEST`/`LEAST` semantics) and computes `me` from the caller's `auth.uid()` against the full cached
   ranking for that period.

---

## 2. Existing RLS model — regression check

No existing policy, grant or security-definer function outside the table above was changed. Snapshot of the model
(from migrations 001-034, now stored as the squashed `000_baseline_001_034.sql`):

| Table | Client access (RLS) |
|---|---|
| `levels`, `domains`, `specializations`, `badges`, `room_prereqs`, `certificate_settings`, `user_badges` (read), `follows` (read) | `select` public (`using (true)`); admin-managed tables via `is_admin()` policies |
| `paths`, `rooms`, `modules` | `select` only when `published` |
| `tasks` | `select` when in a **published** room (migration 015); `tasks.main_answer` is a **boolean flag** ("this task has a main answer"), not an answer key |
| `task_questions` | `select` only for questions of tasks in published rooms (migration 030); no answer column on this table |
| `task_answers`, `task_question_answers` | RLS enabled; **no client policies** → answer keys are unreadable by anon/authenticated (admin only via `is_admin()` policies on `task_question_answers`, service/definer functions for scoring) |
| `profiles` | public read; `update` only `id = auth.uid()` (XP/level/role are protected in practice by column usage through RPCs/admin routes — unchanged from baseline) |
| `room_joins`, `attempts`, `task_completions`, `score_ledger`, `question_completions`, `certificates` | `select` only `user_id = auth.uid()` (admins additionally read `score_ledger`/`certificates` via `is_admin()`) |
| `saved_rooms` | select/insert/delete only rows with `user_id = auth.uid()` |
| `follows` | public read; insert only `follower_id = auth.uid()`; delete only own follow edge |
| `question_attempts` | no direct policy; written inside `security definer` RPCs only (unchanged) |

Writes to progress tables go through `security definer` RPCs (`join_room`, `submit_answer`, `submit_lab`,
`submit_question`, etc.) which check `auth.uid()`, room join, prerequisites and published/unavailable state
server-side. The load-test/PGlite end-to-end check exercised `join_room` → `submit_answer` (correct, repeated) →
badge award → `refresh_leaderboard_cache()`:

* first correct submission awarded points once;
* repeat submission awarded **0** points and created no duplicate `score_ledger` row (`uq_ledger_task` /
  `uq_ledger_room` partial unique indexes still hold; verified by the test and available as
  `load-tests/sql/verify_no_duplicate_scoring.sql`);
* the badge was granted once and the leaderboard refresh reflected the score.

---

## 3. PGlite behavioural checks (19/19 pass)

`npm run test:db` → `artifacts/test-db-final.txt`:

```
Applied 3 migration files (squashed 001-034 baseline + 035 + 036); public tables: 28
Public functions: 36
…
Equivalence (pre-036 vs post-036, same data):            7 checks ok
Cache correctness and lifecycle:                         8 checks ok
Schema / grants / idempotency:                           4 checks ok
19/19 checks passed.
```

Security-relevant checks specifically:

* `cache contains ranked rows for all three periods and is not directly readable by clients` — anon and
  authenticated `select` on both cache tables are denied.
* `refresh_leaderboard_cache is callable by service_role, idempotent and reports zero changes when idle` — and not
  callable by clients (covered by the grants check).
* `grants: public RPCs executable by clients, internals and cache tables not`.
* `fallback: an empty cache meta returns the live result and repopulates the cache` — an empty cache never returns an
  error or partial data.
* `end-to-end write flow still works with new functions: join -> submit_answer -> badge -> leaderboard`.
* `re-applying 035 + 036 is safe and keeps cached data consistent`.

The same SQL scripts bundled for operators (`load-tests/sql/write_test_seed.sql`, `verify_no_duplicate_scoring.sql`,
`write_test_teardown.sql`) were also executed against the PGlite harness: seed is idempotent (3 tasks on re-run),
the verification script runs clean, and teardown leaves 0 synthetic rooms/paths.

---

## 4. Live probes (read-only, unauthenticated, publishable key)

Executed with the key from `.env` (publishable/anon only; never printed). No production data was written.

### 4.1 Public reads used by the app

| Endpoint | HTTP | Result |
|---|---|---|
| `GET levels?select=*` | 200 | 10 rows |
| `GET rooms?…&published=eq.true` | 200 | 5 rows |
| `GET paths?…&published=eq.true` | 200 | 4 rows |
| `GET modules?…&published=eq.true` | 200 | 1 row |
| `RPC path_map(p_slug)` | 200 | rooms=0, modules=0 for the first published path (existing data shape) |
| `RPC paths_overview()` | 200 | 4 paths |
| `RPC badge_status()` | 200 | array |
| `RPC leaderboard(period, limit)` | 200 | 8/8 calls OK, 3 ranked rows, `me` absent for anon |

The 404s seen on a first probe attempt (`rpc/levels`, `rpc/rooms`, `rpc/path_map` without `p_slug`) were a probe
mistake (those are table reads / a parameterised RPC), not a product issue — verified in the second probe.

### 4.2 Denied / not-yet-deployed endpoints

| Request (anon) | Response | Meaning |
|---|---|---|
| `GET leaderboard_cache` | `404 PGRST205` | table does not exist yet in production → 035 not applied. After 035 it should be `401 42501` (permission denied) as verified in PGlite |
| `GET leaderboard_cache_meta` | `404 PGRST205` | same |
| `POST rpc/refresh_leaderboard_cache` | `404 PGRST202` | function not deployed yet; after 035 it is revoked from anon/authenticated |
| `GET task_answers` | `401 42501` | answer key table unreadable by anon ✔ |
| `GET task_question_answers` | `401 42501` | sub-question answer key table unreadable by anon ✔ |
| `GET score_ledger` | `401 42501` | other users' points unreadable ✔ |
| `GET room_joins` | `401 42501` | other users' joins unreadable ✔ |
| `GET tasks` | `200` | intentional: published-room task content is public; answer keys live elsewhere ✔ |

---

## 5. Cloudflare Pages Functions review

### `functions/api/upload.js`

No code change was required; behaviour locked in with 8 unit tests (`tests/unit/uploadFunction.test.js`,
`// @vitest-environment node`):

* unauthenticated → 401 `auth required`;
* avatar uploads are stored under `avatars/<uid>/<uuid>.<ext>` and old avatar pruning lists only
  `avatars/<uid>/` with `list({ prefix: `${folder}/` })` and deletes older objects keeping the newest 3 —
  **per-user scoped**, no cross-user deletion;
* content folders (`rooms/`, `paths/`, `tasks/`, `labs/`, …) require an admin profile (`is_admin` via the caller's
  JWT + anon key);
* folder names that do not match the allow-list (including `..` / slash traversal attempts) fall back to `misc/`;
* MIME allow-list and size caps (1 MB avatars, 5 MB content) enforced before writing to R2;
* the Supabase `service_role` key is **not** referenced anywhere in `functions/`; only `SUPABASE_URL` and
  `SUPABASE_ANON_KEY` are used.

### `functions/verify/[code].js` (Open Graph injection for certificate links)

* Validates the code format (`^AGQ-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$`) before any upstream call.
* Escapes every interpolated value with an HTML entity encoder; revokes/unknown codes/errors fall through to the
  plain SPA shell.
* Calls only the public `verify_certificate` RPC with the anon key. No secrets in responses.

---

## 6. Secret-handling review

* `.env` contains only `VITE_SUPABASE_URL` and a publishable `sb_pub…` key. `.env`, `.dev.vars` are in
  `.gitignore`; `.env.example`/`.dev.vars.example` hold placeholders.
* No `service_role` key in source, build output, tests, load-test scripts or docs. `load-tests/setup-users.mjs`
  reads `SUPABASE_SERVICE_ROLE_KEY` from the process environment only and never writes or logs it; the k6 scripts
  accept only the anon key.
* `scripts/loadtest.mjs` refuses non-localhost URLs without `--yes` and never prints headers/keys.
* Live probe scripts were removed from `artifacts/` after use; saved evidence contains only timings, statuses and row
  counts.

---

## 7. Residual risks & recommendations (not changed here)

| Risk | Recommendation |
|---|---|
| No rate limiting on `/auth/v1/token` (login/signup) or `rpc/submit_*` | Add Cloudflare WAF rate-limiting rules (e.g. 10 login attempts/min/IP, 60 RPC writes/min/user), enable Supabase Auth rate limits / CAPTCHA. Requires dashboard access. |
| No CSP | Add a `Content-Security-Policy` header once third-party origins are whitelisted (`fonts.googleapis.com`, `fonts.gstatic.com`, `*.supabase.co`, R2 public host). Needs testing in report-only mode first. |
| `supabase/reset_now.sql` in the repo | Destructive reset script — **removed in the cleanup campaign** (same day). Never run it against production; rotate anything it touched. |
| `leaderboard_cache` refresh runs inside the caller's `leaderboard()` request when stale | Cost is bounded to one caller per 30 s and the work is indexed by the new covering index. For very large ledgers, schedule `refresh_leaderboard_cache()` with `pg_cron` and lower the TTL window in a later migration (see `SCALABILITY_READINESS.md`). |
| Profiles: public read + own-row update policy | Pre-existing design. XP/level should only be mutated by definer RPCs/triggers; verify no client code updates `profiles.xp`/`role` directly (existing admin screens rely on RLS). Consider a trigger/column-level guard in a future migration. |
| `functions/verify/[code].js` fetches upstream on every link preview | Low volume (social crawlers only); failures fall back to the plain page. No action needed. |
| Legacy R2 objects outside `avatars/<uid>/` | Not pruned automatically; optional one-off cleanup after listing the bucket. |

---

## 8. Verdict

* No RLS policy was weakened or disabled; no business rule or validation was bypassed.
* New cache objects are private to `security definer` functions and to `service_role` for explicit refresh.
* Equivalent outputs for `leaderboard`, `path_map`, `paths_overview`, `badge_status`, `_award_badges` were proven on
  real Postgres semantics, including error and edge cases (`bad period`, null/out-of-range limits, ties, deletions).
* Live probes confirm answer keys and other users' progress remain unreadable anonymously.
* **Open item:** re-run the `§4.2` denied checks after applying 035/036 to production and confirm the two cache tables
  return 401/403 and `refresh_leaderboard_cache` is denied to anon.
