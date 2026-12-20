-- ============================================================================
-- AgriQuest — consolidated migrations 035..057 (merged verbatim, in order, from 23 separate files)
-- ============================================================================
-- Same idea as 000_baseline_001_034.sql: fewer files, same SQL. Nothing was rewritten.
--  * Your live project already has 035..057 applied: do NOT run this file there. Run only what is newer
--    (058, 059, ...). If one of the sections below was never applied to your project, copy just that section
--    (from its "BEGIN" line to its "END" line) into the SQL Editor.
--  * Fresh database: run 000_baseline_001_034.sql, then this file, then 058 and every newer file in order.
--  * Each section is delimited by  -- >>> BEGIN <old file name> >>>  /  -- <<< END <old file name> <<<
-- ============================================================================

-- >>> BEGIN 035_leaderboard_cache.sql >>>
-- 035: Cached leaderboard (performance).
-- The original leaderboard() aggregated the whole score_ledger on every call (three times per page load
-- when users switch tabs, and again from the dashboard). At scale that is a full scan + window sort per request.
--
-- Design:
--   * leaderboard_cache keeps the fully ranked rows for weekly / monthly / overall (all ranked users, not just top 100).
--   * refresh_leaderboard_cache() recomputes all three periods in one transaction under an advisory lock.
--   * leaderboard() serves rows + "me" from the cache; when the snapshot is older than 30 seconds one caller
--     refreshes it (pg_try_advisory_xact_lock, so concurrent callers keep reading the previous snapshot instead
--     of piling up) and everybody else keeps reading the last good snapshot.
--   * Ranking, tie-break, 24h change, room count, output JSON shape, p_limit clamp and grants are unchanged.
--   * Cache tables have RLS enabled, no policies and no grants to anon/authenticated: only the SECURITY DEFINER
--     functions touch them. refresh_leaderboard_cache() is callable by service_role/postgres only.
--
-- Safe to run more than once. Run after 034.

create table if not exists leaderboard_cache (
  period text not null check (period in ('weekly', 'monthly', 'overall')),
  user_id uuid not null,
  rnk int not null,
  pts int not null,
  chg int,
  username text not null,
  avatar_url text,
  level int not null,
  rooms int not null,
  primary key (period, user_id)
);

-- Serves `where period = ? order by rnk, username limit ?`.
create index if not exists leaderboard_cache_period_rank_idx
  on leaderboard_cache(period, rnk, username);

create table if not exists leaderboard_cache_meta (
  period text primary key check (period in ('weekly', 'monthly', 'overall')),
  refreshed_at timestamptz not null default now()
);

alter table leaderboard_cache enable row level security;
alter table leaderboard_cache_meta enable row level security;

revoke all on table leaderboard_cache, leaderboard_cache_meta from public, anon, authenticated;

-- Internal helper: the exact pre-035 live calculation. Used only as a safety net if the cache has never been
-- populated (for example the very first concurrent requests racing with the initial refresh).
create or replace function _leaderboard_live(p_period text, p_limit int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  start_ts timestamptz;
  res jsonb;
begin
  start_ts := case p_period
    when 'weekly' then date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
    when 'monthly' then date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
    else '-infinity'::timestamptz end;
  with s_now as (
         select user_id, sum(points)::int s, max(created_at) last_at
         from score_ledger where created_at >= start_ts group by 1 having sum(points) > 0),
       s_prev as (
         select user_id, sum(points)::int s, max(created_at) last_at
         from score_ledger where created_at >= start_ts and created_at < now() - interval '1 day'
         group by 1 having sum(points) > 0),
       r_now as (select user_id, s, row_number() over (order by s desc, last_at, user_id) rk from s_now),
       r_prev as (select user_id, row_number() over (order by s desc, last_at, user_id) rk from s_prev),
       j as (
         select n.user_id, n.rk as rnk, n.s as pts, (p.rk - n.rk)::int as chg,
                pr.username, pr.avatar_url, pr.level,
                (select count(*) from room_joins rj where rj.user_id = n.user_id) as rooms
         from r_now n
         left join r_prev p using (user_id)
         join profiles pr on pr.id = n.user_id)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(o order by o.rnk, o.username)
                      from (select * from j order by rnk, username limit p_limit) o), '[]'::jsonb),
    'me', (select to_jsonb(j) from j where user_id = uid)) into res;
  return res;
end $$;

revoke execute on function _leaderboard_live(text, int) from public, anon, authenticated;

-- Recompute all three cached leaderboards. Only one session can run it at a time; concurrent callers get
-- {refreshed:false, reason:"busy"} immediately. The refresh is a diff: only rows whose values changed are
-- updated and only rows that dropped out of the ranking are deleted, so a quiet refresh writes almost nothing
-- (no truncate, no table rewrite, and MVCC keeps the previous snapshot readable by concurrent requests).
create or replace function refresh_leaderboard_cache()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_now timestamptz := now();
  v_period text;
  v_start timestamptz;
  v_rows int;
  v_upserted int;
  v_deleted int;
  v_total int := 0;
  v_changed int := 0;
begin
  -- Application-wide advisory lock key; released automatically at transaction end.
  if not pg_try_advisory_xact_lock(7420035001::bigint) then
    return jsonb_build_object('refreshed', false, 'reason', 'busy');
  end if;

  foreach v_period in array array['weekly', 'monthly', 'overall'] loop
    v_start := case v_period
      when 'weekly' then date_trunc('week', v_now at time zone 'UTC') at time zone 'UTC'
      when 'monthly' then date_trunc('month', v_now at time zone 'UTC') at time zone 'UTC'
      else '-infinity'::timestamptz end;

    with s_now as (
           select user_id, sum(points)::int s, max(created_at) last_at
           from score_ledger where created_at >= v_start group by 1 having sum(points) > 0),
         s_prev as (
           select user_id, sum(points)::int s, max(created_at) last_at
           from score_ledger where created_at >= v_start and created_at < v_now - interval '1 day'
           group by 1 having sum(points) > 0),
         r_now as (select user_id, s, last_at, row_number() over (order by s desc, last_at, user_id) rk from s_now),
         r_prev as (select user_id, row_number() over (order by s desc, last_at, user_id) rk from s_prev),
         room_counts as (select user_id, count(*)::int rooms from room_joins group by user_id),
         new_rows as (
           select n.user_id, n.rk::int as rnk, n.s as pts, (p.rk - n.rk)::int as chg,
                  pr.username, pr.avatar_url, pr.level, coalesce(rc.rooms, 0) as rooms
           from r_now n
           left join r_prev p using (user_id)
           join profiles pr on pr.id = n.user_id
           left join room_counts rc on rc.user_id = n.user_id
         ),
         up as (
           insert into leaderboard_cache(period, user_id, rnk, pts, chg, username, avatar_url, level, rooms)
           select v_period, user_id, rnk, pts, chg, username, avatar_url, level, rooms from new_rows
           on conflict (period, user_id) do update
             set rnk = excluded.rnk, pts = excluded.pts, chg = excluded.chg,
                 username = excluded.username, avatar_url = excluded.avatar_url,
                 level = excluded.level, rooms = excluded.rooms
             where (leaderboard_cache.rnk, leaderboard_cache.pts, leaderboard_cache.chg,
                    leaderboard_cache.username, leaderboard_cache.avatar_url,
                    leaderboard_cache.level, leaderboard_cache.rooms)
                   is distinct from
                   (excluded.rnk, excluded.pts, excluded.chg,
                    excluded.username, excluded.avatar_url,
                    excluded.level, excluded.rooms)
           returning 1
         ),
         del as (
           delete from leaderboard_cache c
           where c.period = v_period
             and not exists (select 1 from new_rows n where n.user_id = c.user_id)
           returning 1
         )
    select (select count(*) from new_rows), (select count(*) from up), (select count(*) from del)
      into v_rows, v_upserted, v_deleted;

    v_total := v_total + v_rows;
    v_changed := v_changed + v_upserted + v_deleted;

    insert into leaderboard_cache_meta(period, refreshed_at) values (v_period, v_now)
    on conflict (period) do update set refreshed_at = excluded.refreshed_at;
  end loop;

  return jsonb_build_object('refreshed', true, 'rows', v_total, 'changed', v_changed, 'refreshed_at', v_now);
end $$;

revoke execute on function refresh_leaderboard_cache() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function refresh_leaderboard_cache() to service_role;
  end if;
end $$;

-- Public RPC: same contract as migration 017, served from the cache.
create or replace function leaderboard(p_period text, p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_limit int := least(greatest(p_limit, 1), 100);
  v_fresh timestamptz;
  res jsonb;
begin
  if p_period not in ('weekly', 'monthly', 'overall') then raise exception 'bad period'; end if;

  select refreshed_at into v_fresh from leaderboard_cache_meta where period = p_period;
  if v_fresh is null or v_fresh < now() - interval '30 seconds' then
    -- One caller refreshes (advisory lock); if another caller already holds the lock we simply keep
    -- serving the previous snapshot, which is bounded by the 30s TTL plus one refresh duration.
    perform refresh_leaderboard_cache();
    select refreshed_at into v_fresh from leaderboard_cache_meta where period = p_period;
  end if;

  -- Cache has never been populated (or refresh failed before first snapshot): safe live fallback.
  if v_fresh is null then
    return _leaderboard_live(p_period, v_limit);
  end if;

  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', c.user_id, 'rnk', c.rnk, 'pts', c.pts, 'chg', c.chg,
               'username', c.username, 'avatar_url', c.avatar_url,
               'level', c.level, 'rooms', c.rooms)
             order by c.rnk, c.username)
      from (
        select user_id, rnk, pts, chg, username, avatar_url, level, rooms
        from leaderboard_cache
        where period = p_period
        order by rnk, username
        limit v_limit
      ) c), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
               'user_id', c.user_id, 'rnk', c.rnk, 'pts', c.pts, 'chg', c.chg,
               'username', c.username, 'avatar_url', c.avatar_url,
               'level', c.level, 'rooms', c.rooms)
      from leaderboard_cache c
      where c.period = p_period and c.user_id = uid)
  ) into res;
  return res;
end $$;

revoke execute on function leaderboard(text, int) from public, anon;
grant execute on function leaderboard(text, int) to anon, authenticated;

-- Populate immediately so the first request after deployment is already a cache hit.
select refresh_leaderboard_cache();
-- <<< END 035_leaderboard_cache.sql <<<

-- >>> BEGIN 036_query_optimization.sql >>>
-- 036: Query / index optimizations for read-heavy and write-hot paths.
--   * Indexes for foreign keys and access paths that had none (tasks.room_id, rooms.path_id, ...).
--   * Covering index for leaderboard source aggregation.
--   * path_map(): removes the per-room correlated subqueries and duplicate _missing_prereqs() calls.
--   * paths_overview(): single grouped pass over rooms + joins instead of per-room EXISTS checks.
--   * badge_status(): computes all metric values once instead of calling _badge_value() per badge.
--   * _award_badges(): evaluates only active badges the learner has not earned yet.
-- Output shapes and business rules are unchanged. Safe to run more than once. Run after 035.

-- ---------------------------------------------------------------------------
-- 1) Indexes
-- ---------------------------------------------------------------------------
create index if not exists rooms_path_position_idx on rooms(path_id, position);
create index if not exists tasks_room_position_idx on tasks(room_id, position);
create index if not exists task_completions_task_idx on task_completions(task_id);
create index if not exists room_joins_room_idx on room_joins(room_id) include (user_id, completed_at);
create index if not exists saved_rooms_room_idx on saved_rooms(room_id);
create index if not exists room_prereqs_requires_idx on room_prereqs(requires_room_id);
create index if not exists question_completions_question_idx on question_completions(question_id);
create index if not exists user_badges_badge_idx on user_badges(badge_id);
-- Leaderboard refresh aggregates score_ledger by created_at range; INCLUDE (points) makes it index-only.
create index if not exists score_ledger_created_user_points_idx on score_ledger(created_at, user_id) include (points);

-- ---------------------------------------------------------------------------
-- 2) _award_badges: skip badges already earned by this learner
--    (same body as 025, but the loop only considers active, not-yet-awarded badges;
--     the returned "new badges" list is identical because already-earned inserts were no-ops).
-- ---------------------------------------------------------------------------
create or replace function _award_badges(uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b badges; res jsonb := '[]'::jsonb; met boolean;
begin
  for b in
    select * from badges bd
    where bd.active
      and not exists (select 1 from user_badges ub where ub.user_id = uid and ub.badge_id = bd.id)
    order by bd.position, bd.id
  loop
    if b.condition_type = 'task_completed' then
      met := exists(select 1 from task_completions c join tasks t on t.id = c.task_id
        where c.user_id = uid and t.title = b.condition_key);
    else
      met := _badge_value(uid, b.condition_type) >= b.threshold;
    end if;
    if met then
      insert into user_badges(user_id, badge_id) values (uid, b.id) on conflict do nothing;
      if found then res := res || jsonb_build_array(jsonb_build_object('slug', b.slug, 'name', b.name_ar, 'icon', b.icon)); end if;
    end if;
  end loop;
  return res;
end $$;
revoke execute on function _award_badges(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) badge_status: evaluate all badge metrics once (exact same output as 005)
-- ---------------------------------------------------------------------------
create or replace function badge_status(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with u as (select coalesce(p_user, auth.uid()) as id),
  m as materialized (
    select u.id,
      (select count(*) from room_joins where user_id = u.id)::int as rooms_joined,
      (select count(*) from room_joins where user_id = u.id and completed_at is not null)::int as rooms_completed,
      (select count(*) from task_completions c join tasks t on t.id = c.task_id
        where c.user_id = u.id and t.kind = 'flag')::int as flags_completed,
      (select count(*) from task_completions where user_id = u.id)::int as tasks_completed,
      (select count(*) from room_joins j join rooms r on r.id = j.room_id
        where j.user_id = u.id and j.completed_at is not null and r.difficulty in ('hard', 'insane'))::int as hard_rooms_completed,
      (select count(*) from paths p where p.published
        and exists(select 1 from rooms r where r.path_id = p.id and r.published)
        and not exists(select 1 from rooms r where r.path_id = p.id and r.published
          and not exists(select 1 from room_joins j where j.user_id = u.id and j.room_id = r.id and j.completed_at is not null)))::int as paths_completed,
      coalesce((select level from profiles where id = u.id), 0) as lvl,
      coalesce((select xp from profiles where id = u.id), 0) as xp
    from u where u.id is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'slug', b.slug, 'name', b.name_ar, 'description', b.description, 'icon', b.icon, 'category', b.category,
      'rarity', b.rarity, 'threshold', b.threshold,
      'value', least(case b.condition_type
        when 'rooms_joined' then m.rooms_joined
        when 'rooms_completed' then m.rooms_completed
        when 'flags_completed' then m.flags_completed
        when 'tasks_completed' then m.tasks_completed
        when 'hard_rooms_completed' then m.hard_rooms_completed
        when 'paths_completed' then m.paths_completed
        when 'streak_days' then s.best
        when 'active_days' then s.total
        when 'level_reached' then m.lvl
        when 'xp_reached' then m.xp
        else 0 end, b.threshold),
      'awarded_at', ub.awarded_at)
    order by (ub.awarded_at is null), b.position), '[]'::jsonb)
  from m
  cross join lateral _streak(m.id) s
  join badges b on true
  left join user_badges ub on ub.user_id = m.id and ub.badge_id = b.id
  where b.active or ub.awarded_at is not null
$$;
revoke execute on function badge_status(uuid) from public, anon;
grant execute on function badge_status(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) path_map: set-based aggregation (same output as 022)
-- ---------------------------------------------------------------------------
create or replace function path_map(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  pth paths;
  res jsonb;
begin
  select * into pth from paths where slug = p_slug and published;
  if not found then return null; end if;

  with mods as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', m.id, 'slug', m.slug, 'title', m.title, 'description', m.description,
             'cover_url', m.cover_url, 'position', m.position)
             order by m.position, m.title), '[]'::jsonb) as mods_json
    from modules m
    where m.path_id = pth.id and m.published
  ),
  path_rooms as (
    select r.id, r.slug, r.title, r.description, r.cover_url, r.difficulty, r.est_minutes,
           r.completion_points, r.position, r.access_status,
           m.id as module_id
    from rooms r
    left join modules m on m.id = r.module_id and m.published
    where r.path_id = pth.id and r.published
  ),
  task_stats as (
    select t.room_id, count(*)::int as task_count, coalesce(sum(t.points), 0) as points
    from tasks t
    join path_rooms pr on pr.id = t.room_id
    group by t.room_id
  ),
  done_stats as (
    select t.room_id, count(*)::int as done_count
    from task_completions c
    join tasks t on t.id = c.task_id
    join path_rooms pr on pr.id = t.room_id
    where c.user_id = uid
    group by t.room_id
  ),
  prereq_stats as (
    select p.room_id,
           jsonb_agg(pr.id order by pr.id) as prereq_ids,
           coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'slug', pr.slug, 'title', pr.title) order by pr.id)
             filter (where not exists (
               select 1 from room_joins j
               where j.user_id = uid and j.room_id = pr.id and j.completed_at is not null)), '[]'::jsonb) as missing
    from room_prereqs p
    join rooms pr on pr.id = p.requires_room_id and pr.published
    where exists (select 1 from path_rooms x where x.id = p.room_id)
    group by p.room_id
  ),
  joined as (
    select j.room_id, j.user_id, j.completed_at
    from room_joins j
    join path_rooms pr on pr.id = j.room_id
    where j.user_id = uid
  )
  select jsonb_build_object(
    'path', jsonb_build_object(
      'id', pth.id, 'slug', pth.slug, 'name', pth.name_ar, 'description', pth.description,
      'cover_url', pth.cover_url, 'difficulty', pth.difficulty, 'access_status', pth.access_status,
      'prerequisites', pth.prerequisites, 'certificate_url', pth.certificate_url),
    'modules', (select mods_json from mods),
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'slug', r.slug, 'title', r.title, 'description', r.description, 'cover_url', r.cover_url,
        'difficulty', r.difficulty, 'est_minutes', r.est_minutes,
        'module_id', r.module_id,
        'task_count', coalesce(ts.task_count, 0),
        'total_points', coalesce(ts.points, 0) + r.completion_points,
        'done_count', coalesce(ds.done_count, 0),
        'joined', j.user_id is not null,
        'completed', j.completed_at is not null,
        'prereq_ids', coalesce(ps.prereq_ids, '[]'::jsonb),
        'missing', coalesce(ps.missing, '[]'::jsonb),
        'state', case
          when j.completed_at is not null then 'completed'
          when pth.access_status = 'unavailable' or r.access_status = 'unavailable' then 'unavailable'
          when j.user_id is not null then 'in_progress'
          when jsonb_array_length(coalesce(ps.missing, '[]'::jsonb)) > 0 then 'locked'
          else 'available' end
      ) order by r.position, r.title)
      from path_rooms r
      left join task_stats ts on ts.room_id = r.id
      left join done_stats ds on ds.room_id = r.id
      left join prereq_stats ps on ps.room_id = r.id
      left join joined j on j.room_id = r.id
    ), '[]'::jsonb)
  ) into res;

  return res;
end $$;
revoke execute on function path_map(text) from public;
grant execute on function path_map(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) paths_overview: one grouped pass (same output as 010)
-- ---------------------------------------------------------------------------
create or replace function paths_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  return coalesce((
    with room_stats as (
      select r.path_id,
             count(*)::int as rooms_total,
             coalesce(sum(r.est_minutes), 0) as total_minutes,
             count(*) filter (where j.completed_at is not null)::int as rooms_done
      from rooms r
      left join room_joins j on j.room_id = r.id and j.user_id = uid
      where r.published
      group by r.path_id
    ),
    mod_stats as (
      select m.path_id, count(*)::int as modules_total
      from modules m where m.published
      group by m.path_id
    )
    select jsonb_agg(jsonb_build_object(
      'path_id', p.id,
      'rooms_total', coalesce(rs.rooms_total, 0),
      'rooms_done', coalesce(rs.rooms_done, 0),
      'total_minutes', coalesce(rs.total_minutes, 0),
      'modules_total', coalesce(ms.modules_total, 0)))
    from paths p
    left join room_stats rs on rs.path_id = p.id
    left join mod_stats ms on ms.path_id = p.id
    where p.published
  ), '[]'::jsonb);
