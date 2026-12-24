-- 066: Room ratings (1–10 "would you recommend this room?" score) + learner "reset progress" for one room.
--  * room_ratings: one row per (learner, room). Learners rate a room only after completing it, through
--    rate_room(); they can change their score later. Writing directly to the table is blocked by grants/RLS.
--  * room_ratings_report(): admin-only JSON used by the admin panel (per-room averages/distribution + list).
--  * reset_room_progress(p_room): lets a learner clear their own progress in a single room (tasks, questions,
--    attempts, the room's score ledger rows, affected activity days, badges that are no longer earned and
--    certificates of paths containing the room). The join row stays (room goes back to "in progress"),
--    XP/level are reduced accordingly, and the learner's rating is kept as feedback.
-- @production-content (messages for Admins/learners are Arabic; safe to run more than once)

-- ---------------------------------------------------------------------------
-- 1) Table + RLS
-- ---------------------------------------------------------------------------
create table if not exists room_ratings (
  user_id uuid not null references profiles(id) on delete cascade,
  room_id uuid not null references rooms(id) on delete cascade,
  score int not null check (score between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, room_id)
);
create index if not exists room_ratings_room_idx on room_ratings(room_id);

alter table room_ratings enable row level security;

drop policy if exists "read own room ratings" on room_ratings;
create policy "read own room ratings" on room_ratings for select to authenticated
  using (user_id = auth.uid() or is_admin());

-- No direct writes from clients: rate_room() is the only write path (and the report function is admin-only).
revoke all on room_ratings from public, anon, authenticated;
grant select on room_ratings to authenticated;

-- ---------------------------------------------------------------------------
-- 2) rate_room(): submit or change the caller's rating for a completed room
-- ---------------------------------------------------------------------------
create or replace function rate_room(p_room uuid, p_score int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  was boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  if p_score is null or p_score < 1 or p_score > 10 then raise exception 'invalid score'; end if;
  if not exists (select 1 from rooms where id = p_room and published) then raise exception 'room unavailable'; end if;
  if not exists (
    select 1 from room_joins where user_id = uid and room_id = p_room and completed_at is not null
  ) then raise exception 'room not completed'; end if;

  select exists (select 1 from room_ratings where user_id = uid and room_id = p_room) into was;
  insert into room_ratings(user_id, room_id, score)
  values (uid, p_room, p_score)
  on conflict (user_id, room_id) do update
    set score = excluded.score, updated_at = now();

  return jsonb_build_object('score', p_score, 'updated', was);
end $$;
revoke execute on function rate_room(uuid, int) from public, anon;
grant execute on function rate_room(uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) room_ratings_report(): admin monitoring payload (summary per room + list of ratings)
-- ---------------------------------------------------------------------------
create or replace function room_ratings_report() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  res jsonb;
begin
  if not is_admin() then raise exception 'forbidden'; end if;

  select jsonb_build_object(
    'summary', coalesce((
      select jsonb_agg(jsonb_build_object(
        'room_id', r.id,
        'title', r.title,
        'slug', r.slug,
        'published', r.published,
        'count', s.n,
        'average', s.average,
        'promoters', s.promoters,
        'detractors', s.detractors,
        'last_at', s.last_at,
        'distribution', coalesce(d.dist, '{}'::jsonb)
      ) order by s.n desc, s.average desc, r.title)
      from (
        select room_id,
               count(*)::int as n,
               round(avg(score), 2) as average,
               count(*) filter (where score >= 9)::int as promoters,
               count(*) filter (where score <= 6)::int as detractors,
               max(updated_at) as last_at
        from room_ratings
        group by room_id
      ) s
      join rooms r on r.id = s.room_id
      left join (
        select room_id, jsonb_object_agg(score::text, c) as dist
        from (
          select room_id, score, count(*)::int as c
          from room_ratings
          group by room_id, score
        ) x
        group by room_id
      ) d on d.room_id = s.room_id
    ), '[]'::jsonb),
    'ratings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', rr.user_id,
        'room_id', rr.room_id,
        'score', rr.score,
        'created_at', rr.created_at,
        'updated_at', rr.updated_at,
        'room_title', r.title,
        'username', pr.username,
        'full_name', pr.full_name
      ) order by rr.updated_at desc)
      from room_ratings rr
      join rooms r on r.id = rr.room_id
      left join profiles pr on pr.id = rr.user_id
    ), '[]'::jsonb)
  ) into res;

  return res;
end $$;
revoke execute on function room_ratings_report() from public, anon;
grant execute on function room_ratings_report() to authenticated;

