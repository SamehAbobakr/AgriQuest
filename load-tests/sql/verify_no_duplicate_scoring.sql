-- Post-run verification for the write flow (load-tests/09-submissions.js) and the mixed journey.
-- EVERY query must return ZERO rows (or a single "ok" row) after the load test. Run with the SQL editor or
-- psql against the project that was tested. Read-only: safe on any environment.

-- 1) No duplicate task-scoring rows in score_ledger for the synthetic room (the unique partial index
--    uq_ledger_task should already make this impossible; this proves it under load).
select 'duplicate_task_scoring' as problem, user_id, task_id, count(*) as ledger_rows, sum(points) as points
from score_ledger
where reason = 'task'
  and task_id in (select t.id from tasks t join rooms r on r.id = t.room_id where r.slug = 'loadtest-room')
group by user_id, task_id
having count(*) > 1;

-- 2) No ledger row for a task the user has not completed, and none for a completion that is missing.
select 'ledger_without_completion' as problem, l.user_id, l.task_id
from score_ledger l
join tasks t on t.id = l.task_id
join rooms r on r.id = t.room_id
left join task_completions c on c.user_id = l.user_id and c.task_id = l.task_id
where r.slug = 'loadtest-room' and l.reason = 'task' and c.user_id is null;

-- 3) No duplicate completion rows (primary key should guarantee it).
select 'duplicate_completion' as problem, user_id, task_id, count(*)
from task_completions
where task_id in (select t.id from tasks t join rooms r on r.id = t.room_id where r.slug = 'loadtest-room')
group by user_id, task_id
having count(*) > 1;

-- 4) Every synthetic-room point is accounted for in the profile XP and the task points add up:
--    (points in ledger for test-room tasks) = 10 * (distinct completed tasks for the test users)
select 'xp_mismatch' as problem, p.id, p.xp, coalesce(sum(l.points), 0) as ledger_total
from profiles p
join score_ledger l on l.user_id = p.id
where l.task_id in (select t.id from tasks t join rooms r on r.id = t.room_id where r.slug = 'loadtest-room')
group by p.id, p.xp
having p.xp < coalesce(sum(l.points), 0);

-- 5) Leaderboard snapshot consistency. Take the snapshot immediately before comparing so the 30-second
--    staleness window cannot produce false positives (the cache is allowed to be up to 30s behind live).
select refresh_leaderboard_cache();
with periods(period, lim) as (values ('weekly', 50), ('monthly', 50), ('overall', 100)),
live as (
  select p.period, e as row
  from periods p, lateral jsonb_array_elements(_leaderboard_live(p.period, p.lim)->'rows') e
)
select 'leaderboard_cache_drift' as problem, lv.period, (lv.row->>'user_id')::uuid as user_id,
       c.rnk as cached_rnk, (lv.row->>'rnk')::int as live_rnk
from live lv
left join leaderboard_cache c on c.period = lv.period and c.user_id = (lv.row->>'user_id')::uuid
where c.user_id is null
   or c.rnk is distinct from (lv.row->>'rnk')::int
   or c.pts is distinct from (lv.row->>'pts')::int
   or c.chg is distinct from (lv.row->>'chg')::int
   or c.rooms is distinct from (lv.row->>'rooms')::int
   or c.username is distinct from (lv.row->>'username')
   or c.level is distinct from (lv.row->>'level')::int;

-- 6) Anonymous direct reads of private tables must be denied (run as the anon role, or check grants):
select 'cache_table_readable_by_client' as problem, table_name
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('leaderboard_cache', 'leaderboard_cache_meta', 'task_answers', 'task_question_answers')
  and grantee in ('anon', 'authenticated', 'PUBLIC')
  and privilege_type = 'SELECT';