end $$;
revoke execute on function paths_overview() from public;
grant execute on function paths_overview() to anon, authenticated;

-- Let the planner see fresh statistics after the new indexes (no-op outside a transaction with data).
analyze;
-- <<< END 036_query_optimization.sql <<<

-- >>> BEGIN 037_unify_flag_pattern.sql >>>
-- توحيد صيغة الأعلام على النمط الجديد AQ{...} في كل المنصة بدل النمط القديم AGRI{...}. آمن للتنفيذ أكثر من مرة.
--
-- الأعلام في المنصة نوعان:
--   * علم المهمة/المختبر: task_answers.answer (يرجع من submit_lab ويظهر للمتعلم، ويُقارن في submit_answer)
--   * علم سؤال مساعد: task_question_answers.answer (يُقارن في submit_question)
--   * نسخة العرض المحفوظة بعد الحل: question_completions.answer (ويرجع task_answers.answer من my_answers)
-- النمط المعتمد في واجهة الإجابة (AQ{...}) بقى AQ{...}، وأي علم قديم كان بيبدأ بـ AGRI{.
--
-- 1) تحديث الأعلام المخزنة حاليا (فقط التي تبدأ بالبادئة القديمة حرفيا)
update task_answers set answer = regexp_replace(answer, '^AGRI\{', 'AQ{') where answer like 'AGRI{%';
update task_question_answers set answer = regexp_replace(answer, '^AGRI\{', 'AQ{') where answer like 'AGRI{%';
update question_completions set answer = regexp_replace(answer, '^AGRI\{', 'AQ{') where answer like 'AGRI{%';

-- 2) Trigger يضمن أن أي إدخال/تعديل مستقبلي من لوحة الإدارة أو من المتعلمين يستخدم النمط الجديد تلقائيا
create or replace function public._normalize_flag_prefix() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.answer is not null and new.answer like 'AGRI{%' then
    new.answer := regexp_replace(new.answer, '^AGRI\{', 'AQ{');
  end if;
  return new;
end $$;

revoke execute on function public._normalize_flag_prefix() from public, anon, authenticated;

drop trigger if exists trg_normalize_flag_task_answers on task_answers;
create trigger trg_normalize_flag_task_answers before insert or update of answer on task_answers
  for each row execute function public._normalize_flag_prefix();

drop trigger if exists trg_normalize_flag_task_question_answers on task_question_answers;
create trigger trg_normalize_flag_task_question_answers before insert or update of answer on task_question_answers
  for each row execute function public._normalize_flag_prefix();

drop trigger if exists trg_normalize_flag_question_completions on question_completions;
create trigger trg_normalize_flag_question_completions before insert or update of answer on question_completions
  for each row execute function public._normalize_flag_prefix();

-- 3) تحقق سريع بعد التنفيذ: المتوقع صفر صفوف قديمة
-- select count(*) filter (where answer like 'AGRI{%') as old_task_answers from task_answers;
-- select count(*) filter (where answer like 'AQ{%') as new_task_answers from task_answers;
-- <<< END 037_unify_flag_pattern.sql <<<

-- >>> BEGIN 038_mango_receiving_mission.sql >>>
-- 038: first manufacturing task — receiving and inspection of a 1000 kg mango shipment.
--   * New lab type 'receiving': four decision groups + the accepted quantity.
--   * Task 1 in the food-processing room (agri-eng-food-processing).
--   * Flag: AQ{mango_receiving_ok}
-- Safe to run more than once. Run after 036/037.
--
-- 1) Allow the new lab type.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving'));

-- 2) submit_lab: add the 'receiving' branch while keeping every previous branch.
create or replace function submit_lab(p_task uuid, p_response jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; k jsonb; f text; ok boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task and kind = 'lab';
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select answer into f from task_answers where task_id = p_task;
  select lab_key into k from task_answers where task_id = p_task; k := coalesce(k, '{}'::jsonb);
  begin
    case t.lab_type
    when 'image_match' then
      ok := jsonb_typeof(k->'items') = 'object' and not exists(select 1 from jsonb_each(k->'items') e
              where (p_response->>e.key) is distinct from (e.value->>'option'));
    when 'drag_drop' then
      ok := jsonb_typeof(k->'slots') = 'object' and not exists(select 1 from jsonb_each(k->'slots') e
              where (p_response->>e.key) is distinct from (e.value->>'item'));
    when 'multiple_choice' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}');
    when 'tractor' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}')
        and coalesce(k->>'word', '') <> '' and _norm_ar(p_response->>'word') = _norm_ar(k->>'word')
        and jsonb_typeof(k->'order') = 'array' and coalesce(p_response->'order', '[]'::jsonb) = k->'order';
    when 'engine' then
      ok := jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
    when 'receiving' then
      ok := jsonb_typeof(k->'groups') = 'object'
        and jsonb_typeof(p_response->'decisions') = 'object'
        and not exists(select 1 from jsonb_each(k->'groups') g
              where not coalesce((g.value->'options'->(p_response->'decisions'->>g.key)->>'correct') = 'true', false))
        and abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric)
              <= coalesce((k->>'tolerance')::numeric, 0);
    when 'calc' then
      ok := abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric) <= coalesce((k->>'tolerance')::numeric, 0);
    when 'diagnosis' then
      ok := coalesce(k->'diagnoses'->(p_response->>'diagnosis')->>'correct', '') = 'true'
        and (not exists(select 1 from jsonb_each(coalesce(k->'fixes', '{}'::jsonb)) e where e.value->>'correct' = 'true')
             or coalesce(k->'fixes'->(p_response->>'fix')->>'correct', '') = 'true');
    when 'simulation' then
      ok := jsonb_typeof(k->'controls') = 'object' and not exists(select 1 from jsonb_each(k->'controls') e
              where not coalesce(((p_response->'values'->>e.key)::numeric
                between coalesce((e.value->>'min')::numeric, '-Infinity'::numeric) and coalesce((e.value->>'max')::numeric, 'Infinity'::numeric)), false));
    when 'hotspots' then
      ok := jsonb_typeof(k->'prompts') = 'object' and not exists(select 1 from jsonb_each(k->'prompts') e
              where not coalesce((
                ((p_response->e.key->>'x')::numeric between (e.value->>'x')::numeric and (e.value->>'x')::numeric + (e.value->>'w')::numeric)
                and ((p_response->e.key->>'y')::numeric between (e.value->>'y')::numeric and (e.value->>'y')::numeric + (e.value->>'h')::numeric)), false));
    else ok := false;
    end case;
  exception when others then ok := false;
  end;
  ok := coalesce(ok, false);
  if ok and f is not null then
    return jsonb_build_object('correct', true, 'flag', f, 'explanation', k->>'explanation');
  end if;
  return _record(uid, t, ok) || jsonb_build_object('explanation', case when ok then k->>'explanation' end);
end $$;

revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- 3) Create/update the task in the food-processing room.
do $$
declare
  r uuid; t uuid;
  v_flag text := 'AQ{mango_receiving_ok}';
  v_key jsonb;
  v_cfg jsonb;
  v_body text;
  v_hint text;
  v_title text := 'شحنة تحت الفحص';
  room_slug text := 'agri-eng-food-processing';
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 038 بعد التأكد من وجود الغرفة';
  end if;

  v_hint := 'اقبل السليمة الناضجة، احجز غير الناضجة لإعادة تقييم النضج، افصل وتفرز التالفة جزئيًا، واستبعد العفن. ثم اجمع الكمية التي تُقبل مباشرة: 600 + 120 = 720 كغ.';

  v_body := $body$## صباح أول يوم في مصنع العصير

أنت مهندس تصنيع جديد، ومسؤوليتك الأولى أن تستلم شحنة مانجو وتفحصها قبل أن تدخل خط الإنتاج. الشحنة **1000 كغ** وصلت إلى المستودع، والمسؤول أرسل نتيجة فحص عينة ممثلة. القرار هنا ليس أكاديميًا: ثمار سيئة قد تفسد الدفتر كله، وثمار غير ناضجة لا تعطي النكهة والقوام المطلوبين.

![صورة حقيقية للمانجو في سوق — مجموعة ثمار سليمة تُستقبل للفحص](/labs/mango-fruits.jpg "مانجو طازج في السوق — الصورة: Bhaskaranaidu، رخصة CC BY-SA 3.0، ويكيميديا كومنز")

## 1) ماذا تفعل قبل التصنيع؟

المصنع لا يتعامل مع كل الثمار كأنها متساوية. تمر الخامات بثلاث عمليات:

1. **الفحص (Inspection):** تتحقق من الحالة — تعفن؟ كدمة؟ تلف؟ هل النضج مناسب؟
2. **الفرز (Sorting):** تفصل الثمار أو الأجزاء حسب حالتها: سليمة، تالفة جزئيًا، فضيحة.
3. **التدريج (Grading):** تُصنّف المجموعات المقبولة إلى درجات جودة حسب النضج والحجم واللون، وفق مواصفات المصنع.

**الفرق:** الفرز يفصل إلى مجموعات حسب الحالة أو الخصية؛ والتدريج يحدد درجة الجودة لكل مجموعة وفق مواصفات محددة. في هذه المهمة تركّز على الفحص والفرز، والتدريج يأتي لاحقًا للثمار المقبولة.

![مانجو غير مكتمل النضج](/labs/mango-unripe.jpg "مانجو غير ناضج — الصورة: Aathavan jaffna، رخصة CC BY-SA 3.0، ويكيميديا كومنز")

## 2) بيانات الشحنة بعد الفحص

| حالة الثمار | الوزن |
|---|---:|
| سليمة وناضجة | 600 كغ |
| سليمة وغير مكتملة النضج | 200 كغ |
| بها كدمات وتلف جزئي | 120 كغ |
| مصابة بالعفن والفساد | 80 كغ |
| **الإجمالي** | **1000 كغ** |

الأرقام افتراضية لأغراض التدريب، وتمثّل توزيع الشحنة بعد الفحص.

![مانجو متفسد](/labs/mango-rotten.jpg "مانجو متفسد — الصورة: Jessephu، رخصة CC BY-SA 4.0، ويكيميديا كومنز")

## 3) قرار كل مجموعة

**1) سليمة وناضجة — 600 كغ**
- قبول للتصنيع
- حجز حتى اكتمال النضج
- استبعاد

**2) سليمة وغير مكتملة النضج — 200 كغ**
- قبول مباشر
- حجز وإعادة تقييم النضج
- استبعاد فوري

**3) بها كدمات وتلف جزئي — 120 كغ**
- قبول كلها دون فحص
- فحص وفرز الأجزاء أو الثمار المتضررة وفق مواصفات المصنع
- خلطها مع السليمة

**4) مصابة بالعفن والفساد — 80 كغ**
- قبول بعد الغسيل
- استبعادها من التصنيع
- خلطها مع الثمار الناضجة

> **قاعدة المصنع:** العفن والفساد لا يُشرب ولا يُفرَّز لإنتاج العصير. الكدمات والتلف الجزئي يُفحصان ويُفرَّزان؛ الأجزاء الصالحة يمكن استخدامها في العصير، أما الأجزاء غير الصالحة تُزال ولا تُضاف إلى الكمية المقبولة.

## 4) حساب الكمية المقبولة مباشرة

بعد اتخاذ قرارات الفرز:

- السليمة الناضجة: **600 كغ** تُقبل مباشرة.
- غير الناضجة: **200 كغ** تُحجز وتُعاد تقييم النضج، لذا ليست جزءًا من الكمية المباشرة الآن.
- التالفة جزئيًا: **120 كغ** تُفحص وتُفرز. في هذا التدريب نفترض أن الفرز لا يغيّر الوزن وأن الـ120 كغ كلها صالحة للعصير بعد إزالة الأجزاء المتضررة، فتُحتسب ضمن الكمية المقبولة بعد الفرز.
- العفن والفساد: **80 كغ** تُستبعد.

**الكمية المقبولة مباشرة بعد الفرز = 600 + 120 = 720 كغ.**

## 5) ماذا تعلمت؟

- دور مهندس التصنيع في استلام الخامات وفحصها قبل الإنتاج.
- الفرق بين الفحص والفرز والتدريج.
- اتخاذ قرار قبول أو حجز أو استبعاد لكل مجموعة.
- حساب الكمية المقبولة من الشحنة بدلًا من جمع كل الأرقام.

**الخطوة التالية:** بعد اعتماد الشحنة، تنتقل المانجو المقبولة إلى التجهيز والغسيل وإعدادها للدخول في خط إنتاج العصير.$body$;

  v_cfg := $cfg${
    "flag": true,
    "groups": [
      { "id": "ripe", "title": "سليمة وناضجة", "weight": 600,
        "options": [
          { "id": "accept", "text": "قبول للتصنيع" },
          { "id": "hold", "text": "حجز حتى اكتمال النضج" },
          { "id": "reject", "text": "استبعاد" }
        ] },
      { "id": "unripe", "title": "سليمة وغير مكتملة النضج", "weight": 200,
        "options": [
          { "id": "direct", "text": "قبول مباشر" },
          { "id": "hold", "text": "حجز وإعادة تقييم النضج" },
          { "id": "reject", "text": "استبعاد فوري" }
        ] },
      { "id": "damaged", "title": "بها كدمات وتلف جزئي", "weight": 120,
        "options": [
          { "id": "accept_all", "text": "قبول كلها دون فحص" },
          { "id": "sort", "text": "فحص وفرز الأجزاء أو الثمار المتضررة وفق مواصفات المصنع" },
          { "id": "mix", "text": "خلطها مع السليمة" }
        ] },
      { "id": "moldy", "title": "مصابة بالعفن والفساد", "weight": 80,
        "options": [
          { "id": "wash", "text": "قبول بعد الغسيل" },
          { "id": "reject", "text": "استبعادها من التصنيع" },
          { "id": "mix", "text": "خلطها مع الثمار الناضجة" }
        ] }
    ]
  }$cfg$::jsonb;

  v_key := $key${
    "answer": 720,
    "unit": "كجم",
    "tolerance": 0,
    "groups": {
      "ripe": { "options": { "accept": { "correct": true }, "hold": { "correct": false }, "reject": { "correct": false } } },
      "unripe": { "options": { "direct": { "correct": false }, "hold": { "correct": true }, "reject": { "correct": false } } },
      "damaged": { "options": { "accept_all": { "correct": false }, "sort": { "correct": true }, "mix": { "correct": false } } },
      "moldy": { "options": { "wash": { "correct": false }, "reject": { "correct": true }, "mix": { "correct": false } } }
    },
    "explanation": "السليمة الناضجة 600 كغ تُقبل مباشرة. غير الناضجة 200 كغ تُحجز وتُعاد تقييم النضج، فلا تدخل الكمية المباشرة. التالفة جزئيًا 120 كغ تُفحص وتُفرز، ووفق افتراض التدريب أنها كلها صالحة للعصير بعد إزالة الأجزاء المتضررة، فتُحتسب 120 كغ. العفن والفساد 80 كغ تُستبعد. المجموع: 600 + 120 = 720 كغ."
  }$key$::jsonb;

  select id into t from tasks where room_id = r and title = v_title order by position, id limit 1;
  if t is not null then
    update tasks set
      title = v_title, body = v_body, kind = 'lab', lab_type = 'receiving',
      points = greatest(coalesce(points, 0), 20),
      hint = v_hint, lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    update tasks set position = position + 1000 where room_id = r and position >= 1;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title, v_body, 'lab', 20, v_hint, 'receiving', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- <<< END 038_mango_receiving_mission.sql >>>

-- >>> BEGIN 039_persist_main_answer.sql >>>
-- 039: يحفظ العلم (الإجابة الرئيسية) بعد قبوله حتى لو باقي أسئلة المهمة. آمن للتنفيذ أكثر من مرة.
create or replace function my_answers(p_room uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(a.task_id::text, a.answer)
    from task_answers a join tasks t on t.id = a.task_id
    where t.room_id = p_room and a.answer is not null
      and (exists(select 1 from task_completions c where c.task_id = t.id and c.user_id = uid)
        or exists(select 1 from task_main_passes p where p.task_id = t.id and p.user_id = uid))), '{}'::jsonb);
end $$;
-- <<< END 039_persist_main_answer.sql <<<

-- >>> BEGIN 040_trim_mango_task_body.sql >>>
-- 040: حذف الأقسام 3 و4 و5 من شرح مهمة «شحنة تحت الفحص» (موجودة في الجزء العملي). آمن للتنفيذ أكثر من مرة.
update tasks t set body = regexp_replace(split_part(t.body, '## 3)', 1), '\s+$', '')
from rooms r
where r.id = t.room_id and r.slug = 'agri-eng-food-processing'
  and t.title = 'شحنة تحت الفحص' and strpos(t.body, '## 3)') > 0;
-- <<< END 040_trim_mango_task_body.sql <<<

-- >>> BEGIN 041_mango_task_cleanup.sql >>>
-- 041: وصف قصير تحت كل صورة مانجو (بدون اسم المصور) + «افتح المختبر» آخر الشرح. شغّله بعد 040. آمن للتكرار.
update tasks t set body = regexp_replace(
  regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(t.body, '!\[[^\]]*\]\((/labs/mango-fruits\.jpg)(\s+"[^"]*")?\)', '![مانجو سليمة وناضجة](\1)', 'g'),
        '!\[[^\]]*\]\((/labs/mango-unripe\.jpg)(\s+"[^"]*")?\)', '![مانجو غير ناضجة](\1)', 'g'),
      '!\[[^\]]*\]\((/labs/mango-rotten\.jpg)(\s+"[^"]*")?\)', '![مانجو فاسدة (متعفنة)](\1)', 'g'),
    '\s*\*\*افتح المختبر وابدأ الفحص\.\*\*\s*$', ''),
  '\s*$', E'\r\n\r\n**افتح المختبر وابدأ الفحص.**')
from rooms r
where r.id = t.room_id and r.slug = 'agri-eng-food-processing' and t.title = 'شحنة تحت الفحص';
-- <<< END 041_mango_task_cleanup.sql <<<

-- >>> BEGIN 042_juice_factory_tour.sql >>>
-- 042: Task 2 in the food-processing room — interactive juice factory tour.
--   * New lab type 'factory': Explore (factory map + mini challenge), Trace (stage order), Fault Quiz.
--   * Task «جولة داخل مصنع العصائر» at position 2, right after «شحنة تحت الفحص».
--   * Flag: AQ{juice_factory_tour}
-- Safe to run more than once. Run after 041.

-- 1) Allow the new lab type.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory'));