-- ---------------------------------------------------------------------------
-- 4) reset_room_progress(): learner resets their own progress in one room
-- ---------------------------------------------------------------------------
create or replace function reset_room_progress(p_room uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_tz text;
  new_xp int;
  pts_removed int := 0;
  n_tasks int := 0;
  n_questions int := 0;
  n_attempts int := 0;
  n_ledger int := 0;
  n_badges int := 0;
  n_certs int := 0;
  n_activity int := 0;
  rec record;
  met boolean;
begin
  if uid is null then raise exception 'auth required'; end if;
  if not exists (select 1 from rooms where id = p_room) then raise exception 'room not found'; end if;
  select coalesce(tz, 'UTC') into v_tz from profiles where id = uid;

  -- 1) attempts and completions of this room's questions/tasks (other rooms are untouched)
  delete from question_attempts qa
   using task_questions q join tasks t on t.id = q.task_id
   where qa.question_id = q.id and qa.user_id = uid and t.room_id = p_room;

  delete from task_main_passes p
   using tasks t
   where p.task_id = t.id and p.user_id = uid and t.room_id = p_room;

  delete from question_completions c
   using task_questions q join tasks t on t.id = q.task_id
   where c.question_id = q.id and c.user_id = uid and t.room_id = p_room;
  get diagnostics n_questions = row_count;

  delete from attempts a
   using tasks t
   where a.task_id = t.id and a.user_id = uid and t.room_id = p_room;
  get diagnostics n_attempts = row_count;

  -- 2) subtract this room's completions (and its room-completion bonus) from activity days
  for rec in
    select (c.completed_at at time zone v_tz)::date as day,
           count(*)::int as actions,
           coalesce(sum(t.points), 0)::int as pts
      from task_completions c join tasks t on t.id = c.task_id
     where c.user_id = uid and t.room_id = p_room
     group by 1
  loop
    update activity_days
       set actions = greatest(0, actions - rec.actions),
           points = greatest(0, points - rec.pts)
     where user_id = uid and day = rec.day;
  end loop;

  for rec in
    select (l.created_at at time zone v_tz)::date as day, sum(l.points)::int as pts
      from score_ledger l
     where l.user_id = uid and l.reason = 'room_complete' and l.room_id = p_room
     group by 1
  loop
    update activity_days
       set points = greatest(0, points - rec.pts)
     where user_id = uid and day = rec.day;
  end loop;

  -- 3) remove the room's score ledger rows and remember how many XP to take back
  select coalesce(sum(l.points), 0) into pts_removed
    from score_ledger l
   where l.user_id = uid
     and ((l.reason = 'task' and l.task_id in (select id from tasks where room_id = p_room))
       or (l.reason = 'room_complete' and l.room_id = p_room));

  delete from score_ledger l
   where l.user_id = uid
     and ((l.reason = 'task' and l.task_id in (select id from tasks where room_id = p_room))
       or (l.reason = 'room_complete' and l.room_id = p_room));
  get diagnostics n_ledger = row_count;

  delete from task_completions c
   using tasks t
   where c.task_id = t.id and c.user_id = uid and t.room_id = p_room;
  get diagnostics n_tasks = row_count;

  -- 4) stay joined to the room, but mark it as in progress again
  update room_joins set completed_at = null
   where user_id = uid and room_id = p_room and completed_at is not null;

  -- 5) lower XP and recompute the level from the levels table
  if pts_removed <> 0 then
    select coalesce(xp, 0) into new_xp from profiles where id = uid;
    new_xp := greatest(0, coalesce(new_xp, 0) - pts_removed);
    update profiles
       set xp = new_xp,
           level = coalesce((select max(l.level) from levels l where l.min_xp <= new_xp), 1)
     where id = uid;
  end if;

  -- 6) take back badges whose condition is no longer met
  for rec in
    select bd.id, bd.condition_type, bd.threshold, bd.condition_key
      from user_badges ub join badges bd on bd.id = ub.badge_id
     where ub.user_id = uid
  loop
    if rec.condition_type = 'task_completed' then
      met := exists (select 1 from task_completions c join tasks t on t.id = c.task_id
                      where c.user_id = uid and t.title = rec.condition_key);
    else
      met := _badge_value(uid, rec.condition_type) >= rec.threshold;
    end if;
    if not met then
      delete from user_badges where user_id = uid and badge_id = rec.id;
      n_badges := n_badges + 1;
    end if;
  end loop;

  -- 7) certificates for any path containing this room are no longer valid
  delete from certificates c
   where c.user_id = uid
     and exists (select 1 from path_room_links l where l.room_id = p_room and l.path_id = c.path_id);
  get diagnostics n_certs = row_count;

  -- 8) remove activity days that no longer have any completions
  delete from activity_days where user_id = uid and actions <= 0;
  get diagnostics n_activity = row_count;

  return jsonb_build_object(
    'tasks', n_tasks,
    'questions', n_questions,
    'attempts', n_attempts,
    'ledger', n_ledger,
    'points', pts_removed,
    'badges', n_badges,
    'certificates', n_certs,
    'activity_days', n_activity
  );
end $$;
revoke execute on function reset_room_progress(uuid) from public, anon;
grant execute on function reset_room_progress(uuid) to authenticated;
