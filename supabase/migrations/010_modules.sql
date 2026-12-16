-- 010: Modules. Hierarchy becomes  path -> modules -> rooms  (like TryHackMe's "Cyber Security 101").
-- A path card on the map opens the path page; each module is a container card holding several rooms.
-- Certificates, progress and prerequisites keep working unchanged because rooms.path_id stays in sync with the module's path.

create table modules(
  id uuid primary key default gen_random_uuid(),
  path_id uuid not null references paths on delete cascade,
  slug text unique not null,
  title text not null, description text, cover_url text,
  position int default 0, published boolean not null default false,
  created_at timestamptz default now());
create index on modules(path_id, position);

alter table modules enable row level security;
create policy "read modules" on modules for select using (published);
create policy admin_modules on modules for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on modules to authenticated;
grant select on modules to anon;

alter table rooms add column module_id uuid references modules on delete set null;
create index on rooms(module_id);

-- a room that belongs to a module always belongs to that module's path
create function sync_room_path() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.module_id is not null then
    select path_id into new.path_id from modules where id = new.module_id;
  end if;
  return new;
end $$;
create trigger rooms_sync_path before insert or update of module_id, path_id on rooms for each row execute function sync_room_path();
revoke execute on function sync_room_path from public, anon, authenticated;

-- path_map: same as before + module_id on every room + the list of published modules
create or replace function path_map(p_slug text) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; rooms_json jsonb; mods_json jsonb;
begin
  select * into pth from paths where slug = p_slug and published;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'slug', m.slug, 'title', m.title, 'description', m.description,
           'cover_url', m.cover_url, 'position', m.position) order by m.position, m.title), '[]'::jsonb)
    into mods_json from modules m where m.path_id = pth.id and m.published;
  select coalesce(jsonb_agg(q.obj order by q.pos, q.title), '[]'::jsonb) into rooms_json from (
    select r.position as pos, r.title,
      jsonb_build_object(
        'id', r.id, 'slug', r.slug, 'title', r.title, 'description', r.description, 'cover_url', r.cover_url,
        'difficulty', r.difficulty, 'est_minutes', r.est_minutes,
        'module_id', (select m.id from modules m where m.id = r.module_id and m.published),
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
    'modules', mods_json,
    'rooms', rooms_json);
end $$;

-- paths_overview: same as before + number of published modules per path
create or replace function paths_overview() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('path_id', p.id, 'rooms_total', s.cnt, 'rooms_done', s.done, 'total_minutes', s.mins,
      'modules_total', (select count(*) from modules m where m.path_id = p.id and m.published)))
    from paths p, lateral (
      select count(*) as cnt, coalesce(sum(r.est_minutes), 0) as mins,
             count(*) filter (where exists(select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null)) as done
      from rooms r where r.path_id = p.id and r.published) s
    where p.published), '[]'::jsonb);
end $$;