-- 2) submit_lab: add the 'factory' branch while keeping every previous branch.
create or replace function submit_lab(p_task uuid, p_response jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; k jsonb; f text; ok boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task and kind = 'lab';
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select answer into f from task_answers where task_id = p_task;
  select lab_key into k from task_answers where task_id = p_task; k := coalesce(k, '{}'::jsonb);
  begin
    case t.lab_type
    when 'image_match' then
      ok := jsonb_typeof(k->'items') = 'object' and not exists(select 1 from jsonb_each(k->'items') e
              where (p_response->>e.key) is distinct from (e.value->>'option'));
    when 'drag_drop' then
      ok := jsonb_typeof(k->'slots') = 'object' and not exists(select 1 from jsonb_each(k->'slots') e
              where (p_response->>e.key) is distinct from (e.value->>'item'));
    when 'multiple_choice' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}');
    when 'tractor' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}')
        and coalesce(k->>'word', '') <> '' and _norm_ar(p_response->>'word') = _norm_ar(k->>'word')
        and jsonb_typeof(k->'order') = 'array' and coalesce(p_response->'order', '[]'::jsonb) = k->'order';
    when 'engine' then
      ok := jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
    when 'receiving' then
      ok := jsonb_typeof(k->'groups') = 'object'
        and jsonb_typeof(p_response->'decisions') = 'object'
        and not exists(select 1 from jsonb_each(k->'groups') g
              where not coalesce((g.value->'options'->(p_response->'decisions'->>g.key)->>'correct') = 'true', false))
        and abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric)
              <= coalesce((k->>'tolerance')::numeric, 0);
    when 'factory' then
      ok := jsonb_typeof(t.lab_config->'stations') = 'array'
        and jsonb_array_length(t.lab_config->'stations') > 0
        and jsonb_typeof(t.lab_config->'faults') = 'array'
        and jsonb_array_length(t.lab_config->'faults') > 0
        and jsonb_typeof(k->'stations') = 'object'
        and jsonb_typeof(k->'faults') = 'object'
        and jsonb_typeof(p_response->'visited') = 'array'
        and jsonb_typeof(p_response->'mini') = 'object'
        and jsonb_typeof(p_response->'order') = 'array'
        and jsonb_typeof(p_response->'faults') = 'object'
        -- all stations visited (no missing, no unknown ids)
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'visited') v)
          = (select coalesce(array_agg(st->>'id' order by st->>'id'), '{}') from jsonb_array_elements(t.lab_config->'stations') st)
        -- mini challenge: for every station the chosen function is its own id
        and not exists (select 1 from jsonb_array_elements(t.lab_config->'stations') st
          where (p_response->'mini'->>(st->>'id')) is distinct from (st->>'id'))
        -- trace mode: order matches the hidden steps (every station must have a step)
        and (select count(*) from jsonb_array_elements(t.lab_config->'stations') st
              where k->'stations'->(st->>'id')->>'step' is not null) = jsonb_array_length(t.lab_config->'stations')
        and p_response->'order' = coalesce((
          select jsonb_agg(x.id order by x.step)
          from (
            select st->>'id' as id, (k->'stations'->(st->>'id')->>'step')::numeric as step
            from jsonb_array_elements(t.lab_config->'stations') st
          ) x
        ), '[]'::jsonb)
        -- fault quiz: every fault is attributed to the right station
        and not exists (select 1 from jsonb_array_elements(t.lab_config->'faults') fl
          where (p_response->'faults'->>(fl->>'id')) is distinct from (k->'faults'->(fl->>'id')->>'station'));
    when 'calc' then
      ok := abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric) <= coalesce((k->>'tolerance')::numeric, 0);
    when 'diagnosis' then
      ok := coalesce(k->'diagnoses'->(p_response->>'diagnosis')->>'correct', '') = 'true'
        and (not exists(select 1 from jsonb_each(coalesce(k->'fixes', '{}'::jsonb)) e where e.value->>'correct' = 'true')
             or coalesce(k->'fixes'->(p_response->>'fix')->>'correct', '') = 'true');
    when 'simulation' then
      ok := jsonb_typeof(k->'controls') = 'object' and not exists(select 1 from jsonb_each(k->'controls') e
              where not coalesce(((p_response->'values'->>e.key)::numeric
                between coalesce((e.value->>'min')::numeric, '-Infinity'::numeric) and coalesce((e.value->>'max')::numeric, 'Infinity'::numeric)), false));
    when 'hotspots' then
      ok := jsonb_typeof(k->'prompts') = 'object' and not exists(select 1 from jsonb_each(k->'prompts') e
              where not coalesce((
                ((p_response->e.key->>'x')::numeric between (e.value->>'x')::numeric and (e.value->>'x')::numeric + (e.value->>'w')::numeric)
                and ((p_response->e.key->>'y')::numeric between (e.value->>'y')::numeric and (e.value->>'y')::numeric + (e.value->>'h')::numeric)), false));
    else ok := false;
    end case;
  exception when others then ok := false;
  end;
  ok := coalesce(ok, false);
  if ok then
    return _record(uid, t, true)
      || jsonb_build_object('flag', f, 'explanation', k->>'explanation');
  end if;
  return _record(uid, t, false)
    || jsonb_build_object('explanation', null);
end $$;

revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- 3) Create/update Task 2 in the food-processing room, with one extra question among the task questions.
do $$
declare
  r uuid; t uuid; q uuid;
  v_flag text := 'AQ{juice_factory_tour}';
  v_key jsonb;
  v_cfg jsonb;
  v_body text;
  v_hint text;
  v_title text := 'جولة داخل مصنع العصائر';
  v_qprompt text := 'بعد أن قُبل 720 كغ من المانجو في مهمة «شحنة تحت الفحص»، إذا فقد التقشير ونزع النواة 30% من وزن المانجو المقبول، فكم كيلوجرامًا يصل إلى مرحلة استخلاص اللب؟';
  room_slug text := 'agri-eng-food-processing';
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 042 بعد التأكد من وجود الغرفة';
  end if;

  v_hint := 'أكمل الأنماط الثلاثة في المختبر: استكشف المحطات الخمس وأتقن تحدّيها المصغّر، رتّب مراحل الإنتاج في «تتبّع»، وشخّص الأعطال الأربعة في «اختبر نفسك»، ثم سيظهر لك العلم.';

  v_body := $body$## من الشحنة إلى العبوة

في المهمة السابقة فحصت شحنة المانجو وقررت أن **720 كغ** منها صالحة للتصنيع. اليوم ستنتقل خطوة إلى الأمام: تدخل إلى مصنع العصير لتتابع رحلة هذه الكمية عبر خمس محطات حتى تصبح عبوات عصير جاهزة.

![محطة معالجة مانجو ضمن سلسلة قيمة المانجو في مالي — الصورة: USAID in Africa، ملكية عامة، ويكيميديا كومنز](/labs/factory-hero.jpg)

## 1) خريطة المصنع: خمس محطات على خط واحد

| المحطة | الاسم بالإنجليزية | الوظيفة الأساسية | ماذا يحدث لو أُهملت؟ |
|---|---|---|---|
| الغسيل والتنظيف | Washing & Cleaning | غسل الثمار وإزالة الأتربة والطين والميكروبات السطحية | أتربة وحصى يتلفان الشفرات وتزداد الحمولة الميكروبية |
| التقشير ونزع النواة | Peeling & Pitting | إزالة القشر والنواة للحصول على لب صافٍ | طعم مرّ وجزيئات خشنة في العصير |
| استخلاص اللب | Pulp Extraction | هرس اللب وعصره لفصله عن الألياف | إنتاجية أقل وقوام غير مناسب |
| المعالجة الحرارية | Thermal Processing | بسترة (تسخين ثم تبريد سريع) لقتل الميكروبات وتثبيط الإنزيمات | فساد سريع وانتفاخ العبوات |
| التعبئة والتغليف | Filling & Packaging | تعبئة محكمة ونظيفة في عبوات | تلوث ثانوي أو تسرب أو أوزان ناقصة |

## 2) لماذا هذا الترتيب مهم؟

- لا يصح تقشير ثمار غير مغسولة: الأتربة والحصى تُتلف الشفرات وتلوّث اللب.
- لا يمكن استخلاص العصير قبل إزالة القشر والنواة، وإلا انتقل الطعم المر والألياف إلى المنتج.
- البسترة تأتي **بعد** الاستخلاص: لا فائدة من تعقيم عصير ثم تلويثه في خطوات لاحقة.
- التعبئة هي آخر خط دفاع: عبوة غير محكمة أو بيئة غير نظيفة تعيد التلوث إلى منتج سليم.

> **ملاحظة:** المعالجة الحرارية لا «تطبخ» العصير فقط، بل تقتل الميكروبات الممرضة وتُثبّط الإنزيمات المسؤولة عن تغيّر اللون والطعم، ثم يُبرَّد العصير سريعًا للحفاظ على النكهة.

## 3) مهمتك العملية: جولة تفاعلية داخل المصنع

انتقل إلى المختبر العملي وجرّب الأنماط الثلاثة:

1. **استكشف:** اضغط على محطات خريطة المصنع، واكتشف صورة المعدة واسمها ووظيفتها، وأجب عن التحدي المصغّر لكل محطة.
2. **تتبّع:** رتّب المحطات الخمس حسب مسار حبة المانجو من الاستلام إلى العبوة.
3. **اختبر نفسك:** تظهر أعطال أو أعراض في محطة ما، فحدّد المعدة أو المرحلة المسؤولة.

بعد إكمال الجولة كاملة يظهر لك **العلم (Flag)**، اكتبه في خانة الإجابة، ثم أجب عن السؤال الموجود أسفل المهمة.

![عبوات عصير مانجو طازجة — الصورة: Nikitha Jotheswari، رخصة CC BY-SA 4.0، ويكيميديا كومنز](/labs/factory-juice.jpg)$body$;

  v_cfg := $cfg${
    "flag": true,
    "intro": "جولة داخل مصنع العصائر: خمس محطات على خط الإنتاج، استكشف المعدات الحقيقية، تتبّع مسار المانجو، ثم شخّص الأعطال.",
    "stations": [
      {
        "id": "washing",
        "name": "منطقة الغسيل والتنظيف",
        "en": "Washing & Cleaning",
        "image_url": "/labs/factory-washing.jpg",
        "short": "غسل الثمار بالماء لإزالة الأتربة والطين والميكروبات السطحية",
        "info": "خط غسيل بالماء والفراشي الدوارة يزيل الأتربة والطين وبقايا المبيدات السطحية والميكروبات العالقة بالقشر. تنظيف الثمار هنا يحمي المعدات التالية من التآكل ويقلل الحمل الميكروبي قبل التقشير."
      },
      {
        "id": "peeling",
        "name": "منطقة التقشير ونزع النواة",
        "en": "Peeling & Pitting",
        "image_url": "/labs/factory-peeling.jpg",
        "short": "إزالة القشر والنواة للحصول على لُب المانجو الصافي",
        "info": "تُزال القشرة الخارجية وتُستخرج النواة الصلبة من قلب الثمرة، فلا يصل إلى العصير طعم مرّ أو ألياف خشنة. في المصانع الكبيرة تتم هذه الخطوة بآلات تقشير وتقطيع دوارة، وهنا تظهر الصورة يدويًا لمبدأ العمل نفسه."
      },
      {
        "id": "extraction",
        "name": "منطقة استخلاص اللب",
        "en": "Pulp Extraction",
        "image_url": "/labs/factory-extraction.jpg",
        "short": "هرس وعصر لُب المانجو لفصل العصير واللب عن الألياف الخشنة",
        "info": "آلة استخلاص (عصّارة) تضغط لُب المانجو وتفصله عن الألياف والبقايا الصلبة، فيخرج عصير أو لب خام ناعم جاهز للمعالجة. كفاءة الاستخلاص تحدد كمية المنتج النهائي وجودة قوامه."
      },
      {
        "id": "thermal",
        "name": "منطقة المعالجة الحرارية",
        "en": "Thermal Processing (Pasteurization)",
        "image_url": "/labs/factory-thermal.jpg",
        "short": "تسخين العصير لدرجة حرارة محددة ثم تبريده لقتل الميكروبات وتثبيط الإنزيمات",
        "info": "مبادل حراري/سخّان صناعي يرفع حرارة العصير لدرجة وزمن محددين (البسترة) لقتل الميكروبات الممرضة وتثبيط الإنزيمات التي تغيّر اللون والطعم، ثم يُبرَّد بسرعة. هذه الخطوة هي خط الدفاع الأهم ضد فساد العصير."
      },
      {
        "id": "packaging",
        "name": "منطقة التعبئة والتغليف",
        "en": "Filling & Packaging",
        "image_url": "/labs/factory-packaging.png",
        "fit": "contain",
        "short": "تعبئة العصير في عبوات نظيفة محكمة وإغلاقها دون تلامس مع الهواء",
        "info": "خط تعبئة آلي يملأ العبوات بالعصير المعالج ويغلقها بإحكام في بيئة نظيفة، ثم يمررها على سير للتغليف والتاريخ. التعبئة السيئة تعني تلوثًا ثانويًا أو تسربًا يفسد كل ما سبق."
      }
    ],
    "faults": [
      { "id": "f1", "text": "لاحظ مشغّل خط التقشير أن الأتربة والحصى الصغير وصلت مع الثمار إلى الشفرات وتسببت في تآكلها السريع. أي محطة لم تؤدِّ وظيفتها؟" },
      { "id": "f2", "text": "ظهر في العصير طعم مرّ وجزيئات قشر ونوى صغيرة بعد الاستخلاص. أي محطة يجب أن تُراجع أولًا؟" },
      { "id": "f3", "text": "بعد أسبوع من التخزين انتفخت عبوات محكمة الغلق وتغيّر طعم العصير، رغم أن العبوات لم تتسرب. أي مرحلة لم تحقق الحرارة والزمن المطلوبين؟" },
      { "id": "f4", "text": "عبوات كثيرة تخرج بأوزان ناقصة وبها هواء وغطاء غير محكم، مع أن جودة العصير قبل التعبئة كانت ممتازة. أين الخلل؟" }
    ]
  }$cfg$::jsonb;

  v_key := $key${
    "stations": {
      "washing": { "step": 1 },
      "peeling": { "step": 2 },
      "extraction": { "step": 3 },
      "thermal": { "step": 4 },
      "packaging": { "step": 5 }
    },
    "faults": {
      "f1": { "station": "washing" },
      "f2": { "station": "peeling" },
      "f3": { "station": "thermal" },
      "f4": { "station": "packaging" }
    },
    "explanation": "الترتيب الصحيح: الغسيل والتنظيف (1) ← التقشير ونزع النواة (2) ← استخلاص اللب (3) ← المعالجة الحرارية/البسترة (4) ← التعبئة والتغليف (5). الأعطال: الأتربة والحصى في الشفرات سببها الغسيل (f1)، والطعم المر وجزيئات القشر سببها التقشير ونزع النواة (f2)، وانتفاخ العبوات المحكمة سببه فشل البسترة الحرارية (f3)، والأوزان الناقصة والهواء سببها التعبئة والتغليف (f4). والسؤال الحسابي: 720 × 0.70 = 504 كغ."
  }$key$::jsonb;

  select id into t from tasks where room_id = r and title = v_title order by position, id limit 1;
  if t is not null then
    update tasks set
      title = v_title, body = v_body, kind = 'lab', lab_type = 'factory',
      points = greatest(coalesce(points, 0), 25),
      hint = v_hint, lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    update tasks set position = position + 1000 where room_id = r and position >= 2;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 2, v_title, v_body, 'lab', 25, v_hint, 'factory', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;

  if not exists (select 1 from task_questions where task_id = t and prompt = v_qprompt) then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
    values (t, 1, v_qprompt, 'اضرب 720 في (1 − 0.30).', 'اكتب الناتج بالكيلوجرام', 'number')
    returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, '504', 1);
  end if;
end $$;

-- <<< END 042_juice_factory_tour.sql <<<

-- >>> BEGIN 043_module_paths.sql >>>
-- 043: one module can belong to several paths (many-to-many), with a per-path position.
-- Progress stays per ROOM (room_joins / task_completions / score_ledger), so a module shared by two paths
-- shows the same progress in both and never pays out XP or badges twice.
--   * modules.path_id stays as the module's "home" path (admin forms, rooms.path_id sync trigger): nothing existing is changed or removed.
--   * module_paths is back-filled with one row per existing module (same path, same position) => every path looks exactly as before.
--   * a trigger keeps the home-path row in sync when modules.path_id / modules.position are edited.
--   * path_room_links (private view) = rooms of a path, either directly or through a module linked to it.
--   * path_map() also reports upcoming_rooms (unpublished rooms) so a published module can show as "coming soon".
-- Safe to run more than once. Apply it BEFORE 044.

create table if not exists module_paths(
  module_id uuid not null references modules on delete cascade,
  path_id uuid not null references paths on delete cascade,
  position int not null default 0,
  created_at timestamptz not null default now(),
  primary key (module_id, path_id));
create index if not exists module_paths_path_pos_idx on module_paths(path_id, position);

alter table module_paths enable row level security;
drop policy if exists "read module paths" on module_paths;
create policy "read module paths" on module_paths for select
  using (exists(select 1 from modules m where m.id = module_paths.module_id and m.published));
drop policy if exists admin_module_paths on module_paths;
create policy admin_module_paths on module_paths for all to authenticated using (is_admin()) with check (is_admin());
revoke all on module_paths from public, anon, authenticated;
grant select on module_paths to anon, authenticated;
grant insert, update, delete on module_paths to authenticated;

insert into module_paths(module_id, path_id, position)
  select id, path_id, coalesce(position, 0) from modules
  on conflict (module_id, path_id) do nothing;

create or replace function sync_module_primary_path() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'INSERT' then
    insert into module_paths(module_id, path_id, position) values (new.id, new.path_id, coalesce(new.position, 0))
      on conflict (module_id, path_id) do update set position = excluded.position;
  elsif new.path_id is distinct from old.path_id then
    delete from module_paths where module_id = new.id and path_id = old.path_id;
    insert into module_paths(module_id, path_id, position) values (new.id, new.path_id, coalesce(new.position, 0))
      on conflict (module_id, path_id) do update set position = excluded.position;
  elsif new.position is distinct from old.position then
    update module_paths set position = coalesce(new.position, 0) where module_id = new.id and path_id = new.path_id;
  end if;
  return null;
end $$;
revoke execute on function sync_module_primary_path() from public, anon, authenticated;
drop trigger if exists modules_sync_module_paths on modules;
create trigger modules_sync_module_paths after insert or update of path_id, position on modules
  for each row execute function sync_module_primary_path();

-- rooms of a path: direct (rooms.path_id) or through a linked module. Not exposed to API roles.
create or replace view path_room_links as
  select r.path_id, r.id as room_id from rooms r where r.path_id is not null
  union
  select mp.path_id, r.id as room_id from rooms r join module_paths mp on mp.module_id = r.module_id;
revoke all on path_room_links from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions that decide "which rooms are in this path" now use path_room_links / module_paths.
-- For paths without shared modules the results are identical to before.
-- ---------------------------------------------------------------------------
create or replace function _room_unavailable(r rooms) returns boolean language sql stable security definer set search_path=public as $$
  select r.access_status = 'unavailable'
      or (exists(select 1 from paths where id = r.path_id and access_status = 'unavailable')
          -- a shared module stays available while at least one open path still offers it
          and not exists(select 1 from module_paths mp join paths p on p.id = mp.path_id
                         where mp.module_id = r.module_id and p.access_status = 'open')) $$;
revoke execute on function _room_unavailable(rooms) from public, anon, authenticated;

create or replace function issue_certificate(p_path uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; n int; mins int; c certificates; nm text; v_code text; tries int := 0;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into pth from paths where id = p_path and published;
  if not found then raise exception 'path unavailable'; end if;
  select * into c from certificates where user_id = uid and path_id = p_path;
  if not found then
    select count(*), coalesce(sum(est_minutes), 0) into n, mins from rooms where published and id in (select room_id from path_room_links where path_id = p_path);
    if n = 0 then raise exception 'path has no rooms'; end if;
    if exists(select 1 from rooms r where r.id in (select room_id from path_room_links where path_id = p_path) and r.published and not exists(
         select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null))
    then raise exception 'path not completed'; end if;
    select coalesce(nullif(trim(full_name), ''), username) into nm from profiles where id = uid;
    loop
      v_code := 'AGQ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
      begin
        insert into certificates(code, user_id, path_id, learner_name, path_name, est_minutes) values (v_code, uid, p_path, nm, pth.name_ar, mins) returning * into c;
        exit;
      exception when unique_violation then
        select * into c from certificates where user_id = uid and path_id = p_path;
        if found then exit; end if;
        tries := tries + 1; if tries > 5 then raise; end if;
      end;
    end loop;
  end if;
  return jsonb_build_object('code', c.code, 'revoked', c.revoked);
end $$;
revoke execute on function issue_certificate(uuid) from public, anon;
grant execute on function issue_certificate(uuid) to authenticated;

create or replace function _badge_value(uid uuid, ctype text) returns int language sql stable security definer set search_path=public as $$
  select case ctype
    when 'rooms_joined' then (select count(*) from room_joins where user_id = uid)
    when 'rooms_completed' then (select count(*) from room_joins where user_id = uid and completed_at is not null)
    when 'flags_completed' then (select count(*) from task_completions c join tasks t on t.id = c.task_id where c.user_id = uid and t.kind = 'flag')
    when 'tasks_completed' then (select count(*) from task_completions where user_id = uid)
    when 'hard_rooms_completed' then (select count(*) from room_joins j join rooms r on r.id = j.room_id where j.user_id = uid and j.completed_at is not null and r.difficulty in ('hard','insane'))
    when 'paths_completed' then (select count(*) from paths p where p.published
        and exists(select 1 from path_room_links l join rooms r on r.id = l.room_id where l.path_id = p.id and r.published)
        and not exists(select 1 from path_room_links l join rooms r on r.id = l.room_id where l.path_id = p.id and r.published
          and not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null)))
    when 'streak_days' then (select best from _streak(uid))
    when 'active_days' then (select total from _streak(uid))
    when 'level_reached' then (select level from profiles where id = uid)
    when 'xp_reached' then (select xp from profiles where id = uid)
    else 0 end::int $$;
