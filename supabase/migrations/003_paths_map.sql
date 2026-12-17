-- AgriQuest Phase 3: learning paths + interactive map (states computed server-side)
alter table paths add column difficulty text not null default 'easy' check (difficulty in ('easy','medium','hard','insane'));
alter table paths add column access_status text not null default 'open' check (access_status in ('open','unavailable'));
alter table rooms add column access_status text not null default 'open' check (access_status in ('open','unavailable'));

-- internal helpers (not callable from the client)
create function _room_unavailable(r rooms) returns boolean language sql stable security definer set search_path=public as $$
  select r.access_status = 'unavailable'
      or exists(select 1 from paths where id = r.path_id and access_status = 'unavailable') $$;

create function _missing_prereqs(uid uuid, p_room uuid) returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'slug', r.slug, 'title', r.title)), '[]'::jsonb)
  from room_prereqs p join rooms r on r.id = p.requires_room_id and r.published
  where p.room_id = p_room and not exists(
    select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null) $$;
revoke execute on function _room_unavailable, _missing_prereqs from public, anon, authenticated;

-- join_room: same rules as before + temporary unavailability; unpublished prerequisites are ignored;
-- a learner who already joined is never blocked
create or replace function join_room(p_room uuid) returns void language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); r rooms;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into r from rooms where id = p_room and published;
  if not found then raise exception 'room unavailable'; end if;
  if exists(select 1 from room_joins where user_id = uid and room_id = p_room) then return; end if;
  if _room_unavailable(r) then raise exception 'room temporarily unavailable'; end if;
  if jsonb_array_length(_missing_prereqs(uid, p_room)) > 0 then raise exception 'prerequisites not completed'; end if;
  insert into room_joins(user_id, room_id) values (uid, p_room) on conflict do nothing;
end $$;
revoke execute on function join_room from public, anon;
grant execute on function join_room to authenticated;

-- one room: why it can't be joined (works for visitors too)
create function room_status(p_room uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); r rooms;
begin
  select * into r from rooms where id = p_room and published;
  if not found then return null; end if;
  return jsonb_build_object('unavailable', _room_unavailable(r), 'missing', _missing_prereqs(uid, p_room));
end $$;

-- the whole map of one published path, with the caller's progress
create function path_map(p_slug text) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; rooms_json jsonb;
begin
  select * into pth from paths where slug = p_slug and published;
  if not found then return null; end if;
  select coalesce(jsonb_agg(q.obj order by q.pos, q.title), '[]'::jsonb) into rooms_json from (
    select r.position as pos, r.title,
      jsonb_build_object(
        'id', r.id, 'slug', r.slug, 'title', r.title, 'description', r.description, 'cover_url', r.cover_url,
        'difficulty', r.difficulty, 'est_minutes', r.est_minutes,
        'task_count', (select count(*) from tasks where room_id = r.id),
        'total_points', (select coalesce(sum(points), 0) from tasks where room_id = r.id) + r.completion_points,
        'done_count', (select count(*) from task_completions c join tasks t on t.id = c.task_id where c.user_id = uid and t.room_id = r.id),
        'joined', j.user_id is not null,
        'completed', j.completed_at is not null,
        'prereq_ids', (select coalesce(jsonb_agg(p.requires_room_id), '[]'::jsonb)
                       from room_prereqs p join rooms pr on pr.id = p.requires_room_id and pr.published where p.room_id = r.id),
        'missing', _missing_prereqs(uid, r.id),
        'state', case
          when j.completed_at is not null then 'completed'
          when pth.access_status = 'unavailable' or r.access_status = 'unavailable' then 'unavailable'
          when j.user_id is not null then 'in_progress'
          when jsonb_array_length(_missing_prereqs(uid, r.id)) > 0 then 'locked'
          else 'available' end
      ) as obj
    from rooms r left join room_joins j on j.room_id = r.id and j.user_id = uid
    where r.path_id = pth.id and r.published) q;
  return jsonb_build_object(
    'path', jsonb_build_object('id', pth.id, 'slug', pth.slug, 'name', pth.name_ar, 'description', pth.description,
      'cover_url', pth.cover_url, 'difficulty', pth.difficulty, 'access_status', pth.access_status),
    'rooms', rooms_json);
end $$;

-- counts for the paths list: rooms, total estimated minutes, rooms the caller completed
create function paths_overview() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('path_id', p.id, 'rooms_total', s.cnt, 'rooms_done', s.done, 'total_minutes', s.mins))
    from paths p, lateral (
      select count(*) as cnt, coalesce(sum(r.est_minutes), 0) as mins,
             count(*) filter (where exists(select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null)) as done
      from rooms r where r.path_id = p.id and r.published) s
    where p.published), '[]'::jsonb);
end $$;

grant execute on function room_status, path_map, paths_overview to anon, authenticated;
