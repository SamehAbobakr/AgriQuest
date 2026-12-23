-- 060: publish / unpublish for domains and specializations.
-- * Adds domains.published and specializations.published. Existing rows are backfilled as published so
--   nothing currently visible disappears; new rows default to draft (false), like paths/modules/rooms.
-- * Public visibility now follows the whole tree: a path is public only when the path itself, its
--   specialization and that specialization's domain are all published (a missing specialization/domain
--   is allowed, as before). Unpublishing a domain/specialization hides it and its paths from the public
--   site and RPCs without touching the paths' own published flags, so republishing restores them.
-- * Admin users still see every row (admin_all policies) and manage the flags from /admin.
-- @production-content (safe on the live database: additive columns + idempotent policy/function replacements)

alter table domains add column if not exists published boolean not null default true;
alter table specializations add column if not exists published boolean not null default true;
-- Backfill already happened through the temporary default above; new rows should start as drafts.
alter table domains alter column published set default false;
alter table specializations alter column published set default false;

-- ---------------------------------------------------------------------------
-- 1) Public read policies (admins keep full access through the existing admin_all policies)
-- ---------------------------------------------------------------------------
drop policy if exists "read domains" on domains;
create policy "read domains" on domains for select using (published);

drop policy if exists "read specs" on specializations;
create policy "read specs" on specializations for select using (
  published and (
    domain_id is null or exists (
      select 1 from domains d where d.id = specializations.domain_id and d.published
    )
  )
);

drop policy if exists "read paths" on paths;
create policy "read paths" on paths for select using (
  published and (
    specialization_id is null or exists (
      select 1 from specializations s left join domains d on d.id = s.domain_id
      where s.id = paths.specialization_id
        and s.published
        and (s.domain_id is null or d.published)
    )
  )
);

-- ---------------------------------------------------------------------------
-- 2) issue_certificate: refuse certificates for paths hidden by an unpublished specialization/domain
-- ---------------------------------------------------------------------------
create or replace function issue_certificate(p_path uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; n int; mins int; c certificates; nm text; v_code text; tries int := 0;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into pth from paths where id = p_path and published;
  if not found then raise exception 'path unavailable'; end if;
  if pth.specialization_id is not null and not exists (
    select 1 from specializations s left join domains d on d.id = s.domain_id
    where s.id = pth.specialization_id and s.published and (s.domain_id is null or d.published)
  ) then raise exception 'path unavailable'; end if;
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

-- ---------------------------------------------------------------------------
-- 3) Badge helpers: "paths_completed" only counts paths that are publicly visible
-- ---------------------------------------------------------------------------
create or replace function _badge_value(uid uuid, ctype text) returns int language sql stable security definer set search_path=public as $$
  select case ctype
    when 'rooms_joined' then (select count(*) from room_joins where user_id = uid)
    when 'rooms_completed' then (select count(*) from room_joins where user_id = uid and completed_at is not null)
    when 'flags_completed' then (select count(*) from task_completions c join tasks t on t.id = c.task_id where c.user_id = uid and t.kind = 'flag')
    when 'tasks_completed' then (select count(*) from task_completions where user_id = uid)
    when 'hard_rooms_completed' then (select count(*) from room_joins j join rooms r on r.id = j.room_id where j.user_id = uid and j.completed_at is not null and r.difficulty in ('hard','insane'))
    when 'paths_completed' then (select count(*) from paths p where p.published
        and (p.specialization_id is null or exists (
          select 1 from specializations s left join domains d on d.id = s.domain_id
          where s.id = p.specialization_id and s.published and (s.domain_id is null or d.published)))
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
      and (p.specialization_id is null or exists (
        select 1 from specializations s left join domains d on d.id = s.domain_id
        where s.id = p.specialization_id and s.published and (s.domain_id is null or d.published)))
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

-- ---------------------------------------------------------------------------
-- 4) path_map: a path under an unpublished specialization/domain is unavailable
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
  if pth.specialization_id is not null and not exists (
    select 1 from specializations s left join domains d on d.id = s.domain_id
    where s.id = pth.specialization_id and s.published and (s.domain_id is null or d.published)
  ) then return null; end if;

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

-- ---------------------------------------------------------------------------
-- 5) paths_overview: only publicly visible paths are reported
-- ---------------------------------------------------------------------------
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
      and (p.specialization_id is null or exists (
        select 1 from specializations s left join domains d on d.id = s.domain_id
        where s.id = p.specialization_id and s.published and (s.domain_id is null or d.published)))
  ), '[]'::jsonb);
end $$;
revoke execute on function paths_overview() from public;
grant execute on function paths_overview() to anon, authenticated;