revoke execute on function _badge_value(uuid, text) from public, anon, authenticated;

create or replace function badge_status(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with u as (select coalesce(p_user, auth.uid()) as id),
  path_progress as (
    select p.id,
      exists(
        select 1 from path_room_links l join rooms r on r.id = l.room_id
        where l.path_id = p.id and r.published
      ) as has_rooms,
      exists(
        select 1 from path_room_links l join rooms r on r.id = l.room_id
        where l.path_id = p.id and r.published
          and not exists(
            select 1 from room_joins j
            where j.user_id = u.id and j.room_id = r.id and j.completed_at is not null)
      ) as has_incomplete
    from paths p, u
    where p.published and u.id is not null
  ),
  m as materialized (
    select u.id,
      (select count(*) from room_joins where user_id = u.id)::int as rooms_joined,
      (select count(*) from room_joins where user_id = u.id and completed_at is not null)::int as rooms_completed,
      (select count(*) from task_completions c join tasks t on t.id = c.task_id
        where c.user_id = u.id and t.kind = 'flag')::int as flags_completed,
      (select count(*) from task_completions where user_id = u.id)::int as tasks_completed,
      (select count(*) from room_joins j join rooms r on r.id = j.room_id
        where j.user_id = u.id and j.completed_at is not null and r.difficulty in ('hard', 'insane'))::int as hard_rooms_completed,
      (select count(*) from path_progress pp where pp.has_rooms and not pp.has_incomplete)::int as paths_completed,
      coalesce((select level from profiles where id = u.id), 0) as lvl,
      coalesce((select xp from profiles where id = u.id), 0) as xp
    from u where u.id is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'slug', b.slug, 'name', b.name_ar, 'description', b.description, 'icon', b.icon, 'category', b.category,
      'rarity', b.rarity, 'threshold', b.threshold,
      'value', least(case b.condition_type
        when 'rooms_joined' then m.rooms_joined
        when 'rooms_completed' then m.rooms_completed
        when 'flags_completed' then m.flags_completed
        when 'tasks_completed' then m.tasks_completed
        when 'hard_rooms_completed' then m.hard_rooms_completed
        when 'paths_completed' then m.paths_completed
        when 'streak_days' then s.best
        when 'active_days' then s.total
        when 'level_reached' then m.lvl
        when 'xp_reached' then m.xp
        else 0 end, b.threshold),
      'awarded_at', ub.awarded_at)
    order by (ub.awarded_at is null), b.position), '[]'::jsonb)
  from m
  cross join lateral _streak(m.id) s
  join badges b on true
  left join user_badges ub on ub.user_id = m.id and ub.badge_id = b.id
  where b.active or ub.awarded_at is not null
$$;
revoke execute on function badge_status(uuid) from public, anon;
grant execute on function badge_status(uuid) to anon, authenticated;

create or replace function path_map(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  pth paths;
  res jsonb;
begin
  select * into pth from paths where slug = p_slug and published;
  if not found then return null; end if;

  with mods as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', m.id, 'slug', m.slug, 'title', m.title, 'description', m.description,
             'cover_url', m.cover_url, 'position', mp.position,
             'upcoming_rooms', (select count(*)::int from rooms x where x.module_id = m.id and not x.published))
             order by mp.position, m.title), '[]'::jsonb) as mods_json
    from module_paths mp
    join modules m on m.id = mp.module_id
    where mp.path_id = pth.id and m.published
  ),
  path_rooms as (
    select r.id, r.slug, r.title, r.description, r.cover_url, r.difficulty, r.est_minutes,
           r.completion_points, r.position, r.access_status,
           m.id as module_id
    from rooms r
    join path_room_links l on l.room_id = r.id and l.path_id = pth.id
    left join modules m on m.id = r.module_id and m.published
    where r.published
  ),
  task_stats as (
    select t.room_id, count(*)::int as task_count, coalesce(sum(t.points), 0) as points
    from tasks t
    join path_rooms pr on pr.id = t.room_id
    group by t.room_id
  ),
  done_stats as (
    select t.room_id, count(*)::int as done_count
    from task_completions c
    join tasks t on t.id = c.task_id
    join path_rooms pr on pr.id = t.room_id
    where c.user_id = uid
    group by t.room_id
  ),
  prereq_stats as (
    select p.room_id,
           jsonb_agg(pr.id order by pr.id) as prereq_ids,
           coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'slug', pr.slug, 'title', pr.title) order by pr.id)
             filter (where not exists (
               select 1 from room_joins j
               where j.user_id = uid and j.room_id = pr.id and j.completed_at is not null)), '[]'::jsonb) as missing
    from room_prereqs p
    join rooms pr on pr.id = p.requires_room_id and pr.published
    where exists (select 1 from path_rooms x where x.id = p.room_id)
    group by p.room_id
  ),
  joined as (
    select j.room_id, j.user_id, j.completed_at
    from room_joins j
    join path_rooms pr on pr.id = j.room_id
    where j.user_id = uid
  )
  select jsonb_build_object(
    'path', jsonb_build_object(
      'id', pth.id, 'slug', pth.slug, 'name', pth.name_ar, 'description', pth.description,
      'cover_url', pth.cover_url, 'difficulty', pth.difficulty, 'access_status', pth.access_status,
      'prerequisites', pth.prerequisites, 'certificate_url', pth.certificate_url),
    'modules', (select mods_json from mods),
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'slug', r.slug, 'title', r.title, 'description', r.description, 'cover_url', r.cover_url,
        'difficulty', r.difficulty, 'est_minutes', r.est_minutes,
        'module_id', r.module_id,
        'task_count', coalesce(ts.task_count, 0),
        'total_points', coalesce(ts.points, 0) + r.completion_points,
        'done_count', coalesce(ds.done_count, 0),
        'joined', j.user_id is not null,
        'completed', j.completed_at is not null,
        'prereq_ids', coalesce(ps.prereq_ids, '[]'::jsonb),
        'missing', coalesce(ps.missing, '[]'::jsonb),
        'state', case
          when j.completed_at is not null then 'completed'
          when pth.access_status = 'unavailable' or r.access_status = 'unavailable' then 'unavailable'
          when j.user_id is not null then 'in_progress'
          when jsonb_array_length(coalesce(ps.missing, '[]'::jsonb)) > 0 then 'locked'
          else 'available' end
      ) order by r.position, r.title)
      from path_rooms r
      left join task_stats ts on ts.room_id = r.id
      left join done_stats ds on ds.room_id = r.id
      left join prereq_stats ps on ps.room_id = r.id
      left join joined j on j.room_id = r.id
    ), '[]'::jsonb)
  ) into res;

  return res;
end $$;
revoke execute on function path_map(text) from public;
grant execute on function path_map(text) to anon, authenticated;

create or replace function paths_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  return coalesce((
    with room_stats as (
      select l.path_id,
             count(*)::int as rooms_total,
             coalesce(sum(r.est_minutes), 0) as total_minutes,
             count(*) filter (where j.completed_at is not null)::int as rooms_done
      from path_room_links l
      join rooms r on r.id = l.room_id
      left join room_joins j on j.room_id = r.id and j.user_id = uid
      where r.published
      group by l.path_id
    ),
    mod_stats as (
      select mp.path_id, count(*)::int as modules_total
      from module_paths mp join modules m on m.id = mp.module_id
      where m.published
      group by mp.path_id
    )
    select jsonb_agg(jsonb_build_object(
      'path_id', p.id,
      'rooms_total', coalesce(rs.rooms_total, 0),
      'rooms_done', coalesce(rs.rooms_done, 0),
      'total_minutes', coalesce(rs.total_minutes, 0),
      'modules_total', coalesce(ms.modules_total, 0)))
    from paths p
    left join room_stats rs on rs.path_id = p.id
    left join mod_stats ms on ms.path_id = p.id
    where p.published
  ), '[]'::jsonb);
end $$;
revoke execute on function paths_overview() from public;
grant execute on function paths_overview() to anon, authenticated;
-- <<< END 043_module_paths.sql <<<

-- >>> BEGIN 044_computer_fundamentals_module.sql >>>
-- @production-content
-- 044: موديول «أساسيات الكمبيوتر» — موديول واحد مشترك، يظهر ثانيًا في مسار «أساسيات الزراعة 1» ومسار «أساسيات الهندسة الزراعية 1».
-- يتطلب 043. آمن للتنفيذ أكثر من مرة (لا ينشئ نسخة ثانية ولا يعيد ترتيب شيء بعد أول ربط).
--
--   * الموديول سجل واحد في modules (slug = computer-fundamentals) بغلافه الثابت /modules/computer-fundamentals.jpg
--     ومربوط بالمسارين عبر module_paths بالترتيب 2.
--   * الوحدات السبع غرف بحالة «مسودة» (غير منشورة، بلا مهام): هيكل فقط بوصف وأهداف، والمحتوى والأسئلة تُضاف لاحقًا من لوحة التحكم.
--     لذلك لا تدخل في حساب الشهادات ولا في أي نقاط. عند نشر غرفة تظهر فورًا في المسارين وبنفس التقدم.
--   * الموديولات الأخرى لا يتغير فيها شيء إلا رقم ترتيبها داخل module_paths (الترتيب النسبي كما هو).
--
-- المسارين محددين بالـ slug في المتغيرين التاليين. لو الـ slug مش موجود يحاول الاكتشاف التلقائي بالاسم، ولو فشل يظهر خطأ بقائمة المسارات.
do $$
declare
  c_slug constant text := 'computer-fundamentals';
  c_cover constant text := '/modules/computer-fundamentals.jpg';
  path_a_slug text := 'agriculture-level-1';  -- مسار أساسيات الزراعة 1
  path_b_slug text := 'agri-eng-level-1';  -- مسار أساسيات الهندسة الزراعية 1
  pa uuid; pb uuid; m uuid; v_new boolean := false; v_linked boolean; v_pos int; p uuid; n int; listing text;
  c_title constant text := 'أساسيات الكمبيوتر';
  c_desc constant text := 'يهدف هذا الموديول إلى تعريف طالب الزراعة والهندسة الزراعية بأساسيات استخدام الكمبيوتر، وإدارة الملفات، والتعامل مع البيانات والمعلومات الرقمية، واستخدام الأدوات المكتبية والتقنية التي يحتاجها في دراسته وعمله.';
begin
  if to_regclass('public.module_paths') is null then raise exception '044: شغّل 043_module_paths.sql أولًا ثم أعد تشغيل هذا الملف.'; end if;
  select count(*) into n from paths;
  if n = 0 then raise notice '044: لا توجد مسارات في قاعدة البيانات، تم التخطي.'; return; end if;

  with norm as (
    select p.id, p.slug,
      translate(regexp_replace(lower(coalesce(p.name_ar, '')), '[\s\u0640]+', '', 'g'), '٠١٢٣٤٥٦٧٨٩أإآةى', '0123456789اااهي') as pname,
      translate(regexp_replace(lower(coalesce(p.name_ar, '') || coalesce(s.name_ar, '') || coalesce(d.name_ar, '')), '[\s\u0640]+', '', 'g'), '٠١٢٣٤٥٦٧٨٩أإآةى', '0123456789اااهي') as alll
    from paths p left join specializations s on s.id = p.specialization_id left join domains d on d.id = s.domain_id
  )
  select
    case when exists(select 1 from paths where slug = path_a_slug) then (select id from paths where slug = path_a_slug)
         else coalesce(
           (select case when count(*) = 1 then min(id::text)::uuid end from norm where pname = 'اساسياتالزراعه1'),
           (select case when count(*) = 1 then min(id::text)::uuid end from norm
             where pname like '%اساسيات%' and pname ~ '(^|[^0-9])1([^0-9]|$)'
               and alll like '%الزراعه%' and alll not like '%الهندسه%')) end,
    case when exists(select 1 from paths where slug = path_b_slug) then (select id from paths where slug = path_b_slug)
         else coalesce(
           (select case when count(*) = 1 then min(id::text)::uuid end from norm where pname = 'اساسياتالهندسهالزراعيه1'),
           (select case when count(*) = 1 then min(id::text)::uuid end from norm
             where pname like '%اساسيات%' and pname ~ '(^|[^0-9])1([^0-9]|$)'
               and alll like '%الهندسه%' and alll like '%الزراعيه%')) end
  into pa, pb;

  if pa is null or pb is null or pa = pb then
    select string_agg(slug || '  |  ' || name_ar, E'\n' order by position) into listing from paths;
    raise exception E'044: تعذر تحديد مسار «أساسيات الزراعة 1» (%) أو «أساسيات الهندسة الزراعية 1» (%). اكتب slug المسارين في path_a_slug و path_b_slug أعلى الملف. المسارات الموجودة:\n%',
      coalesce(pa::text, 'غير محدد'), coalesce(pb::text, 'غير محدد'), listing;
  end if;

  -- الموديول (سجل واحد)
  select id into m from modules where slug = c_slug;
  if m is null then
    insert into modules(path_id, slug, title, description, cover_url, published, position)
    values (pa, c_slug, c_title, c_desc, c_cover, true, 2) returning id into m;
    v_new := true;
  else
    -- عند إعادة التنفيذ لا نغيّر بيانات الموديول، فقط نضمن وجود الغلاف إن كان فارغًا
    update modules set cover_url = c_cover
      where id = m and nullif(btrim(coalesce(cover_url, '')), '') is null;
  end if;

  -- ربطه بالمسارين في الترتيب الثاني، مع إبقاء الترتيب النسبي للموديولات الأخرى كما هو.
  -- يعمل أيضًا مع قاعدة طُبّق عليها الملفان الأصليان 042/043 سابقًا: يكمل الغلاف ويصحح الترتيب إلى 2 بلا تكرار.
  foreach p in array array[pa, pb] loop
    select position into v_pos from module_paths where module_id = m and path_id = p;
    v_linked := found;
    if v_linked then
      if v_new and p = pa then
        -- الموديول جديد: الـ trigger أضاف صف المسار الأساسي بالترتيب 2، فنزيح الموديولات الأخرى من الموضع 2 فأعلى
        update module_paths set position = position + 1
          where path_id = p and module_id <> m and position >= 2;
      elsif v_pos is distinct from 2 then
        -- ارتباط قديم بترتيب غير 2 (مثل ناتج الملف الأصلي 043): نعيد صف الموديول إلى 2 مع الحفاظ على الترتيب النسبي للباقي
        with ranked as (
          select mp.module_id, row_number() over (order by mp.position, x.title) as rn
          from module_paths mp join modules x on x.id = mp.module_id
          where mp.path_id = p and mp.module_id <> m
        )
        update module_paths mp
          set position = case when r.rn < 2 then r.rn::int else (r.rn + 1)::int end
          from ranked r
          where mp.path_id = p and mp.module_id = r.module_id;
        update module_paths set position = 2 where module_id = m and path_id = p;
      end if;
    else
      update module_paths set position = position + 1
        where path_id = p and module_id <> m and position >= 2;
      insert into module_paths(module_id, path_id, position) values (m, p, 2)
        on conflict (module_id, path_id) do update set position = excluded.position;
    end if;
  end loop;

  -- الوحدات: غرف مسودة (هيكل فقط). rooms.path_id يُضبط تلقائيًا من مسار الموديول الأساسي.
  insert into rooms(module_id, slug, title, description, difficulty, est_minutes, position, published)
  select m, u.slug, u.title, u.descr, 'easy', 30, u.pos, false
  from (values
    (1, 'cf-computer-components', 'التعرف على الكمبيوتر ومكوناته',
     'مدخل إلى الكمبيوتر ومكوناته المادية والبرمجية. الأهداف: (1) التمييز بين المكونات المادية والبرمجية. (2) معرفة وظيفة المعالج والذاكرة ووحدات التخزين والشاشة وأجهزة الإدخال والإخراج. (3) التمييز بين الحاسوب المكتبي والمحمول والهاتف.'),
    (2, 'cf-operating-systems-windows', 'أنظمة التشغيل والتعامل مع Windows',
     'ما نظام التشغيل وكيف نستخدم Windows يوميًا. الأهداف: (1) فهم دور نظام التشغيل. (2) التعامل مع سطح المكتب وقائمة ابدأ وشريط المهام والإعدادات. (3) تثبيت البرامج وتحديثها وإزالتها بأمان.'),
    (3, 'cf-files-folders', 'الملفات والمجلدات وإدارة البيانات',
     'تنظيم الملفات بطريقة تسهّل الوصول إليها وحمايتها. الأهداف: (1) إنشاء الملفات والمجلدات ونسخها ونقلها وحذفها واسترجاعها. (2) تسمية الملفات وتنظيم المجلدات بشكل واضح. (3) التعرف على أنواع الملفات وامتداداتها وأهمية النسخ الاحتياطي.'),
    (4, 'cf-internet-search', 'استخدام الإنترنت والبحث عن المعلومات',
     'البحث الفعّال وتقييم المصادر. الأهداف: (1) استخدام المتصفح وعلامات التبويب والإشارات المرجعية. (2) صياغة عبارات بحث تعطي نتائج دقيقة. (3) تقييم موثوقية المصدر وتوثيق المرجع.'),
    (5, 'cf-word-excel', 'أساسيات Microsoft Word وExcel',
     'الأدوات المكتبية الأكثر استخدامًا في الدراسة والعمل. الأهداف: (1) كتابة مستند في Word وتنسيقه وحفظه وتصديره. (2) إدخال البيانات في Excel وتنظيمها في جدول. (3) استخدام صيغ حسابية بسيطة وإنشاء رسم بياني.'),
    (6, 'cf-digital-files-cloud', 'التعامل مع الملفات الرقمية والتخزين السحابي',
     'التعامل مع الصور والمستندات وملفات PDF والتخزين السحابي. الأهداف: (1) التمييز بين أنواع الملفات الرقمية الشائعة. (2) ضغط الملفات ومشاركتها. (3) الرفع إلى التخزين السحابي وضبط صلاحيات المشاركة.'),
    (7, 'cf-digital-security', 'الأمن الرقمي وحماية الحسابات والبيانات',
     'عادات بسيطة تحمي حساباتك وبياناتك. الأهداف: (1) إنشاء كلمات مرور قوية وعدم تكرارها. (2) تفعيل التحقق بخطوتين. (3) التعرف على رسائل التصيّد والتحديثات والنسخ الاحتياطي.')
  ) as u(pos, slug, title, descr)
  on conflict (slug) do nothing;

  raise notice '044: module % linked to paths % and % (position 2)', m, pa, pb;
end $$;
-- <<< END 044_computer_fundamentals_module.sql <<<

-- >>> BEGIN 045_juice_factory_hero_cleanup.sql >>>
-- @production-content
-- 045: تنظيف صورة مهمة «جولة داخل مصنع العصائر».
--   * إزالة التعليق/المصدر من أسفل الصورة (لا يظهر كـ figcaption ولا كنص داخل المهمة).
--   * نسبة الصورة موجودة في صفحة الخصوصية (src/pages/Privacy.jsx) و public/labs/CREDITS.md.
--   * الصورة نفسها public/labs/factory-hero.jpg عُدّلت لإزالة الشخص من يمين الصورة.
-- آمن للتنفيذ أكثر من مرة. يعمل على قاعدة طُبّق عليها 042 بالفعل.
do $$
declare
  v_body text;
begin
  select body into v_body
  from tasks
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}')
  order by position, id
  limit 1;

  if v_body is null then
    raise notice '045: factory task not found, skipped.';
    return;
  end if;

  -- No caption under the hero image (empty alt => RichText renders no figcaption).
  v_body := regexp_replace(v_body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg\)', '![](/labs/factory-hero.jpg)', 'g');

  update tasks set body = v_body
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}');

  raise notice '045: factory hero caption removed from the task body.';
end $$;
-- <<< END 045_juice_factory_hero_cleanup.sql <<<

