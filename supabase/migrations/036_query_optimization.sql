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
