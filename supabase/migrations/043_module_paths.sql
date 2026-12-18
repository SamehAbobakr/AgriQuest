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