-- >>> BEGIN 046_food_processing_conclusion.sql >>>
-- @production-content
-- 046: Task 3 in the food-processing room (agri-eng-food-processing) — الخاتمة.
--   * مهمة من نوع 'question' بلا إجابة رئيسية (main_answer = false) وبها سؤال واحد من نوع 'ack'
--     (بدون إجابة — تأكيد فقط) حتى تكتمل المهمة بالضغط على «تحقق» دون كتابة أي شيء.
--   * نص الخاتمة: «هذه بداية فقط...» مع تلخيص مهمتي شحنة المانجو وجولة مصنع العصائر.
--   * لا تلمس المهمتين الأولى (شحنة تحت الفحص) والثانية (جولة داخل مصنع العصائر) ولا ترتيبهما.
-- آمن للتنفيذ أكثر من مرة.
do $$
declare
  r uuid; t uuid; q uuid;
  room_slug text := 'agri-eng-food-processing';
  v_title text := 'الخاتمة: هذه بداية فقط';
  v_prompt text := 'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من هدفك.';
  v_body text;
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة هندسة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 046 بعد التأكد من وجود الغرفة';
  end if;

  v_body := $body$## الخاتمة: هذه بداية فقط

وصلت إلى نهاية رحلتك في مهمتي **شحنة المانجو** و**جولة مصنع العصائر**: تعلمت كيف تفحص شحنة المانجو وتفرز الثمار وتقدّر الكمية الصالحة للتصنيع، ثم تابعت رحلة المانجو عبر محطات المصنع الخمس حتى تصبح عبوات عصير جاهزة.

ما تعلمته هنا ليس النهاية، بل **بداية فقط**. أمامك في مجال الزراعة والهندسة الزراعية الكثير لتتعلمه وتستكشفه، فاستمر في التعلم والتطبيق ولا تتوقف عند أول نجاح.

> **هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من أن تصبح مهندسًا زراعيًا متميزًا.**

اضغط على زر **تحقق** لإتمام هذه الخاتمة؛ لا تحتاج إلى كتابة أي إجابة.$body$;

  select id into t from tasks where room_id = r and title = v_title order by position, id limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, coalesce((select max(position) from tasks where room_id = r), 0) + 1, v_title, v_body, 'question', 5, false)
    returning id into t;
  else
    update tasks set title = v_title, body = v_body, kind = 'question', points = 5, main_answer = false
    where id = t;
  end if;

  select id into q from task_questions where task_id = t and kind = 'ack' order by position, id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, coalesce((select max(position) from task_questions where task_id = t), 0) + 1, v_prompt, 'لا إجابة مطلوبة', 'ack')
    returning id into q;
  else
    update task_questions set prompt = v_prompt, placeholder = 'لا إجابة مطلوبة' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null)
    on conflict (question_id) do update set answer = 'ack', tolerance = null;
end $$;
-- <<< END 046_food_processing_conclusion.sql <<<

-- >>> BEGIN 047_complete_conclusion_sentence.sql >>>
-- @production-content
-- 047: إكمال جملة الخاتمة في المهمة الثالثة بغرفة تصنيع المنتجات الزراعية (agri-eng-food-processing).
--   * يستبدل الجملة المقطوعة بنقاط «هذه بداية فقط تحتاج لتعلم أشياء كثيرة استمر فى التعلم ...........»
--     بجملة كاملة: «هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من أن تصبح مهندسًا زراعيًا متميزًا.»
--   * يحدّث نص السؤال (ack) بنفس الجملة الكاملة دون تغيير نوعه أو نقاطه أو ترتيب المهام.
--   * يعمل على قاعدة طُبّق عليها 046 القديم، وآمن لإعادة التنفيذ. لا ينشئ مهمة جديدة.
do $$
declare
  r uuid; t uuid; q uuid;
  room_slug text := 'agri-eng-food-processing';
  v_title text := 'الخاتمة: هذه بداية فقط';
  v_quote text := 'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من أن تصبح مهندسًا زراعيًا متميزًا.';
  v_prompt text := 'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من هدفك.';
  v_body text;
begin
  select id into r from rooms where slug = room_slug;
  if r is null then
    raise notice '047: food-processing room not found, skipped.';
    return;
  end if;

  select id into t from tasks
   where room_id = r and title = v_title and kind = 'question' and main_answer = false
   order by position, id limit 1;
  if t is null then
    select id into t from tasks
     where room_id = r and kind = 'question' and main_answer = false and body like '%هذه بداية فقط%'
     order by position, id limit 1;
  end if;
  if t is null then
    raise notice '047: conclusion task not found, skipped.';
    return;
  end if;

  v_body := $body$## الخاتمة: هذه بداية فقط

وصلت إلى نهاية رحلتك في مهمتي **شحنة المانجو** و**جولة مصنع العصائر**: تعلمت كيف تفحص شحنة المانجو وتفرز الثمار وتقدّر الكمية الصالحة للتصنيع، ثم تابعت رحلة المانجو عبر محطات المصنع الخمس حتى تصبح عبوات عصير جاهزة.

ما تعلمته هنا ليس النهاية، بل **بداية فقط**. أمامك في مجال الزراعة والهندسة الزراعية الكثير لتتعلمه وتستكشفه، فاستمر في التعلم والتطبيق ولا تتوقف عند أول نجاح.

> **$quote$**

اضغط على زر **تحقق** لإتمام هذه الخاتمة؛ لا تحتاج إلى كتابة أي إجابة.$body$;
  v_body := replace(v_body, '$quote$', v_quote);

  update tasks set body = v_body where id = t;

  select id into q from task_questions where task_id = t and kind = 'ack' order by position, id limit 1;
  if q is not null then
    update task_questions set prompt = v_prompt, placeholder = 'لا إجابة مطلوبة' where id = q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null)
      on conflict (question_id) do update set answer = 'ack', tolerance = null;
  end if;
end $$;
-- <<< END 047_complete_conclusion_sentence.sql <<<

-- >>> BEGIN 048_remove_factory_credit_from_task.sql >>>
-- @production-content
-- 048: إزالة سطر «مصدر الصورة» من داخل مهمة «جولة داخل مصنع العصائر».
--   * الصورة تظهر بدون تعليق تحتها وبدون سطر مصدر فوقها داخل نص المهمة.
--   * المصدر محفوظ في صفحة الخصوصية (src/pages/Privacy.jsx) و public/labs/CREDITS.md.
--   * يعمل على قاعدة طُبّق عليها 045 القديم (اللي كان ينقل المصدر فوق الصورة)، وآمن لإعادة التنفيذ.
do $$
declare
  v_body text;
  v_clean text;
begin
  select body into v_body
  from tasks
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}')
  order by position, id
  limit 1;

  if v_body is null then
    raise notice '048: factory task not found, skipped.';
    return;
  end if;

  -- Normalize the hero image (no caption) and drop any credit line about the image source.
  v_clean := regexp_replace(v_body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg\)', '![](/labs/factory-hero.jpg)', 'g');
  v_clean := regexp_replace(v_clean, '^> \*\*مصدر الصورة:\*\*.*$', '', 'gm');
  v_clean := regexp_replace(v_clean, '\n{3,}', E'\n\n', 'g');

  if v_clean is distinct from v_body then
    update tasks set body = v_clean
    where lab_type = 'factory'
      and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}');
    raise notice '048: factory hero credit removed from the task body.';
  else
    raise notice '048: factory task already clean.';
  end if;
end $$;
-- <<< END 048_remove_factory_credit_from_task.sql <<<

-- >>> BEGIN 049_irrigation_water_sources.sql >>>
-- 049: The irrigation/water room (agri-eng-water-irrigation) as a two-task intro.
--   1) Image hotspot: tap the groundwater source (bore well/pump) -> flag AQ{water_source_01}.
--   2) Multiple choice: farm next to a canal -> surface water -> flag AQ{water_source_02}.
--   The four water sources (surface, groundwater, rainwater, stored) are explained in task 1
--   with real photos. Safe to run more than once; run after 048.

do $$
declare
  r uuid;
  t1 uuid;
  t2 uuid;
  v_path uuid;
  v_flag1 text := 'AQ{water_source_01}';
  v_flag2 text := 'AQ{water_source_02}';
  v_cfg1 jsonb;
  v_key1 jsonb;
  v_cfg2 jsonb;
  v_key2 jsonb;
  v_body1 text;
  v_body2 text;
  v_hint1 text;
  v_hint2 text;
  v_title1 text := 'التحدي الأول: صورة البئر';
  v_title2 text := 'التحدي الثاني: المزرعة القريبة من الترعة';
  v_old_title text := 'التحدي الأول: اكتشف مصادر المياه';
  room_slug text := 'agri-eng-water-irrigation';
  path_slug text := 'agri-eng-level-1';
  v_desc text := 'وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. قبل تشغيل أي نظام ري، استكشف مصادر المياه: السطحية، الجوفية، أمطار، ومخزنة، ثم حلّ التحدي الأول (صورة البئر) والتاني (المزرعة القريبة من الترعة).';
begin
  select id into v_path from paths where slug = path_slug;
  if v_path is null then
    raise exception 'لم يتم العثور على المسار %: نفّذ 049 بعد التأكد من وجود المسار', path_slug;
  end if;

  select id into r from rooms where slug = room_slug;
  if r is null then
    insert into rooms(path_id, slug, title, description, difficulty, est_minutes, completion_points, position, published)
    values (v_path, room_slug, 'هندسة نظم المياه والري', v_desc,
      'easy', 30, 20,
      (select coalesce(max(position), 0) + 1 from rooms where path_id = v_path),
      true)
    returning id into r;
  elsif not exists(select 1 from rooms where id = r and published) then
    raise exception 'الغرفة % موجودة لكنها غير منشورة، فلا تُضاف لها مهام', room_slug;
  end if;

  update rooms
     set description = v_desc,
         updated_at = now()
   where id = r;

  v_cfg1 := $cfg${
    "image_url": "/labs/water-bore-well-pump.jpg",
    "prompts": [
      { "id": "groundwater", "text": "المصدر الجوفي (البئر/الطلمبة)" }
    ]
  }$cfg$::jsonb;

  v_key1 := $key${
    "prompts": {
      "groundwater": { "x": 25, "y": 25, "w": 50, "h": 50 }
    },
    "explanation": "الصورة تُظهر طلمبة بئر عميق؛ الماء الجوفي موجود في الطبقات المسامية تحت الأرض ويُرفع بالطلمبة. الترعة والمياه السطحية والأمطار والمخازن مصادر أخرى، لكن المطلوب هنا هو المصدر الجوفي."
  }$key$::jsonb;

  v_cfg2 := $cfg${
    "multiple": false,
    "options": [
      { "id": "a", "text": "المياه الجوفية" },
      { "id": "b", "text": "المياه السطحية" },
      { "id": "c", "text": "مياه الأمطار" }
    ]
  }$cfg$::jsonb;

  v_key2 := $key${
    "options": {
      "a": { "correct": false },
      "b": { "correct": true },
      "c": { "correct": false }
    },
    "explanation": "الترعة مصدر مياه سطحي: الماء يأتي من نهر أو بحيرة أو خزان ويُوزّع عبر القناة إلى الحقل. المياه الجوفية تحتاج بئر وطلمبة، ومياه الأمطار تحتاج جمعًا وتخزينًا؛ هنا القناة قريبة والماء متوفر في مكانها، فالمصدر السطحي هو المستخدم."
  }$key$::jsonb;

  v_hint1 := 'المصدر الجوفي هو المياه تحت الأرض في الآبار، وتُرفع بطلمبة. اضغط على البئر/الطلمبة في الصورة.';
  v_hint2 := 'الترعة قناة مياه سطحية: الماء يأتي من نهر أو بحيرة أو خزان ويُوزّع عبر القناة، لا من بئر ولا من جمع أمطار.';

  v_body1 := $body$## من أين تأتي المياه؟ 💧

وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. لكن قبل تشغيل أي نظام ري، عليك معرفة مصادر المياه المتاحة وكيف يمكن الاستفادة منها.

الماء لا يأتي من مصدر واحد فقط. هناك أربع طرق رئيسية، وكل نوع له استفادته وقيوده:

### 1) المياه السطحية

![قناة ري بين حقول الأرز في بنغلاديش — صورة: MIR ABU KALAM، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-canal-bangladesh.jpg)

الأنهار والترع والمصارف والمستقعات والبحيرات: هذه مياه سطحية. يمكن استخدام مياه الترعة أو النهر في الري إذا كانت متوفرة ومسموح بها. في الأنظمة الحديثة يُنقل الماء عبر قنوات أو أنابيب، ويُوزّع على الحقول بالغسل أو التنقيط أو الرش. الميزة: الوصول الأسهل والكمية الأكبر عادةً. التحدي: التبخر والتسرب في القنوات وتنافس الاستخدامات.

### 2) المياه الجوفية

![طلمبة بئر عميق في مزرعة — صورة: ABHIJEET، CC BY-SA 3.0، ويكيميديا كومنز](/labs/water-bore-well-pump.jpg)

المياه الجوفية موجودة في الطبقات المسامية (الصخور الناعمة المفصولة بالفراغات) تحت الأرض، ونحصل عليها من الآبار. يتم رفعها بطلمبة أو مضخة، ثم تُوزّع على الحقل. الميزة: توفر مستمر غالبًا حتى في فترات الجفاف، ويمكن أن تكون قريبة من الحقل. التحدي: الاستخدام المفرط يخفض مستوى الماء ويزيد خطر شح المياه والملوحة، ويشترط فحص الجودة وصيانة البئر.

### 3) مياه الأمطار

![خزان جمع مياه الأمطار التقليدي في Rajasthan، الهند — صورة: Spiritualfade، ملكية عامة، ويكيميديا كومنز](/labs/water-rain-tank-rajasthan.jpg)

يمكن جمع مياه الأمطار من أسطح المباني أو من سطح الأرض، وتخزينها في خزانات أو بحيرات أو أحواض. تُستخدم في ري المحاصيل ذات الاحتياج المائي المنخفض أو كماء مساعد، وقد تُجمع مع مصادر أخرى أو تُنقّى حسب الجودة. الميزة: مصدر محلي ومجاني نسبيًا يقلل الاعتماد على المياه القريبة. التحدي: يعتمد على هطول الأمطار، ويحتاج جمعًا وتخزينًا وتنظيفًا وحماية من التبخر والطلوخ.

### 4) المياه المخزنة

![بحيرة/خزان لمشروع سابورماتي للري في Rajasthan — صورة: Deccantrap، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-sabarmati-reservoir.jpg)

الخزانات والبحيرات الصناعية والمستقعات تحفظ الماء من موسم إلى آخر، أو من عام إلى آخر. قد تُملأ من نهر أو جدول أو أمطار، ثم تُستخدم في الجفاف. الميزة: تخزين أكبر واستقرار في التوفير. التحدي: التبخر والتسرب والرواسب، وتكلفة البناء والصيانة، وتأثيرات على الموائل والبيئة المائية.

> **معلومة سريعة:** وفقًا لـFAO، نحو 86% من المساحة الزراعية المشوبة عالميًا تُروى بالمياه السطحية، ونحو 19% بالمياه الجوفية. مع انتشار الطلمبات (خاصة الشمسية) أصبح الاعتماد على المياه الجوفية أكبر، مما يرفع خطر الاستخدام المفرط.

## التحدي الأول: صورة البئر (مبتدئ)

في هذه الصورة، شاهد كيف يُرفع الماء الجوفي من بئر عميق. اضغط على المصدر **الجوفي**: الماء الموجود في الطبقات تحت الأرض والذي يُرفع من البئر بالطلمبة.

- اختر «المصدر الجوفي (البئر/الطلمبة)» ثم اضغط على البئر/الطلمبة في الصورة (أو استخدم الأسهم للتحريك).
- إذا ضغطت في مكان البئر/الطلمبة ستظهر لك نتيجة وشرح؛ وإذا ضغطت خارجه فحاول مرة أخرى.$body$;

  v_body2 := $body$## التحدي الثاني: المزرعة القريبة من الترعة

مزرعة تقع بالقرب من ترعة، وتحتاج إلى توفير المياه لري المحاصيل. ما مصدر المياه المستخدم في هذه الحالة؟

- المياه الجوفية.
- المياه السطحية.
- مياه الأمطار.

انتقل إلى المختبر واختر الإجابة الصحيحة. إن كانت صحيحة ستظهر لك نتيجة وشرح؛ وإذا كانت خاطئة فحاول مرة أخرى.$body$;

  select id into t1 from tasks where room_id = r and title = v_title1 order by position, id limit 1;
  if t1 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title1, v_body1, 'lab', 10, v_hint1, 'hotspots', v_cfg1)
    returning id into t1;
  else
    update tasks set
      position = 1,
      title = v_title1,
      body = v_body1,
      kind = 'lab',
      points = 10,
      hint = v_hint1,
      lab_type = 'hotspots',
      lab_config = v_cfg1
    where id = t1;
  end if;

  insert into task_answers(task_id, answer, lab_key) values (t1, v_flag1, v_key1)
  on conflict (task_id) do update
    set answer = excluded.answer,
        lab_key = excluded.lab_key;

  select id into t2 from tasks where room_id = r and title = v_title2 order by position, id limit 1;
  if t2 is null then
    select id into t2 from tasks where room_id = r and title = v_old_title order by position, id limit 1;
    if t2 is null then
      insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
      values (r, 2, v_title2, v_body2, 'lab', 10, v_hint2, 'multiple_choice', v_cfg2)
      returning id into t2;
    else
      update tasks set
        position = 2,
        title = v_title2,
        body = v_body2,
        kind = 'lab',
        points = 10,
        hint = v_hint2,
        lab_type = 'multiple_choice',
        lab_config = v_cfg2
      where id = t2;
    end if;
  else
    update tasks set
      position = 2,
      title = v_title2,
      body = v_body2,
      kind = 'lab',
      points = 10,
      hint = v_hint2,
      lab_type = 'multiple_choice',
      lab_config = v_cfg2
    where id = t2;
  end if;

  insert into task_answers(task_id, answer, lab_key) values (t2, v_flag2, v_key2)
  on conflict (task_id) do update
    set answer = excluded.answer,
        lab_key = excluded.lab_key;
end $$;

-- <<< END 049_irrigation_water_sources.sql <<<

-- >>> BEGIN 050_irrigation_card_challenge.sql >>>
-- 050: Irrigation room (agri-eng-water-irrigation) becomes a single-task room.
--   * Task 2 («المزرعة القريبة من الترعة») is removed.
--   * Task 1 keeps its content (the four water sources) but its challenge is replaced by a new practical
--     game: lab type 'watercards' — a timed card game ("مدير مياه المزرعة"), 8 rounds, 20s each, 3 lives.
--   * Per-round feedback comes from submit_lab ({check:{round,pick}}) so the answer key stays secret.
--   * Flag: AQ{water_source_rush}, plus one text question taken from the task content.
-- Safe to run more than once. Run after 049.

-- 1) Allow the new lab type.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory','watercards'));

-- 2) submit_lab: add the 'watercards' branches while keeping every previous branch.
create or replace function submit_lab(p_task uuid, p_response jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; k jsonb; f text; ok boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task and kind = 'lab';
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select answer into f from task_answers where task_id = p_task;
  select lab_key into k from task_answers where task_id = p_task; k := coalesce(k, '{}'::jsonb);
  -- watercards: per-round instant feedback. Checks one pick against the hidden key, records nothing.
  if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then
    return jsonb_build_object(
      'round', p_response->'check'->>'round',
      'round_ok', coalesce((k->'rounds'->(p_response->'check'->>'round')->>'answer') = (p_response->'check'->>'pick'), false),
      'answer', k->'rounds'->(p_response->'check'->>'round')->>'answer',
      'explanation', k->'rounds'->(p_response->'check'->>'round')->>'why');
  end if;
  begin
    case t.lab_type
    when 'image_match' then
      ok := jsonb_typeof(k->'items') = 'object' and not exists(select 1 from jsonb_each(k->'items') e
              where (p_response->>e.key) is distinct from (e.value->>'option'));
    when 'drag_drop' then
      ok := jsonb_typeof(k->'slots') = 'object' and not exists(select 1 from jsonb_each(k->'slots') e
              where (p_response->>e.key) is distinct from (e.value->>'item'));
    when 'multiple_choice' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}');
    when 'tractor' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}')
        and coalesce(k->>'word', '') <> '' and _norm_ar(p_response->>'word') = _norm_ar(k->>'word')
        and jsonb_typeof(k->'order') = 'array' and coalesce(p_response->'order', '[]'::jsonb) = k->'order';
    when 'engine' then
      ok := jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
    when 'receiving' then
      ok := jsonb_typeof(k->'groups') = 'object'
        and jsonb_typeof(p_response->'decisions') = 'object'
        and not exists(select 1 from jsonb_each(k->'groups') g
              where not coalesce((g.value->'options'->(p_response->'decisions'->>g.key)->>'correct') = 'true', false))
        and abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric)
              <= coalesce((k->>'tolerance')::numeric, 0);
    when 'factory' then
      ok := jsonb_typeof(t.lab_config->'stations') = 'array'
        and jsonb_array_length(t.lab_config->'stations') > 0
        and jsonb_typeof(t.lab_config->'faults') = 'array'
        and jsonb_array_length(t.lab_config->'faults') > 0
        and jsonb_typeof(k->'stations') = 'object'
        and jsonb_typeof(k->'faults') = 'object'
        and jsonb_typeof(p_response->'visited') = 'array'
        and jsonb_typeof(p_response->'mini') = 'object'
        and jsonb_typeof(p_response->'order') = 'array'
        and jsonb_typeof(p_response->'faults') = 'object'
        -- all stations visited (no missing, no unknown ids)
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'visited') v)
          = (select coalesce(array_agg(st->>'id' order by st->>'id'), '{}') from jsonb_array_elements(t.lab_config->'stations') st)
        -- mini challenge: for every station the chosen function is its own id
        and not exists (select 1 from jsonb_array_elements(t.lab_config->'stations') st
          where (p_response->'mini'->>(st->>'id')) is distinct from (st->>'id'))
        -- trace mode: order matches the hidden steps (every station must have a step)
        and (select count(*) from jsonb_array_elements(t.lab_config->'stations') st
              where k->'stations'->(st->>'id')->>'step' is not null) = jsonb_array_length(t.lab_config->'stations')
        and p_response->'order' = coalesce((
          select jsonb_agg(x.id order by x.step)
          from (
            select st->>'id' as id, (k->'stations'->(st->>'id')->>'step')::numeric as step
            from jsonb_array_elements(t.lab_config->'stations') st
          ) x
        ), '[]'::jsonb)
        -- fault quiz: every fault is attributed to the right station
        and not exists (select 1 from jsonb_array_elements(t.lab_config->'faults') fl
          where (p_response->'faults'->>(fl->>'id')) is distinct from (k->'faults'->(fl->>'id')->>'station'));
    when 'watercards' then
      -- every round answered; first-try mistakes must stay within the allowed lives
      ok := jsonb_typeof(k->'rounds') = 'object'
        and jsonb_typeof(p_response->'firsts') = 'object'
        and exists(select 1 from jsonb_each(k->'rounds'))
        and not exists(select 1 from jsonb_each(k->'rounds') e where (p_response->'firsts'->>e.key) is null)
        and (select count(*) from jsonb_each(k->'rounds') e
              where (p_response->'firsts'->>e.key) is distinct from (e.value->>'answer'))
            <= coalesce((k->>'max_mistakes')::int, 2);
    when 'calc' then
      ok := abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric) <= coalesce((k->>'tolerance')::numeric, 0);
    when 'diagnosis' then
      ok := coalesce(k->'diagnoses'->(p_response->>'diagnosis')->>'correct', '') = 'true'
        and (not exists(select 1 from jsonb_each(coalesce(k->'fixes', '{}'::jsonb)) e where e.value->>'correct' = 'true')
             or coalesce(k->'fixes'->(p_response->>'fix')->>'correct', '') = 'true');
    when 'simulation' then
      ok := jsonb_typeof(k->'controls') = 'object' and not exists(select 1 from jsonb_each(k->'controls') e
              where not coalesce(((p_response->'values'->>e.key)::numeric
                between coalesce((e.value->>'min')::numeric, '-Infinity'::numeric) and coalesce((e.value->>'max')::numeric, 'Infinity'::numeric)), false));
    when 'hotspots' then
      ok := jsonb_typeof(k->'prompts') = 'object' and not exists(select 1 from jsonb_each(k->'prompts') e
              where not coalesce((
                ((p_response->e.key->>'x')::numeric between (e.value->>'x')::numeric and (e.value->>'x')::numeric + (e.value->>'w')::numeric)
                and ((p_response->e.key->>'y')::numeric between (e.value->>'y')::numeric and (e.value->>'y')::numeric + (e.value->>'h')::numeric)), false));
    else ok := false;
    end case;
  exception when others then ok := false;
  end;
  ok := coalesce(ok, false);
  if ok then
    return _record(uid, t, true)
      || jsonb_build_object('flag', f, 'explanation', k->>'explanation');
  end if;
  return _record(uid, t, false)
    || jsonb_build_object('explanation', null);
end $$;

revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- 3) Rebuild task 1, delete task 2, add the content question.
do $$
declare
  r uuid; t1 uuid; q uuid; u record; rp int;
  v_flag text := 'AQ{water_source_rush}';
  v_title text := 'التحدي العملي: مدير مياه المزرعة';
  v_old_titles text[] := array['التحدي الأول: صورة البئر', 'التحدي الأول: اكتشف مصادر المياه', 'التحدي العملي: مدير مياه المزرعة'];
  v_old2 text := 'التحدي الثاني: المزرعة القريبة من الترعة';
  v_qprompt text := 'ما الوسيلة التي تُرفع بها المياه الجوفية من البئر إلى الحقل؟';
  v_hint text := 'اقرأ فقرة «المياه الجوفية» أعلاه: ما الذي يرفع الماء من البئر؟ وفي الجولات التي لا تعرف إجابتها، اقرأ الشرح بعد كل اختيار.';
  v_desc text := 'وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. استكشف مصادر المياه: السطحية، الجوفية، الأمطار، والمخزنة، ثم أنجز التحدي العملي «مدير مياه المزرعة» لتختار المصدر المناسب لكل موقف قبل أن ينتهي الوقت.';
  v_cfg jsonb;
  v_key jsonb;
  v_body text;
  room_slug text := 'agri-eng-water-irrigation';
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'غرفة الري (agri-eng-water-irrigation) غير موجودة: نفّذ 050 بعد 049';
  end if;

  v_body := $body$## من أين تأتي المياه؟ 💧

وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. لكن قبل تشغيل أي نظام ري، عليك معرفة مصادر المياه المتاحة وكيف يمكن الاستفادة منها.

الماء لا يأتي من مصدر واحد فقط. هناك أربع طرق رئيسية، وكل نوع له استفادته وقيوده:

### 1) المياه السطحية

![قناة ري بين حقول الأرز في بنغلاديش — صورة: MIR ABU KALAM، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-canal-bangladesh.jpg)

الأنهار والترع والمصارف والمستقعات والبحيرات: هذه مياه سطحية. يمكن استخدام مياه الترعة أو النهر في الري إذا كانت متوفرة ومسموح بها. في الأنظمة الحديثة يُنقل الماء عبر قنوات أو أنابيب، ويُوزّع على الحقول بالغسل أو التنقيط أو الرش. الميزة: الوصول الأسهل والكمية الأكبر عادةً. التحدي: التبخر والتسرب في القنوات وتنافس الاستخدامات.

### 2) المياه الجوفية

![طلمبة بئر عميق في مزرعة — صورة: ABHIJEET، CC BY-SA 3.0، ويكيميديا كومنز](/labs/water-bore-well-pump.jpg)

المياه الجوفية موجودة في الطبقات المسامية (الصخور الناعمة المفصولة بالفراغات) تحت الأرض، ونحصل عليها من الآبار. يتم رفعها بطلمبة أو مضخة، ثم تُوزّع على الحقل. الميزة: توفر مستمر غالبًا حتى في فترات الجفاف، ويمكن أن تكون قريبة من الحقل. التحدي: الاستخدام المفرط يخفض مستوى الماء ويزيد خطر شح المياه والملوحة، ويشترط فحص الجودة وصيانة البئر.

### 3) مياه الأمطار

![خزان جمع مياه الأمطار التقليدي في Rajasthan، الهند — صورة: Spiritualfade، ملكية عامة، ويكيميديا كومنز](/labs/water-rain-tank-rajasthan.jpg)

يمكن جمع مياه الأمطار من أسطح المباني أو من سطح الأرض، وتخزينها في خزانات أو بحيرات أو أحواض. تُستخدم في ري المحاصيل ذات الاحتياج المائي المنخفض أو كماء مساعد، وقد تُجمع مع مصادر أخرى أو تُنقّى حسب الجودة. الميزة: مصدر محلي ومجاني نسبيًا يقلل الاعتماد على المياه القريبة. التحدي: يعتمد على هطول الأمطار، ويحتاج جمعًا وتخزينًا وتنظيفًا وحماية من التبخر والطلوخ.

### 4) المياه المخزنة

![بحيرة/خزان لمشروع سابورماتي للري في Rajasthan — صورة: Deccantrap، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-sabarmati-reservoir.jpg)

الخزانات والبحيرات الصناعية والمستقعات تحفظ الماء من موسم إلى آخر، أو من عام إلى آخر. قد تُملأ من نهر أو جدول أو أمطار، ثم تُستخدم في الجفاف. الميزة: تخزين أكبر واستقرار في التوفير. التحدي: التبخر والتسرب والرواسب، وتكلفة البناء والصيانة، وتأثيرات على الموائل والبيئة المائية.

> **هل تعلم؟**
> تعتمد الزراعة المروية عالميًا على مصدرين رئيسيين للمياه: المياه السطحية، مثل الأنهار والترع، والمياه الجوفية التي يتم استخراجها من الآبار.
>
> ووفقًا لتقرير FAO، توفر المياه السطحية نحو 62% والمياه الجوفية نحو 38% من المساحة المجهزة للري في البيانات الواردة بالتقرير.
>
> ومع انتشار الطلمبات التي تعمل بالطاقة الشمسية، أصبح ضخ المياه الجوفية أقل تكلفة في بعض المناطق، وهو ما قد يزيد خطر الاستنزاف إذا لم تتم مراقبة كميات المياه المسحوبة.

## التحدي العملي: مدير مياه المزرعة ⏱️

الآن دورك. في المختبر ستدير مزرعة تحت الضغط: كل جولة تعرض عليك **موقفًا ميدانيًا** أو **وصفًا لمصدر مياه** (ميزته وتحدياته)، وعليك أن تختار بطاقة المصدر المناسب قبل أن ينتهي الوقت.

- ثماني جولات، ولكل جولة **20 ثانية**.
- معك **3 قلوب**: كل إجابة خاطئة أو انتهاء للوقت يخسّرك قلبًا، وإذا انتهت القلوب أعد التحدي من البداية.
- بعد كل اختيار يظهر لك لماذا كانت الإجابة صحيحة أو خاطئة، فاستفد منه في الجولات التالية.
- عند إنهاء كل الجولات اضغط «تحقق من الإجابة» داخل المختبر ليظهر لك **العلم**، ثم اكتبه في خانة الإجابة وأجب عن السؤال الأخير.

> **نصيحة:** راجع الأنواع الأربعة أعلاه قبل البدء: السطحية، الجوفية، الأمطار، والمخزنة، وانتبه لميزة كل نوع وتحديه.$body$;

  v_cfg := $cfg${
  "flag": true,
  "seconds": 20,
  "lives": 3,
  "sources": [
    {
      "id": "surface",
      "name": "المياه السطحية",
      "en": "Surface"
    },
    {
      "id": "ground",
      "name": "المياه الجوفية",
      "en": "Ground"
    },
    {
      "id": "rain",
      "name": "مياه الأمطار",
      "en": "Rain"
    },
    {
      "id": "stored",
      "name": "المياه المخزنة",
      "en": "Stored"
    }
  ],
  "rounds": [
    {
      "id": "r1",
      "tag": "موقف ميداني",
      "text": "مزرعتك تقع على ضفة ترعة، والماء متوفر أمامك طوال العام. من أين ستأخذ مياه الري؟"
    },
    {
      "id": "r2",
      "tag": "موقف ميداني",
      "text": "أرضك بعيدة عن أي ترعة أو نهر، وتحتها طبقة مياه يمكن الوصول إليها بحفر بئر وتركيب طلمبة. ما المصدر الذي ستجهّزه؟"
    },
    {
      "id": "r3",
      "tag": "موقف ميداني",
      "text": "جاء موسم الأمطار، ولديك صوبة ذات سقف كبير، وتريد جمع الماء من السقف لري محصول يحتاج كمية قليلة من الماء. ما المصدر؟"
    },
    {
      "id": "r4",
      "tag": "موقف ميداني",
      "text": "جاء الصيف وانخفض الماء حولك، لكن لديك خزانًا كبيرًا امتلأ في الشتاء. من أي مصدر سترويّ الآن؟"
    },
    {
      "id": "r5",
      "tag": "من أنا؟",
      "text": "ميزتي: متوفرة باستمرار حتى في فترات الجفاف. تحدّيي: الإفراط في السحب يخفض مستوى الماء ويزيد خطر شح المياه والملوحة."
    },
    {
      "id": "r6",
      "tag": "من أنا؟",
      "text": "ميزتي: الوصول الأسهل والكمية الأكبر عادةً. تحدّيي: التبخر والتسرب في القنوات وتنافس الاستخدامات."
    },
    {
      "id": "r7",
      "tag": "من أنا؟",
      "text": "ميزتي: مصدر محلي ومجاني نسبيًا. تحدّيي: أعتمد على هطول الأمطار، وأحتاج جمعًا وتخزينًا وتنظيفًا وحماية من التبخر."
    },
    {
      "id": "r8",
      "tag": "من أنا؟",
      "text": "ميزتي: أحفظ الماء من موسم إلى آخر لأُستخدم وقت الجفاف. تحدّياتي: التبخر والتسرب والرواسب، وتكلفة البناء والصيانة."
    }
  ]
}$cfg$::jsonb;

  v_key := $key${
  "max_mistakes": 2,
  "rounds": {
    "r1": {
      "answer": "surface",
      "why": "الترعة مصدر سطحي: الماء متاح في مكانه ويُوزَّع عبر القناة إلى الحقل، فلا حاجة لبئر ولا لجمع أمطار."
    },
    "r2": {
      "answer": "ground",
      "why": "المياه الجوفية موجودة في الطبقات المسامية تحت الأرض، وتُرفع من البئر بطلمبة أو مضخة."
    },
    "r3": {
      "answer": "rain",
      "why": "مياه الأمطار تُجمع من الأسطح أو سطح الأرض وتُخزَّن في خزانات، وتناسب المحاصيل قليلة الاحتياج للماء."
    },
    "r4": {
      "answer": "stored",
      "why": "المياه المخزنة في الخزانات والبحيرات الصناعية تحفظ الماء من موسم إلى آخر لتُستخدم وقت الجفاف."
    },
    "r5": {
      "answer": "ground",
      "why": "هذه صفة المياه الجوفية: توفر مستمر غالبًا، لكن الاستخدام المفرط يخفض المنسوب ويحتاج فحص الجودة وصيانة البئر."
    },
    "r6": {
      "answer": "surface",
      "why": "هذه صفة المياه السطحية (أنهار وترع ومصارف وبحيرات): كميتها كبيرة، لكن القنوات تفقد جزءًا منها بالتبخر والتسرب."
    },
    "r7": {
      "answer": "rain",
      "why": "هذه صفة مياه الأمطار: محلية ورخيصة، لكنها تعتمد على الهطول وتحتاج جمعًا وتخزينًا وتنظيفًا."
    },
    "r8": {
      "answer": "stored",
      "why": "هذه صفة المياه المخزنة (خزانات وبحيرات صناعية): استقرار في التوفير، مقابل تكلفة وفاقد بالتبخر والتسرب."
    }
  },
  "explanation": "المياه السطحية (ترع وأنهار): وصول أسهل وكمية أكبر. الجوفية (بئر وطلمبة): متوفرة في الجفاف لكن الإفراط يخفض المنسوب. الأمطار: محلية ومجانية لكنها موسمية وتحتاج جمعًا. المخزنة: تحفظ الماء من موسم لآخر مقابل تكلفة وفاقد بالتبخر والتسرب."
}$key$::jsonb;

  select id into t1 from tasks where room_id = r and title = any(v_old_titles) order by position, id limit 1;
  if t1 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title, v_body, 'lab', 20, v_hint, 'watercards', v_cfg)
    returning id into t1;
  else
    update tasks set position = 1, title = v_title, body = v_body, kind = 'lab', points = 20,
      hint = v_hint, lab_type = 'watercards', lab_config = v_cfg
    where id = t1;
  end if;

  insert into task_answers(task_id, answer, lab_key) values (t1, v_flag, v_key)
  on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;

  -- Task 2 is removed (answers, attempts, completions and questions cascade; score_ledger keeps its rows).
  delete from tasks where room_id = r and id <> t1 and title = v_old2;

  update rooms set description = v_desc, updated_at = now() where id = r;

  -- Learners who had finished the old task 1 but not the old task 2 now have every task done:
  -- close the room for them once and award the completion points once.
  select completion_points into rp from rooms where id = r;
  for u in
    select j.user_id from room_joins j
     where j.room_id = r and j.completed_at is null
       and exists(select 1 from task_completions c where c.user_id = j.user_id and c.task_id = t1)
  loop
    update room_joins set completed_at = now() where user_id = u.user_id and room_id = r and completed_at is null;
    if not exists(select 1 from score_ledger where user_id = u.user_id and room_id = r and reason = 'room_complete') then
      insert into score_ledger(user_id, room_id, reason, points) values (u.user_id, r, 'room_complete', rp);
      update profiles set xp = xp + rp where id = u.user_id;
    end if;
  end loop;

  -- One question from the task content (the flag itself is asked by the lab's own answer box).
  if not exists (select 1 from task_questions where task_id = t1 and prompt = v_qprompt) then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
    values (t1, 1, v_qprompt, 'ابحث في فقرة المياه الجوفية عن الأداة التي تُرفع بها المياه.', 'اكتب الإجابة', 'text')
    returning id into q;
    insert into task_question_answers(question_id, answer) values (q, 'طلمبة|مضخة|الطلمبة|المضخة|بطلمبة|بمضخة|بالطلمبة|بالمضخة|طلمبة أو مضخة|طلمبة او مضخة|مضخة أو طلمبة|مضخة او طلمبة|طلمبة مياه|مضخة مياه');
  end if;
end $$;

-- <<< END 050_irrigation_card_challenge.sql <<<

-- >>> BEGIN 051_irrigation_pumps_and_careers.sql >>>
-- 051: Add two exploratory tasks to the irrigation/water room (agri-eng-water-irrigation):
--   * Task 2 «كيف تصل المياه إلى المزرعة؟» — pumps, centrifugal vs submersible, pumping station
--     components, electric vs internal-combustion drive; kind 'question', no Lab, 2 text questions
--     with one-word answers, secret accepted answers and a letter-count condition
--     (task_questions.letter_count + submit_question).
--   * Task 3 «ماذا يدرس مهندس نظم المياه والري وأين يعمل؟» — 8 study subjects + career paths as
--     illustrated icon cards (no photos), no Lab, no graded questions. Completion reuses the ack
--     mechanism (kind 'ack', placeholder 'content_done') and the room renders it as a single
--     reading-completion button, not a question form.
--   * Task 1 (the watercards challenge from 050) is left untouched.
-- Run after 050. Safe to run more than once.

-- Letter-count condition for short-answer questions: null = no condition (all existing questions).
alter table task_questions add column if not exists letter_count int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_questions_letter_count_check') then
    alter table task_questions add constraint task_questions_letter_count_check
      check (letter_count is null or letter_count between 1 and 60);
  end if;
end $$;

-- submit_question: same as 032 (ack branch) plus an optional exact letter-count gate for text answers.
-- Letter counting strips spaces/tashkeel/tatweel and applies the same Arabic letter normalization as
-- answer matching, so an answer whose letter count differs is rejected before comparing answers.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; letters int; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  if q.kind = 'ack' then
    ok := true;
  else
    select * into a from task_question_answers where question_id = q.id;
    if not found then raise exception 'question has no answer'; end if;
    if q.letter_count is not null then
      letters := char_length(_norm_ar(p_answer));
      if letters <> q.letter_count then
        return jsonb_build_object('correct', false, 'length_mismatch', true, 'expected_length', q.letter_count);
      end if;
    end if;
    if a.tolerance is not null then
      begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
      exception when others then ok := false; end;
    elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
    else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
    end if;
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, case when q.kind = 'ack' then '' else trim(p_answer) end) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;

do $$
declare
  r uuid;
  t1 uuid;
  t2 uuid;
  t3 uuid;
  q1 uuid;
  q2 uuid;
  qack uuid;
  room_slug text := 'agri-eng-water-irrigation';
  v_t2_title text := 'كيف تصل المياه إلى المزرعة؟';
  v_t3_title text := 'ماذا يدرس مهندس نظم المياه والري وأين يعمل؟';
  v_q1 text := 'ما الوظيفة الأساسية لطلمبة المياه في نظام الري؟';
  v_q2 text := 'ما اسم الطلمبة التي تُغمر داخل الماء في البئر أو الخزان؟';
  v_q1_hint text := 'كلمة واحدة من 4 حروف تبدأ بـ «الـ»: هي إعطاء الماء طاقة ليتحرك من المصدر إلى الحقل. اكتب الكلمة بدون علامات ترقيم.';
  v_q2_hint text := 'كلمة واحدة من 7 حروف تبدأ بـ «الـ»: النوع الآخر من الطلمبات يُركّب على سطح الأرض خارج الماء. اكتب الكلمة بدون علامات ترقيم.';
  v_q1_answer text := 'الضخ|الضّخ';
  v_q2_answer text := 'الغاطسة|الغاطسه';
  v_ack_prompt text := 'راجعت بطاقات المواد والمسارات المهنية، وأصبحت جاهزًا للخطوة التالية.';
  v_body2 text;
  v_body3 text;
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'غرفة الري (agri-eng-water-irrigation) غير موجودة أو غير منشورة: نفّذ 051 بعد 049 و050';
  end if;

  select id into t1 from tasks
   where room_id = r and lab_type = 'watercards'
   order by position, id limit 1;
  if t1 is null then
    raise exception 'المهمة الأولى (watercards) غير موجودة: نفّذ 050 قبل 051';
  end if;

  v_body2 := $body$## كيف تصل المياه إلى المزرعة؟

تخيل أن عندك بئرًا عميقًا أو ترعة بعيدة عن الحقل. الماء لا يصعد من نفسه إلى الحقل، ولا يمتلك الضغط الكافي ليصل إلى كل نبات. هنا تظهر **الطلمبة (Pump)**: هي التي تعطي الماء الطاقة اللازمة ليتحرك من المصدر إلى الحقل أو شبكة الري.

### لماذا نحتاج إلى الطلمبات؟

- **رفع المياه** من مصدر منخفض (بئر، ترعة، خزان) إلى الحقل أو خزان أعلى.
- **زيادة الضغط** لتشغيل الرشاشات والنقاطات.
- **نقل كميات كبيرة** من الماء بسرعة مناسبة وفي وقت قصير.

### ما هي طلمبة المياه؟

**طلمبة المياه (Water Pump)** آلة تحول **الطاقة الميكانيكية** (حركة) القادمة من محرك كهربائي أو محرك احتراق داخلي إلى **طاقة هيدروليكية** في الماء (ضغط وحركة)، فتدفعه من مكان إلى آخر.

> **بعبارة واحدة:** الوظيفة الأساسية للطلمبة هي **الضخ (Pumping)**: إعطاء الماء طاقة وضغطًا ليتحرك من المصدر إلى الحقل أو شبكة الري.

### نوعان أساسيان من الطلمبات

#### 1) الطلمبة الطاردة المركزية (Centrifugal Pump)

![طلمبة طاردة مركزية أحادية الكتلة — صورة: KishanMalaviyaatCHETAK ELECTRICALS، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-pump-centrifugal.jpg)

تعمل بواسطة **الدوّار/الريشة (Impeller)** الذي يدور داخل جسم الطلمبة، فيقذف الماء إلى الخارج ويولّد ضغطًا يدفعه في ماسورة الطرد. تُركّب عادةً **على سطح الأرض** بجانب المصدر أو داخل غرفة الطلمبات، ويسحبها الماء عبر **ماسورة السحب (Suction Pipe)**.

- **مكان التركيب الشائع:** على سطح الأرض خارج الماء (محطة رفع أو بجوار خزان/ترعة).
- **طريقة الاستخدام:** مناسبة للمياه النظيفة نسبيًا، ولضخ كميات كبيرة في محطات الرفع وشبكات الري بالرش والتنقيط.

#### 2) الطلمبة الغاطسة (Submersible Pump)

![طلمبة غاطسة داخل أنبوب بئر — صورة: Mar11، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-pump-submersible.jpg)

الطلمبة والمحرك الكهربائي معًا في جسم مغلق محكم ضد الماء، ويُغمر الجسم **داخل الماء** في البئر أو الخزان. تدفع الماء من العمق مباشرة إلى أعلى عبر ماسورة الطرد، فلا تحتاج إلى ماسورة سحب طويلة من السطح.

> **بعبارة أخرى:** الطلمبة التي تُغمر داخل الماء في البئر أو الخزان هي **الطلمبة الغاطسة (Submersible Pump)**.

- **مكان التركيب الشائع:** مغمورة داخل الماء في البئر أو الخزان.
- **طريقة الاستخدام:** مناسبة للآبار العميقة والخزانات، وتعمل بهدوء نسبيًا؛ تحتاج اختيارًا مناسبًا للعمق والتصريف وتأمينًا للكهرباء.

### مقارنة سريعة

| وجه المقارنة | الطلمبة الطاردة المركزية (Centrifugal) | الطلمبة الغاطسة (Submersible) |
| --- | --- | --- |
| مكان التركيب | على سطح الأرض خارج الماء (غرفة الطلمبات أو بجوار المصدر) | مغمورة داخل الماء في البئر أو الخزان |
| طريقة الاستخدام | تسحب الماء عبر ماسورة السحب ثم تدفعه إلى شبكة الري | تدفع الماء من داخل الماء إلى أعلى عبر ماسورة الطرد |
| الأنسب لـ | المصادر السطحية والخزانات ومحطات الرفع | الآبار العميقة والخزانات |

> **الفرق الأساسي:** الطلمبة الطاردة المركزية تُركّب على سطح الأرض خارج الماء، بينما الطلمبة الغاطسة تُغمر داخل الماء في البئر أو الخزان.

### محطة الرفع (Pumping Station): كيف ينتقل الماء؟

![مخطط مبسط لمحطة رفع مياه زراعية](/labs/water-pump-station-diagram.svg)

مكونات محطة الرفع الأساسية بالترتيب:

1. **مصدر المياه (Water Source):** بئر، ترعة، خزان، أو بحيرة.
2. **ماسورة السحب (Suction Pipe):** تنقل الماء من المصدر إلى الطلمبة (لا توجد في الطلمبة الغاطسة؛ لأن الطلمبة نفسها داخل الماء).
3. **الطلمبة (Pump):** ترفع الماء وتعطيه الضغط اللازم.
4. **المحرك (Motor / Engine):** يدير الطلمبة ويوفر الطاقة الميكانيكية.
5. **ماسورة الطرد (Discharge Pipe):** تنقل الماء إلى الحقل أو شبكة الري (رش/تنقيط) أو الخزان.

![محطة رفع مياه زراعية بمواسير الطرد — صورة: Le plombier du désert، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-pump-station.jpg)

### تشغيل الطلمبة: كهرباء أم محرك احتراق داخلي؟

- **محرك كهربائي (Electric Motor):** هادئ ونظيف وأسهل في التشغيل الآلي والصيانة، لكنه يحتاج مصدر كهرباء مناسبًا (شبكة أو طاقة شمسية).
- **محرك احتراق داخلي (Internal Combustion Engine):** يعمل بالديزل أو البنزين، ومفيد حيث لا تتوفر الكهرباء، لكنه يحتاج وقودًا وصيانة أكثر، ويصدر ضوضاء وعوادم.

> **اختيار الطلمبة والمحرك** يعتمد على: كمية المياه المطلوبة، ارتفاع الرفع، نوع المصدر (بئر عميق أم ترعة)، وتوفر الكهرباء أو الوقود.

## اختبر فهمك

بعد قراءة الشرح، أجب عن السؤالين التاليين. إجابة كل سؤال **كلمة واحدة**، وعدد حروفها موضح بعدد الشرطات السفلية في خانة الإجابة، ولا تُقبل إجابة يختلف عدد حروفها. يمكنك الرجوع إلى الفقرات أعلاه، والإجابة الصحيحة لا تظهر قبل المحاولة.$body$;

  v_body3 := $body$## ماذا يدرس مهندس نظم المياه والري؟

مهندس نظم المياه والري (Water Systems & Irrigation Engineer) لا يقتصر عمله على تركيب المواسير. هو يخطط ويحسب ويصمم وينفذ أنظمة تنقل الماء من المصدر إلى النبات ثم تصرف الزائد، بحيث يصل الماء المناسب في الوقت المناسب وبأقل هدر ممكن.

## أولًا: المواد التي يدرسها (ماذا يدرس؟)

:::cards
- 💧 | الري السطحي (Surface Irrigation) | توصيل الماء إلى سطح الحقل بالجاذبية عبر قنوات أو خطوط. يدرس المهندس ميل الأرض وطول الخطوط وزمن دخول الماء حتى يروي كل جزء بدون إغراق النبات أو هدر الماء. **واقعيًا:** يُستخدم كثيرًا في الأراضي المستوية ومحاصيل مثل الحبوب والأرز.
- 🌧️ | الري بالرش (Sprinkler Irrigation) | شبكة مواسير ورشاشات توزع الماء مثل المطر. يدرس المهندس الضغط المناسب والمسافات بين الرشاشات وتصريف كل رشاش. **واقعيًا:** مناسب للأراضي غير المستوية والخضر والأعلاف والمحاصيل التي تحتاج تغطية منتظمة.
- 💦 | الري بالتنقيط (Drip Irrigation) | إيصال الماء ببطء إلى جذر النبات عبر النقاطات (Emitters) والخراطيم. يدرس المهندس عدد النقاطات وتصريفها لكل نبات وزمن التشغيل. **واقعيًا:** يوفّر الماء ويقلل الأعشاب والأمراض الورقية لأنه يبلل منطقة الجذور فقط.
- 🌊 | الصرف الزراعي (Agricultural Drainage) | التخلص من الماء الزائد فوق سطح الأرض أو تحت سطحها عبر مصارف مفتوحة أو مواسير صرف مطمورة. **واقعيًا:** يحمي الجذور من الاختناق ويمنع ارتفاع منسوب الماء وتملّح التربة، خاصة بعد الأمطار الغزيرة أو الري الزائد.
- ⚙️ | الطلمبات (Pumps) | اختيار الطلمبة المناسبة (طاردة مركزية أو غاطسة) وحساب كمية المياه المطلوبة (التصريف) وارتفاع الرفع والطاقة اللازمة. **واقعيًا:** الطلمبة هي قلب محطة الرفع التي تنقل الماء من المصدر إلى الحقل أو الخزان.
- 🔥 | محركات الاحتراق الداخلي (Internal Combustion Engines) | كيف يحوّل المحرك الوقود (ديزل/بنزين) إلى حركة ميكانيكية تدير الطلمبة، وما يلزمه للعمل من وقود وزيت وتبريد وهواء. **واقعيًا:** يُستخدم لتشغيل مضخات الري في الحقول البعيدة التي لا يصل إليها كهرباء.
- 📐 | استصلاح الأراضي والمساحة (Land Reclamation & Surveying) | قراءة الخريطة ورفع المناسيب والحدود وحساب الميول وحجوم الحفر والردم قبل الزراعة وتصميم الشبكات. **واقعيًا:** بدون مساحة دقيقة قد يسير الماء في الاتجاه الخطأ أو يغرق جزء من الأرض، وتساعد المساحة أيضًا في استصلاح الأراضي غير الصالحة للزراعة.
- 💻 | التصميم باستخدام AutoCAD | رسم مخططات شبكات الري والصرف والخزانات ومحطات الرفع والمقاطع التنفيذية بدقة على الحاسوب. **واقعيًا:** المخططات هي «خريطة العمل» التي يقرؤها المهندس في المكتب والفني في الموقع ليعرف أين تمر المواسير وأقطارها ومناسيبها.
:::

## ثانيًا: أين يعمل مهندس نظم المياه والري؟ (المسارات المهنية)

> **تخصصك الأساسي** هو هندسة نظم المياه والري: شبكات الري والصرف، الطلمبات، الخزانات، ومحطات الرفع. أما مسارات مثل اللاندسكيب والزراعة المائية والمساحة المتخصصة فهي **مجالات إضافية ممكنة** يمكن دخولها بمهارات ودورات مناسبة، وليست وظائف مضمونة بعد التخرج.

### المسارات الأساسية المرتبطة مباشرة بالتخصص

:::cards
- 🏗️ | مهندس ري الموقع (Site Irrigation Engineer) | مسار أساسي | يشرف على تنفيذ شبكات الري والصرف في الموقع: قراءة المخططات، ومتابعة الحفر والتركيب والاختبار، وحل المشكلات مع العمال والمقاول. **المهارات:** إشراف، تواصل، قراءة رسومات، ومتابعة جودة.
- 📝 | مهندس المكتب الفني (Technical Office Engineer) | مسار أساسي | يحوّل التصميم إلى رسومات تنفيذية وكميات وجداول وحسابات ومستندات للمشروع، وينسّق بين المكتب والموقع. **المهارات:** AutoCAD، حسابات الكميات، تنظيم ومراجعة.
:::

### مسارات إضافية ممكنة (تحتاج مهارات أو دورات خاصة)

:::cards
- 📍 | مهندس المساحة (Surveying Engineer) | مسار إضافي | المساحة مهارة أساسية في الاستصلاح وتصميم الشبكات، ويمكن التخصص فيها كمسار إضافي باستخدام أجهزة مثل الـTotal Station والـGPS. **ملاحظة:** يحتاج تدريبًا عمليًا على الأجهزة والبرامج.
- 🌿 | مهندس اللاندسكيب الناعم (Softscape Engineer) | مسار إضافي | يهتم بالنباتات والمسطحات الخضراء والتشجير وتوزيع النباتات وأنظمة ري الحدائق. **ملاحظة:** مسار إضافي يحتاج معرفة بالنباتات وتصميم الحدائق.
- 🧱 | مهندس اللاندسكيب الصلب (Hardscape Engineer) | مسار إضافي | يهتم بالأرصفة والممرات والبردورات والأسوار والبرك والنوافير والأعمال الخرسانية في المساحات الخارجية. **ملاحظة:** مسار إضافي يميل إلى التصميم الإنشائي والمعماري للمساحات الخارجية.
- 🌳 | مهندس اللاندسكيب (Landscape Engineer) | مسار إضافي | يجمع التخطيط المتكامل للمساحات الخارجية: النباتات والمسارات والإضاءة والصرف وأنظمة الري. **ملاحظة:** مسار إضافي يجمع بين الجانب الزراعي والتصميمي والهندسي.
- 🐟 | الزراعة المائية والأكوابونيك (Hydroponics & Aquaponics) | مسار إضافي | الزراعة المائية (Hydroponics) تعني زراعة النباتات بدون تربة في محلول مغذٍ، والأكوابونيك (Aquaponics) يدمج تربية الأسماك مع النباتات في دورة مياه واحدة. يدرس المهندس فيها كمية المياه والأكسجين والمغذيات والحموضة (pH) وتشغيل المضخات. **ملاحظة:** مسار إضافي متخصص يحتاج دورات وتدريبًا عمليًا.
:::

### خلاصة المسارات

| المسار | موقعه من تخصص نظم المياه والري |
| --- | --- |
| مهندس ري الموقع / المكتب الفني | مسار أساسي مباشر |
| مهندس المساحة | مهارة أساسية في الاستصلاح، وتخصص إضافي ممكن |
| اللاندسكيب (ناعم / صلب / عام) | مسار إضافي يحتاج معرفة بالنباتات والتصميم |
| الزراعة المائية والأكوابونيك | مسار إضافي متخصص يحتاج دورات وتدريبًا |

> **تذكير مهم:** هذه مسارات ممكنة وليست ضمانًا لوظيفة. يختلف سوق العمل من بلد لآخر ومن سنة لأخرى، وبعض المسارات تحتاج دورات أو خبرة عملية. ابدأ بأساس قوي في تخصصك ثم طوّر مهاراتك حسب اهتمامك.

## الخلاصة

مهندس نظم المياه والري يفهم دورة الماء من المصدر إلى الجذر ثم إلى الصرف، ويترجم ذلك إلى تصميمات وحسابات وتنفيذ. ركّز على المواد الأساسية، وتعلّم **AutoCAD** والمساحة والحسابات، ثم استكشف المسارات الإضافية التي تناسبك.

بعد الانتهاء من القراءة اضغط زر **«أنهيت قراءة المهمة»** بالأسفل لإكمال المهمة.$body$;

  -- ---------------------------------------------------------------------------------------------
  -- Task 2: pumps and how water reaches the farm (2 short-answer questions, no Lab).
  -- ---------------------------------------------------------------------------------------------
  select id into t2 from tasks
   where room_id = r and title = v_t2_title
   order by position, id limit 1;
  if t2 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, main_answer)
    values (r, 2, v_t2_title, v_body2, 'question', 15, null, false)
    returning id into t2;
  else
    update tasks set
      position = 2,
      title = v_t2_title,
      body = v_body2,
      kind = 'question',
      points = 15,
      hint = null,
      main_answer = false,
      lab_type = null,
      lab_config = null
    where id = t2;
  end if;

  select id into q1 from task_questions
   where task_id = t2 and position = 1
   order by id limit 1;
  if q1 is null then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind, letter_count)
    values (t2, 1, v_q1, v_q1_hint, '____', 'text', 4)
    returning id into q1;
  else
    update task_questions set
      position = 1,
      prompt = v_q1,
      hint = v_q1_hint,
      placeholder = '____',
      kind = 'text',
      letter_count = 4
    where id = q1;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q1, v_q1_answer, null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  select id into q2 from task_questions
   where task_id = t2 and position = 2
   order by id limit 1;
  if q2 is null then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind, letter_count)
    values (t2, 2, v_q2, v_q2_hint, '_______', 'text', 7)
    returning id into q2;
  else
    update task_questions set
      position = 2,
      prompt = v_q2,
      hint = v_q2_hint,
      placeholder = '_______',
      kind = 'text',
      letter_count = 7
    where id = q2;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q2, v_q2_answer, null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  delete from task_questions where task_id = t2 and id not in (q1, q2);

  -- ---------------------------------------------------------------------------------------------
  -- Task 3: what the water-systems engineer studies and where they work.
  -- Icon cards only, no photos, no Lab, no graded questions: completion is a reading ack rendered
  -- by Room.jsx as a single button (placeholder 'content_done').
  -- ---------------------------------------------------------------------------------------------
  select id into t3 from tasks
   where room_id = r and title = v_t3_title
   order by position, id limit 1;
  if t3 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, main_answer)
    values (r, 3, v_t3_title, v_body3, 'question', 10, null, false)
    returning id into t3;
  else
    update tasks set
      position = 3,
      title = v_t3_title,
      body = v_body3,
      kind = 'question',
      points = 10,
      hint = null,
      main_answer = false,
      lab_type = null,
      lab_config = null
    where id = t3;
  end if;

  select id into qack from task_questions
   where task_id = t3 and kind = 'ack'
   order by position, id limit 1;
  if qack is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind, letter_count)
    values (t3, 1, v_ack_prompt, 'content_done', 'ack', null)
    returning id into qack;
  else
    update task_questions set
      position = 1,
      prompt = v_ack_prompt,
      placeholder = 'content_done',
      kind = 'ack',
      letter_count = null
    where id = qack;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (qack, 'ack', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  delete from task_questions where task_id = t3 and id <> qack;
end $$;

-- <<< END 051_irrigation_pumps_and_careers.sql <<<

-- >>> BEGIN 052_food_processing_careers_cards.sql >>>
-- @production-content
-- 052: Food-processing room (agri-eng-food-processing).
--   1) Replace the existing Task 3 «الخاتمة: هذه بداية فقط» IN PLACE with
--      «هتدرس إيه وهتشتغل إيه؟» (same task id, room and position; no new task):
--      study subjects, career paths and useful courses as icon cards only (no photos, no images),
--      no Lab, no graded questions. Completion reuses the existing ack mechanism
--      (kind 'ack', placeholder 'finish_task') rendered by Room.jsx as a single
--      «إنهاء المهمة» button after the content.
--   2) Remove the old hero image `/labs/factory-hero.jpg` from the factory-tour task body
--      (the image that showed a woman in production); no other part of Task 1 or Task 2 changes.
-- Task 1 and Task 2 keep their ids, positions, labs and questions.
-- Run after 051. Safe to run more than once.
do $$
declare
  r uuid;
  t uuid;
  qack uuid;
  v_task record;
  v_clean text;
  room_slug text := 'agri-eng-food-processing';
  v_t3_title text := 'هتدرس إيه وهتشتغل إيه؟';
  v_ack_prompt text := 'راجعت بطاقات المواد والمسارات المهنية والكورسات، وأصبحت جاهزًا للخطوة التالية.';
  v_body3 text;
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة هندسة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 052 بعد التأكد من وجود الغرفة';
  end if;

  -- Remove the old hero image (and any leftover source line) from Task 2's body.
  for v_task in
    select id, body from tasks
     where room_id = r
       and (body like '%/labs/factory-hero.jpg%' or body like '%USAID in Africa%')
  loop
    v_clean := regexp_replace(v_task.body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg(?:\s+"[^"]*")?\)', '', 'g');
    v_clean := regexp_replace(v_clean, '^>\s*\*\*مصدر الصورة:\*\*.*$', '', 'gm');
    v_clean := regexp_replace(v_clean, E'\n{3,}', E'\n\n', 'g');
    v_clean := btrim(v_clean);
    update tasks set body = v_clean where id = v_task.id;
  end loop;

  v_body3 := $body$## هتدرس إيه وهتشتغل إيه؟

بعد ما تعرفنا على مفهوم التصنيع الزراعي ومراحل تحويل المنتجات الزراعية إلى منتجات صالحة للاستخدام والتداول، تعالَ نتعرف على طبيعة الدراسة في القسم، وإيه المجالات اللي ممكن تشتغل فيها بعد التخرج.

## أولًا: هتدرس إيه في القسم؟

:::cards
- 🍎 | هندسة الصناعات الغذائية (Food Industries Engineering) | دراسة المنتجات الغذائية وخصائصها وطرق التعامل معها أثناء التصنيع.
- 🔥 | عمليات التصنيع الغذائي (Food Processing Operations) | عمليات التشكيل والمعالجة والعمليات الحرارية والحفظ والتجفيف والتبخير.
- ⚙️ | هندسة وحدات التشغيل (Unit Operations) | المعدات والوحدات المستخدمة داخل المصانع وطريقة عملها.
- 📐 | تصميم خطوط الإنتاج (Production Line Design) | تخطيط خطوط الإنتاج وتوزيع المعدات لتحقيق كفاءة التشغيل.
- 💧 | المضخات والمعدات (Pumps & Equipment) | أنواع المضخات واستخدامها في نقل السوائل داخل المنشآت الصناعية.
- ♻️ | معالجة المخلفات وإعادة التدوير (Waste Treatment & Recycling) | معالجة المخلفات الناتجة عن التصنيع والاستفادة منها.
- 📊 | دراسة الجدوى الاقتصادية (Feasibility Study) | تقييم المشروعات الصناعية والتكاليف والجدوى الاقتصادية.
- 📏 | التصميم الهندسي (Engineering Design) | استخدام AutoCAD في الرسم والتخطيط الهندسي.
:::

## ثانيًا: هتشتغل إيه بعد التخرج؟

:::cards
- ✅ | مهندس جودة (Quality Engineer) | متابعة جودة المنتجات ومطابقتها للمواصفات.
- 🏭 | مهندس إنتاج (Production Engineer) | متابعة خطوط الإنتاج وتنظيم التشغيل ومراقبة كفاءة المعدات.
- 🔄 | مهندس عمليات تصنيع (Process Engineer) | متابعة وتطوير عمليات المعالجة والتشكيل والتصنيع.
- 🥫 | مهندس حفظ وتصنيع غذائي (Food Preservation Engineer) | العمل في عمليات حفظ المنتجات مثل التجفيف والتبخير.
- 📦 | مهندس تعبئة وتغليف (Packaging Engineer) | متابعة عمليات التعبئة والتغليف والحفاظ على المنتج أثناء التخزين والنقل.
:::

> **ملاحظة مهمة:** المسارات الوظيفية تختلف حسب المصنع، وبعض الوظائف تحتاج إلى تدريب عملي وخبرة إضافية.

## ثالثًا: كورسات تساعدك في التخصص

:::cards
- 🛡️ | HACCP | نظام تحليل المخاطر ونقاط التحكم الحرجة لضمان سلامة الغذاء.
- 📋 | ISO 22000 | المواصفة الدولية لإدارة سلامة الغذاء في المنشآت الغذائية.
- 🧼 | GMP | ممارسات التصنيع الجيدة لضمان النظافة والجودة داخل المصنع.
- 🍽️ | Food Safety | أساسيات سلامة الغذاء والتعامل الصحي مع المنتجات الغذائية.
- 🔍 | FSSC 22000 | نظام إدارة سلامة الغذاء المعتمد للمصنعين وتجار التجزئة.
- 📐 | AutoCAD | الرسم والتخطيط الهندسي للمعدات وخطوط الإنتاج.
- 🦺 | Occupational Health and Safety | أساسيات الصحة والسلامة المهنية في بيئة العمل الصناعية.
:::

> **اختيار الكورسات** يعتمد على المسار المهني الذي يريد الطالب التخصص فيه؛ ابدأ بالأساسيات ثم اختر الكورسات التي تناسب الوظيفة التي تستهدفها.

## الخاتمة

قسم هندسة تصنيع المنتجات الزراعية يجمع بين الهندسة والتصنيع والتشغيل والجودة، بهدف تحويل المواد الخام الزراعية إلى منتجات ذات قيمة يمكن حفظها وتداولها واستهلاكها.

دلوقتي بقيت عارف طبيعة القسم، والمواد اللي هتدرسها، والمجالات اللي ممكن تبدأ فيها مستقبلك المهني.

بعد الانتهاء من القراءة اضغط زر **«إنهاء المهمة»** بالأسفل لإكمال المهمة.$body$;

  -- Replace the existing conclusion task in place: same id, room and position.
  select id into t from tasks
   where room_id = r and kind = 'question' and main_answer = false
     and (title like '%الخاتمة%' or title = v_t3_title or body like '%هذه بداية فقط%' or body like '%## الخاتمة%')
   order by position, id limit 1;
  if t is null then
    raise exception 'المهمة الثالثة (الخاتمة) غير موجودة في غرفة هندسة تصنيع المنتجات الزراعية: نفّذ 052 بعد 046';
  end if;

  update tasks set
    title = v_t3_title,
    body = v_body3,
    kind = 'question',
    points = 5,
    hint = null,
    main_answer = false,
    lab_type = null,
    lab_config = null,
    image_url = null
  where id = t;

  select id into qack from task_questions
   where task_id = t and kind = 'ack'
   order by position, id limit 1;
  if qack is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, v_ack_prompt, 'finish_task', 'ack')
    returning id into qack;
  else
    update task_questions set
      position = 1,
      prompt = v_ack_prompt,
      placeholder = 'finish_task',
      kind = 'ack'
    where id = qack;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (qack, 'ack', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  delete from task_questions where task_id = t and id <> qack;
end $$;
-- <<< END 052_food_processing_careers_cards.sql <<<

-- >>> BEGIN 053_question_letter_counts_standard.sql >>>
-- @production-content
-- 053: Letter-count checking becomes the standard for every non-ack question in every room.
--   * task_questions.letter_counts int[] stores the allowed normalized letter counts, derived
--     automatically from the accepted answer key (alternatives separated by |). This supports
--     questions whose accepted answers differ in length (e.g. طلمبة / مضخة) without dropping any
--     accepted answer.
--   * task_questions.letter_count stays as the single count when the answer key yields exactly one
--     length (kept for backward compatibility / existing UI assumptions); it is null for multi-length
--     keys and for ack (no-answer) questions.
--   * Triggers keep both columns in sync whenever a question is created/changes kind or its secret
--     answer row is inserted/updated/deleted, so every future admin-created question gets the
--     letter-count condition automatically (this is the standard system, not a per-question option).
--   * Backfills all existing questions in place: no question, task or room is removed or reordered.
--   * submit_question enforces the allowed letter count(s) for every non-ack question before
--     comparing answers. A mismatch does not consume an attempt, same as 051.
-- Run after 052. Safe to run more than once.

alter table task_questions add column if not exists letter_count int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_questions_letter_count_check') then
    alter table task_questions add constraint task_questions_letter_count_check
      check (letter_count is null or letter_count between 1 and 60);
  end if;
end $$;
alter table task_questions add column if not exists letter_counts int[];

-- Allowed normalized letter counts for a question answer key.
-- Normalization matches answer matching: strips whitespace/tashkeel/tatweel and normalizes
-- hamza/ya/ta-marbuta, case-insensitively. Returns null for ack questions or empty keys.
create or replace function _question_letter_counts(p_kind text, p_answer text) returns int[]
language sql immutable set search_path=public as $$
  select case when p_kind = 'ack' then null else (
    select array_agg(distinct lengths.l order by lengths.l)
      from (
        select char_length(_norm_ar(lower(alt))) as l
          from unnest(string_to_array(coalesce(p_answer, ''), '|')) alt
      ) lengths
     where lengths.l > 0
  ) end
$$;

-- Recompute letter_counts/letter_count for one question from its stored kind and answer key.
create or replace function _sync_question_letter_counts(p_question uuid) returns void
language plpgsql security definer set search_path=public as $$
declare
  q task_questions;
  lens int[];
begin
  select * into q from task_questions where id = p_question;
  if not found then return; end if;

  if q.kind = 'ack' then
    update task_questions set letter_counts = null, letter_count = null where id = p_question;
    return;
  end if;

  lens := _question_letter_counts(q.kind,
    (select answer from task_question_answers where question_id = p_question));
  update task_questions
     set letter_counts = lens,
         letter_count = case
           when coalesce(array_length(lens, 1), 0) = 1 and lens[1] between 1 and 60 then lens[1]
           else null
         end
   where id = p_question;
end $$;

create or replace function _trg_task_question_letter_counts() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  perform _sync_question_letter_counts(new.id);
  return new;
end $$;

create or replace function _trg_task_question_answer_letter_counts() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'DELETE' then
    perform _sync_question_letter_counts(old.question_id);
    return old;
  end if;
  perform _sync_question_letter_counts(new.question_id);
  return new;
end $$;

drop trigger if exists trg_task_question_letter_counts on task_questions;
create trigger trg_task_question_letter_counts
after insert or update of kind on task_questions
for each row execute function _trg_task_question_letter_counts();

drop trigger if exists trg_task_question_answer_letter_counts on task_question_answers;
create trigger trg_task_question_answer_letter_counts
after insert or update or delete on task_question_answers
for each row execute function _trg_task_question_answer_letter_counts();

revoke all on function _question_letter_counts(text, text) from public, anon, authenticated;
revoke all on function _sync_question_letter_counts(uuid) from public, anon, authenticated;
revoke all on function _trg_task_question_letter_counts() from public, anon, authenticated;
revoke all on function _trg_task_question_answer_letter_counts() from public, anon, authenticated;

-- Backfill every existing question in place.
do $$
declare r record;
begin
  for r in select id from task_questions loop
    perform _sync_question_letter_counts(r.id);
  end loop;
end $$;

-- submit_question: same as 051 plus the allowed letter count(s) condition for every non-ack question.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; letters int; lens int[]; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  if q.kind = 'ack' then
    ok := true;
  else
    select * into a from task_question_answers where question_id = q.id;
    if not found then raise exception 'question has no answer'; end if;
    lens := q.letter_counts;
    if lens is null then lens := _question_letter_counts(q.kind, a.answer); end if;
    if lens is null and q.letter_count is not null then lens := array[q.letter_count]; end if;
    if lens is not null then
      letters := char_length(_norm_ar(p_answer));
      if not (letters = any(lens)) then
        return jsonb_build_object(
          'correct', false,
          'length_mismatch', true,
          'expected_length', case when array_length(lens, 1) = 1 then lens[1] else null end,
          'expected_lengths', to_jsonb(lens)
        );
      end if;
    end if;
    if a.tolerance is not null then
      begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
      exception when others then ok := false; end;
    elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
    else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
    end if;
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, case when q.kind = 'ack' then '' else trim(p_answer) end) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;
-- <<< END 053_question_letter_counts_standard.sql <<<

-- >>> BEGIN 054_single_answer_and_letter_limit.sql >>>
-- @production-content
-- 054: Single-answer questions (standard) + input is capped at the answer's letter count.
--   * Every question accepts exactly one answer. Any legacy multi-alternative key (text separated
--     by |) is collapsed to its first non-empty alternative. A BEFORE trigger does the same for any
--     future insert/update (including admin saves or a historical migration re-run), and a CHECK
--     constraint guarantees no stored answer contains |.
--   * letter_counts / letter_count therefore become a single value per non-ack question, derived
--     from that one stored answer and kept in sync by the 053 triggers.
--   * submit_question compares the typed answer against that single stored answer only
--     (orthographic normalization between أ/ا، ة/ه، ى/ي and diacritics/spaces still applies).
--   * The student UI drops the «عدد الحروف» line and limits the input to that count.
-- Run after 053. Safe to run more than once.

-- 1) Canonical single answer: first non-empty alternative (trimmed).
create or replace function _single_question_answer(p_answer text) returns text
language sql immutable set search_path=public as $$
  select coalesce(
    (select btrim(alt)
       from unnest(string_to_array(coalesce(p_answer, ''), '|')) alt
      where _norm_ar(alt) <> ''
      limit 1),
    btrim(split_part(coalesce(p_answer, ''), '|', 1))
  )
$$;

-- 2) Normalize every existing answer key and keep future writes single-answer automatically.
update task_question_answers
   set answer = _single_question_answer(answer)
 where position('|' in coalesce(answer, '')) > 0;

create or replace function _trg_task_question_answer_single() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  new.answer := _single_question_answer(new.answer);
  return new;
end $$;

drop trigger if exists trg_task_question_answer_single on task_question_answers;
create trigger trg_task_question_answer_single
before insert or update of answer on task_question_answers
for each row execute function _trg_task_question_answer_single();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_question_answers_single_answer_check') then
    alter table task_question_answers
      add constraint task_question_answers_single_answer_check
      check (position('|' in answer) = 0);
  end if;
end $$;

-- 3) One answer => one allowed letter count (normalized length of that answer).
create or replace function _question_letter_counts(p_kind text, p_answer text) returns int[]
language sql immutable set search_path=public as $$
  select case
    when p_kind = 'ack' or _norm_ar(_single_question_answer(p_answer)) = '' then null
    else array[char_length(_norm_ar(lower(_single_question_answer(p_answer))))]
  end
$$;

-- Re-sync every question in place (no question/task is removed or reordered).
do $$
declare r record;
begin
  for r in select id from task_questions loop
    perform _sync_question_letter_counts(r.id);
  end loop;
end $$;

revoke all on function _single_question_answer(text) from public, anon, authenticated;
revoke all on function _question_letter_counts(text, text) from public, anon, authenticated;
revoke all on function _trg_task_question_answer_single() from public, anon, authenticated;

-- 4) submit_question: letter-count gate stays the standard; matching uses the single stored answer.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; letters int; lens int[]; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  if q.kind = 'ack' then
    ok := true;
  else
    select * into a from task_question_answers where question_id = q.id;
    if not found then raise exception 'question has no answer'; end if;
    lens := q.letter_counts;
    if lens is null then lens := _question_letter_counts(q.kind, a.answer); end if;
    if lens is null and q.letter_count is not null then lens := array[q.letter_count]; end if;
    if lens is not null then
      letters := char_length(_norm_ar(p_answer));
      if not (letters = any(lens)) then
        return jsonb_build_object(
          'correct', false,
          'length_mismatch', true,
          'expected_length', case when array_length(lens, 1) = 1 then lens[1] else null end,
          'expected_lengths', to_jsonb(lens)
        );
      end if;
    end if;
    if a.tolerance is not null then
      begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
      exception when others then ok := false; end;
    elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
    else ok := _norm_ar(lower(a.answer)) = _norm_ar(lower(p_answer)) and _norm_ar(a.answer) <> '';
    end if;
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, case when q.kind = 'ack' then '' else trim(p_answer) end) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;
-- <<< END 054_single_answer_and_letter_limit.sql <<<

-- >>> BEGIN 055_badge_rarity_stats.sql >>>
-- نسبة المتعلمين الذين حصلوا على كل شارة (تظهر في صفحة الشارات: «نادرة: 4%»).
create or replace function badge_rarity_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'slug', b.slug,
      'pct', round(100.0 * coalesce(c.n, 0) / greatest(t.n, 1), 1)) order by b.position), '[]'::jsonb)
  from badges b
  cross join (select count(*) as n from profiles) t
  left join (select badge_id, count(*) as n from user_badges group by badge_id) c on c.badge_id = b.id
  where b.active
$$;
revoke execute on function badge_rarity_stats() from public;
grant execute on function badge_rarity_stats() to anon, authenticated;
-- <<< END 055_badge_rarity_stats.sql <<<

-- >>> BEGIN 056_image_credits.sql >>>
-- يجمع تلقائيا مصادر الصور من محتوى الغرف المنشورة: أي صورة markdown وصفها (أو تعليقها) فيه
-- «— صورة: الاسم، الرخصة، المصدر» أو «(Flickr، CC BY)» تظهر في صفحة الخصوصية بلا تعديل يدوي.
-- الواجهة تخفي هذا السطر من تحت الصورة (src/lib/imageCredit.js) وتعرضه هناك.
create or replace function image_credits() returns jsonb
language sql stable security definer set search_path = public as $$
  with src as (
    select t.body as txt from tasks t join rooms r on r.id = t.room_id where r.published and t.body is not null
    union all
    select r.description from rooms r where r.published and r.description is not null
  ),
  imgs as (
    select m[2] as url, coalesce(nullif(m[3], ''), m[1]) as cap
    from src, regexp_matches(src.txt, '!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)', 'g') as m
  ),
  parsed as (
    select url,
      trim(regexp_replace(regexp_replace(cap, '\s*[—–-]\s*(?:الصورة|صورة)\s*:.*$', ''),
                          '\s*\([^()]*(?:CC\s*BY|Flickr|Wikimedia|ويكيميديا)[^()]*\)\s*$', '', 'i')) as label,
      coalesce((regexp_match(cap, '[—–-]\s*(?:الصورة|صورة)\s*:\s*(.*)$'))[1],
               (regexp_match(cap, '\(([^()]*(?:CC\s*BY|Flickr|Wikimedia|ويكيميديا)[^()]*)\)\s*$', 'i'))[1]) as credit
    from imgs
  )
  select coalesce(jsonb_agg(distinct jsonb_build_object('src', url, 'label', label, 'credit', trim(credit))), '[]'::jsonb)
  from parsed where credit is not null and trim(credit) <> ''
$$;
revoke execute on function image_credits() from public;
grant execute on function image_credits() to anon, authenticated;
-- <<< END 056_image_credits.sql <<<

-- >>> BEGIN 057_levels_21.sql >>>
-- 21 مستوى بأسماء ونقاط ثابتة (0x1 Neophyte … 0x15 GRANDMASTER). الاسم يُخزَّن في name_ar كما هو بالإنجليزية.
insert into levels(level, name_ar, min_xp) values
  (1,  'Neophyte',      0),
  (2,  'Apprentice',    200),
  (3,  'Pathfinder',    500),
  (4,  'Seeker',        1000),
  (5,  'Visionary',     1500),
  (6,  'Voyager',       2000),
  (7,  'Adept',         3000),
  (8,  'Hacker',        4000),
  (9,  'Mage',          8000),
  (10, 'Wizard',        12000),
  (11, 'Master',        15000),
  (12, 'Guru',          17000),
  (13, 'Legend',        20000),
  (14, 'Guardian',      35000),
  (15, 'TITAN',         50000),
  (16, 'SAGE',          65000),
  (17, 'VANGUARD',      80000),
  (18, 'SHOGUN',        95000),
  (19, 'ASCENDED',      110000),
  (20, 'MYTHIC',        130000),
  (21, 'GRANDMASTER',   150000)
on conflict (level) do update set name_ar = excluded.name_ar, min_xp = excluded.min_xp;

-- إعادة حساب مستوى كل المتعلمين على الجدول الجديد
update profiles set level = coalesce((select max(level) from levels where min_xp <= profiles.xp), 1);
-- <<< END 057_levels_21.sql <<<

