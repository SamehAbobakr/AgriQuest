-- ============================================================================
-- AgriQuest — consolidated baseline schema & content (squashed from 001..034)
-- ============================================================================
-- The 34 incremental migrations 001..034 that were already applied to the live project were merged
-- verbatim, in order, into this single baseline file (cleanup campaign 2026-12: fewer files, same SQL).
--  * Existing production/staging projects already have 001..034 applied: do NOT run this file there.
--  * Fresh databases: run this baseline once, then 035_leaderboard_cache.sql and 036_query_optimization.sql
--    (and any newer migrations in order).
--  * The marker below is where the test harness injects its small content fixture before the mission
--    content migrations (023+) run; in a real project those rooms already exist (see README).
-- ============================================================================

-- >>> BEGIN 001_core.sql >>>
-- AgriQuest Phase 1: core schema, RLS, secure scoring functions
create table levels(level int primary key, name_ar text not null, min_xp int not null);
insert into levels values (1,'مبتدئ',0),(2,'متعلم',100),(3,'ممارس',300),(4,'متوسط',600),(5,'متقدم',1000),
(6,'خبير',1600),(7,'محترف',2400),(8,'أسطورة',3500),(9,'أسطوري',5000),(10,'تنين',7500);

create table profiles(
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  full_name text, avatar_url text,
  xp int not null default 0, level int not null default 1, created_at timestamptz not null default now());

create table domains(id uuid primary key default gen_random_uuid(), slug text unique not null, name_ar text not null, position int default 0);
create table specializations(id uuid primary key default gen_random_uuid(), domain_id uuid references domains on delete cascade, slug text unique not null, name_ar text not null);
create table paths(id uuid primary key default gen_random_uuid(), specialization_id uuid references specializations on delete cascade,
  slug text unique not null, name_ar text not null, description text, cover_url text, position int default 0, published boolean default false);
create table rooms(id uuid primary key default gen_random_uuid(), path_id uuid references paths on delete set null,
  slug text unique not null, title text not null, description text, cover_url text,
  difficulty text not null default 'easy' check (difficulty in ('easy','medium','hard','insane')),
  est_minutes int not null default 30, completion_points int not null default 20,
  position int default 0, published boolean default false, created_at timestamptz default now(), updated_at timestamptz default now());
create table room_prereqs(room_id uuid references rooms on delete cascade, requires_room_id uuid references rooms on delete cascade, primary key(room_id, requires_room_id));
create table tasks(id uuid primary key default gen_random_uuid(), room_id uuid not null references rooms on delete cascade,
  position int default 0, title text not null, body text, kind text not null default 'question' check (kind in ('question','flag')),
  points int not null default 10, hint text);
-- answer keys live here: RLS on, NO policies => unreadable from the client
create table task_answers(task_id uuid primary key references tasks on delete cascade, answer text not null, tolerance numeric);

create table room_joins(user_id uuid references profiles on delete cascade, room_id uuid references rooms on delete cascade,
  joined_at timestamptz default now(), completed_at timestamptz, primary key(user_id, room_id));
create table attempts(id bigint generated always as identity primary key, user_id uuid references profiles on delete cascade,
  task_id uuid references tasks on delete cascade, correct boolean not null, created_at timestamptz default now());
create index on attempts(user_id, task_id, created_at);
create table task_completions(user_id uuid references profiles on delete cascade, task_id uuid references tasks on delete cascade,
  completed_at timestamptz default now(), primary key(user_id, task_id));
create table score_ledger(id bigint generated always as identity primary key, user_id uuid references profiles on delete cascade,
  task_id uuid references tasks, room_id uuid references rooms, reason text not null, points int not null, created_at timestamptz default now());
create unique index uq_ledger_task on score_ledger(user_id, task_id) where reason='task';
create unique index uq_ledger_room on score_ledger(user_id, room_id) where reason='room_complete';

-- RLS
alter table levels enable row level security; alter table profiles enable row level security;
alter table domains enable row level security; alter table specializations enable row level security;
alter table paths enable row level security; alter table rooms enable row level security;
alter table room_prereqs enable row level security; alter table tasks enable row level security;
alter table task_answers enable row level security; alter table room_joins enable row level security;
alter table attempts enable row level security; alter table task_completions enable row level security;
alter table score_ledger enable row level security;

create policy "read levels" on levels for select using (true);
create policy "read profiles" on profiles for select using (true);
create policy "update own profile" on profiles for update using (id = auth.uid());
revoke update on profiles from authenticated, anon;
grant update (full_name, avatar_url) on profiles to authenticated;
revoke insert, delete on profiles from authenticated, anon;
create policy "read domains" on domains for select using (true);
create policy "read specs" on specializations for select using (true);
create policy "read paths" on paths for select using (published);
create policy "read rooms" on rooms for select using (published);
create policy "read prereqs" on room_prereqs for select using (true);
create policy "tasks for joined" on tasks for select using (exists(select 1 from room_joins j where j.user_id = auth.uid() and j.room_id = tasks.room_id));
create policy "own joins" on room_joins for select using (user_id = auth.uid());
create policy "own attempts" on attempts for select using (user_id = auth.uid());
create policy "own completions" on task_completions for select using (user_id = auth.uid());
create policy "own ledger" on score_ledger for select using (user_id = auth.uid());
-- writes to joins/attempts/completions/ledger happen only through the functions below
revoke insert, update, delete on room_joins, attempts, task_completions, score_ledger, tasks, task_answers, rooms, paths from authenticated, anon;

-- new user -> profile
create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id, username, full_name) values (new.id,
    coalesce(nullif(new.raw_user_meta_data->>'username',''), 'user_' || substr(new.id::text,1,8)),
    new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function join_room(p_room uuid) returns void language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'auth required'; end if;
  if not exists(select 1 from rooms where id=p_room and published) then raise exception 'room unavailable'; end if;
  if exists(select 1 from room_prereqs p where p.room_id=p_room and not exists(
      select 1 from room_joins j where j.user_id=uid and j.room_id=p.requires_room_id and j.completed_at is not null))
  then raise exception 'prerequisites not completed'; end if;
  insert into room_joins(user_id, room_id) values (uid, p_room) on conflict do nothing;
end $$;

create function submit_answer(p_task uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; a task_answers; ok boolean; pts int := 0; done boolean := false; recent int; rp int;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task;
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins where user_id=uid and room_id=t.room_id) then raise exception 'join room first'; end if;
  select count(*) into recent from attempts where user_id=uid and task_id=p_task and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  select * into a from task_answers where task_id = p_task;
  if a.tolerance is not null then
    begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - a.answer::numeric) <= a.tolerance;
    exception when others then ok := false; end;
  elsif t.kind = 'flag' then ok := trim(p_answer) = a.answer;
  else ok := lower(trim(p_answer)) = lower(a.answer);
  end if;
  insert into attempts(user_id, task_id, correct) values (uid, p_task, ok);
  if ok then
    insert into task_completions(user_id, task_id) values (uid, p_task) on conflict do nothing;
    if found then
      pts := t.points;
      insert into score_ledger(user_id, task_id, room_id, reason, points) values (uid, p_task, t.room_id, 'task', pts);
      update profiles set xp = xp + pts where id = uid;
    end if;
    if not exists(select 1 from tasks x where x.room_id=t.room_id and not exists(
        select 1 from task_completions c where c.user_id=uid and c.task_id=x.id)) then
      update room_joins set completed_at = now() where user_id=uid and room_id=t.room_id and completed_at is null;
      if found then
        done := true; select completion_points into rp from rooms where id = t.room_id;
        insert into score_ledger(user_id, room_id, reason, points) values (uid, t.room_id, 'room_complete', rp);
        update profiles set xp = xp + rp where id = uid;
      end if;
    end if;
    update profiles set level = (select max(level) from levels where min_xp <= profiles.xp) where id = uid;
  end if;
  return jsonb_build_object('correct', ok, 'points', pts, 'room_completed', done);
end $$;
revoke execute on function join_room, submit_answer from public, anon;
grant execute on function join_room, submit_answer to authenticated;

-- <<< END 001_core.sql <<<

-- >>> BEGIN 002_admin.sql >>>
-- AgriQuest Phase 2: admin role, admin RLS, level recalculation, integrity fixes
alter table profiles add column role text not null default 'learner' check (role in ('learner','admin'));
-- role is NOT writable by users: phase 1 granted UPDATE only on (full_name, avatar_url).

create function is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin') $$;

grant select, insert, update, delete on domains, specializations, paths, rooms, room_prereqs, tasks, task_answers, levels to authenticated;
do $$ declare t text; begin
  foreach t in array array['domains','specializations','paths','rooms','room_prereqs','tasks','task_answers','levels'] loop
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop; end $$;
create policy admin_read_ledger on score_ledger for select to authenticated using (is_admin());

-- deleting a task/room must not be blocked by (or erase) the audit trail
alter table score_ledger drop constraint score_ledger_task_id_fkey, add foreign key (task_id) references tasks on delete set null;
alter table score_ledger drop constraint score_ledger_room_id_fkey, add foreign key (room_id) references rooms on delete set null;

create function set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger rooms_updated before update on rooms for each row execute function set_updated_at();

-- reject prerequisite cycles (they would lock rooms forever)
create function check_prereq_cycle() returns trigger language plpgsql as $$
begin
  if new.room_id = new.requires_room_id or exists(
    with recursive up(id) as (select new.requires_room_id union select p.requires_room_id from room_prereqs p join up on p.room_id = up.id)
    select 1 from up where id = new.room_id) then raise exception 'prerequisite cycle'; end if;
  return new; end $$;
create trigger prereq_cycle before insert on room_prereqs for each row execute function check_prereq_cycle();

create function recalc_levels() returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update profiles set level = coalesce((select max(level) from levels where min_xp <= profiles.xp), 1);
end $$;
revoke execute on function recalc_levels from public, anon;
grant execute on function recalc_levels to authenticated;
-- first admin (run manually, replace the username):
-- update profiles set role = 'admin' where username = 'YOUR_USERNAME';

-- <<< END 002_admin.sql <<<

-- >>> BEGIN 003_paths_map.sql >>>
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

-- <<< END 003_paths_map.sql <<<

-- >>> BEGIN 004_labs.sql >>>
-- AgriQuest Phase 4: seven lab types. Public config lives in tasks.lab_config (readable by joined learners);
-- the answer key lives in task_answers.lab_key (no client policy => unreadable). Validation runs in submit_lab().
alter table tasks drop constraint tasks_kind_check;
alter table tasks add constraint tasks_kind_check check (kind in ('question','flag','lab'));
alter table tasks add column lab_type text check (lab_type in ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots')),
  add column lab_config jsonb;
alter table tasks add constraint lab_fields check (kind <> 'lab' or (lab_type is not null and lab_config is not null));
alter table task_answers alter column answer drop not null;
alter table task_answers add column lab_key jsonb;

-- one place that records an attempt and awards points (same rules as phase 1: no duplicate rewards)
create function _record(uid uuid, t tasks, ok boolean) returns jsonb language plpgsql security definer set search_path=public as $$
declare pts int := 0; done boolean := false; recent int; rp int;
begin
  if not exists(select 1 from room_joins where user_id=uid and room_id=t.room_id) then raise exception 'join room first'; end if;
  select count(*) into recent from attempts where user_id=uid and task_id=t.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  insert into attempts(user_id, task_id, correct) values (uid, t.id, ok);
  if ok then
    insert into task_completions(user_id, task_id) values (uid, t.id) on conflict do nothing;
    if found then
      pts := t.points;
      insert into score_ledger(user_id, task_id, room_id, reason, points) values (uid, t.id, t.room_id, 'task', pts);
      update profiles set xp = xp + pts where id = uid;
    end if;
    if not exists(select 1 from tasks x where x.room_id=t.room_id and not exists(
        select 1 from task_completions c where c.user_id=uid and c.task_id=x.id)) then
      update room_joins set completed_at = now() where user_id=uid and room_id=t.room_id and completed_at is null;
      if found then
        done := true; select completion_points into rp from rooms where id = t.room_id;
        insert into score_ledger(user_id, room_id, reason, points) values (uid, t.room_id, 'room_complete', rp);
        update profiles set xp = xp + rp where id = uid;
      end if;
    end if;
    update profiles set level = (select max(level) from levels where min_xp <= profiles.xp) where id = uid;
  end if;
  return jsonb_build_object('correct', ok, 'points', pts, 'room_completed', done);
end $$;
revoke execute on function _record from public, anon, authenticated;

create or replace function submit_answer(p_task uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; a task_answers; ok boolean;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task;
  if not found then raise exception 'task not found'; end if;
  if t.kind = 'lab' then raise exception 'use submit_lab'; end if;
  select * into a from task_answers where task_id = p_task;
  if a.tolerance is not null then
    begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - a.answer::numeric) <= a.tolerance;
    exception when others then ok := false; end;
  elsif t.kind = 'flag' then ok := trim(p_answer) = a.answer;
  else ok := lower(trim(p_answer)) = lower(a.answer);
  end if;
  return _record(uid, t, coalesce(ok, false));
end $$;

-- key shapes (see LabEditor): top-level fields as-is; per-row fields as key.<array>.<row id>.<field>
create function submit_lab(p_task uuid, p_response jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; k jsonb; ok boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task and kind = 'lab';
  if not found then raise exception 'task not found'; end if;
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
  return _record(uid, t, ok) || jsonb_build_object('explanation', case when ok then k->>'explanation' end);
end $$;
revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- <<< END 004_labs.sql <<<

-- >>> BEGIN 005_engagement.sql >>>
-- AgriQuest Phase 5: activity calendar + streaks, badges, leaderboard. All writes happen inside security-definer functions.
-- Active learning day = a day on which the learner NEWLY completed at least one task (question, flag or lab).
-- Page views, joining a room and repeating an already-completed task never count. Days use the learner's own time zone.
alter table profiles add column tz text not null default 'UTC';

create table activity_days(user_id uuid references profiles on delete cascade, day date not null,
  actions int not null default 0, points int not null default 0, primary key(user_id, day));
alter table activity_days enable row level security; -- no policies: read only through activity_calendar()

create table badges(id uuid primary key default gen_random_uuid(), slug text unique not null, name_ar text not null, description text,
  icon text not null default 'Award', category text not null default 'general',
  rarity text not null default 'common' check (rarity in ('common','rare','epic','legendary')),
  condition_type text not null check (condition_type in ('rooms_joined','rooms_completed','flags_completed','tasks_completed','hard_rooms_completed','paths_completed','streak_days','active_days','level_reached','xp_reached')),
  threshold int not null check (threshold > 0), active boolean not null default true, position int default 0);
create table user_badges(user_id uuid references profiles on delete cascade, badge_id uuid references badges on delete cascade,
  awarded_at timestamptz not null default now(), primary key(user_id, badge_id));
alter table badges enable row level security; alter table user_badges enable row level security;
create policy "read badges" on badges for select using (true);
create policy "read earned badges" on user_badges for select using (true);
revoke insert, update, delete on user_badges from authenticated, anon;
grant select, insert, update, delete on badges to authenticated;
create policy admin_badges on badges for all to authenticated using (is_admin()) with check (is_admin());
create index on score_ledger(created_at, user_id);

insert into badges(slug,name_ar,description,icon,category,rarity,condition_type,threshold,position) values
 ('first-join','أول خطوة','انضممت إلى أول غرفة','Footprints','تعلم','common','rooms_joined',1,1),
 ('first-room','أول غرفة','أكملت أول غرفة','Trophy','تعلم','common','rooms_completed',1,2),
 ('rooms-5','مثابر','أكملت 5 غرف','Medal','تعلم','rare','rooms_completed',5,3),
 ('first-flag','صائد الأعلام','حللت أول Flag','Flag','تحد','common','flags_completed',1,4),
 ('hard-room','تحدي الصعب','أكملت غرفة صعبة أو مجنونة','Mountain','تحد','epic','hard_rooms_completed',1,5),
 ('first-path','خريج مسار','أكملت مسارا تعليميا كاملا','Map','تعلم','epic','paths_completed',1,6),
 ('streak-3','ثلاثة أيام','تعلمت 3 أيام متتالية','Flame','التزام','common','streak_days',3,7),
 ('streak-7','أسبوع كامل','تعلمت 7 أيام متتالية','Flame','التزام','rare','streak_days',7,8),
 ('streak-30','شهر من الالتزام','تعلمت 30 يوما متتاليا','Flame','التزام','legendary','streak_days',30,9),
 ('days-30','ثلاثون يوم نشاط','30 يوم تعلم نشط','CalendarCheck','التزام','epic','active_days',30,10),
 ('level-5','متقدم','وصلت إلى المستوى 5','Star','مستوى','rare','level_reached',5,11);

-- internal helpers (not callable from the client)
create function _streak(uid uuid, out cur int, out best int, out total int) language plpgsql stable security definer set search_path=public as $$
declare v_tz text; today date;
begin
  select coalesce(tz,'UTC') into v_tz from profiles where id = uid; today := (now() at time zone coalesce(v_tz,'UTC'))::date;
  select count(*) into total from activity_days where user_id = uid;
  with d as (select day, day - (row_number() over (order by day))::int as g from activity_days where user_id = uid),
       runs as (select count(*) len, max(day) last_day from d group by g)
  select coalesce(max(len),0), coalesce(max(len) filter (where last_day >= today - 1),0) into best, cur from runs;
end $$;

create function _touch_activity(uid uuid, pts int) returns void language plpgsql security definer set search_path=public as $$
declare v_tz text;
begin
  select coalesce(tz,'UTC') into v_tz from profiles where id = uid;
  insert into activity_days(user_id, day, points, actions) values (uid, (now() at time zone v_tz)::date, pts, 1)
  on conflict (user_id, day) do update set points = activity_days.points + excluded.points, actions = activity_days.actions + 1;
end $$;

create function _badge_value(uid uuid, ctype text) returns int language sql stable security definer set search_path=public as $$
  select case ctype
    when 'rooms_joined' then (select count(*) from room_joins where user_id = uid)
    when 'rooms_completed' then (select count(*) from room_joins where user_id = uid and completed_at is not null)
    when 'flags_completed' then (select count(*) from task_completions c join tasks t on t.id = c.task_id where c.user_id = uid and t.kind = 'flag')
    when 'tasks_completed' then (select count(*) from task_completions where user_id = uid)
    when 'hard_rooms_completed' then (select count(*) from room_joins j join rooms r on r.id = j.room_id where j.user_id = uid and j.completed_at is not null and r.difficulty in ('hard','insane'))
    when 'paths_completed' then (select count(*) from paths p where p.published
        and exists(select 1 from rooms r where r.path_id = p.id and r.published)
        and not exists(select 1 from rooms r where r.path_id = p.id and r.published
          and not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null)))
    when 'streak_days' then (select best from _streak(uid))
    when 'active_days' then (select total from _streak(uid))
    when 'level_reached' then (select level from profiles where id = uid)
    when 'xp_reached' then (select xp from profiles where id = uid)
    else 0 end::int $$;

-- awards every badge whose condition is met; the primary key makes duplicates impossible; returns the NEW ones
create function _award_badges(uid uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare b badges; res jsonb := '[]'::jsonb;
begin
  for b in select * from badges where active loop
    if _badge_value(uid, b.condition_type) >= b.threshold then
      insert into user_badges(user_id, badge_id) values (uid, b.id) on conflict do nothing;
      if found then res := res || jsonb_build_array(jsonb_build_object('slug', b.slug, 'name', b.name_ar, 'icon', b.icon)); end if;
    end if;
  end loop;
  return res;
end $$;
revoke execute on function _streak, _touch_activity, _badge_value, _award_badges from public, anon, authenticated;

-- scoring helper from phase 4, now recording activity and badges
create or replace function _record(uid uuid, t tasks, ok boolean) returns jsonb language plpgsql security definer set search_path=public as $$
declare pts int := 0; done boolean := false; recent int; rp int; first boolean := false; nb jsonb := '[]'::jsonb;
begin
  if not exists(select 1 from room_joins where user_id=uid and room_id=t.room_id) then raise exception 'join room first'; end if;
  select count(*) into recent from attempts where user_id=uid and task_id=t.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  insert into attempts(user_id, task_id, correct) values (uid, t.id, ok);
  if ok then
    insert into task_completions(user_id, task_id) values (uid, t.id) on conflict do nothing;
    if found then
      first := true; pts := t.points;
      insert into score_ledger(user_id, task_id, room_id, reason, points) values (uid, t.id, t.room_id, 'task', pts);
      update profiles set xp = xp + pts where id = uid;
    end if;
    if not exists(select 1 from tasks x where x.room_id=t.room_id and not exists(
        select 1 from task_completions c where c.user_id=uid and c.task_id=x.id)) then
      update room_joins set completed_at = now() where user_id=uid and room_id=t.room_id and completed_at is null;
      if found then
        done := true; select completion_points into rp from rooms where id = t.room_id;
        insert into score_ledger(user_id, room_id, reason, points) values (uid, t.room_id, 'room_complete', rp);
        update profiles set xp = xp + rp where id = uid;
      end if;
    end if;
    update profiles set level = (select max(level) from levels where min_xp <= profiles.xp) where id = uid;
    if first then perform _touch_activity(uid, pts + case when done then rp else 0 end); nb := _award_badges(uid); end if;
  end if;
  return jsonb_build_object('correct', ok, 'points', pts, 'room_completed', done, 'new_badges', nb);
end $$;

-- join_room from phase 3 + badge check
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
  perform _award_badges(uid);
end $$;

-- public API
create function set_timezone(p_tz text) returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if not exists(select 1 from pg_timezone_names where name = p_tz) then raise exception 'bad timezone'; end if;
  update profiles set tz = p_tz where id = auth.uid();
end $$;

create function activity_calendar(p_user uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare u uuid := coalesce(p_user, auth.uid()); v_tz text; today date;
begin
  select tz into v_tz from profiles where id = u; if not found then return null; end if;
  today := (now() at time zone v_tz)::date;
  return jsonb_build_object('today', today, 'streak', (select to_jsonb(s) from _streak(u) s),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'actions', actions, 'points', points) order by day)
                      from activity_days where user_id = u and day > today - 365), '[]'::jsonb));
end $$;

create function badge_status(p_user uuid default null) returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', b.slug, 'name', b.name_ar, 'description', b.description, 'icon', b.icon, 'category', b.category,
      'rarity', b.rarity, 'threshold', b.threshold, 'value', least(_badge_value(u.id, b.condition_type), b.threshold), 'awarded_at', ub.awarded_at)
    order by (ub.awarded_at is null), b.position), '[]'::jsonb)
  from (select coalesce(p_user, auth.uid()) id) u
  join badges b on true
  left join user_badges ub on ub.user_id = u.id and ub.badge_id = b.id
  where u.id is not null and (b.active or ub.awarded_at is not null) $$;

-- periods are UTC calendar weeks (Monday start) and months; "change" compares with the ranking 24h ago
create function leaderboard(p_period text, p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); start_ts timestamptz; res jsonb;
begin
  if p_period not in ('weekly','monthly','overall') then raise exception 'bad period'; end if;
  start_ts := case p_period when 'weekly' then date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
                            when 'monthly' then date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
                            else '-infinity'::timestamptz end;
  with s_now as (select user_id, sum(points)::int s from score_ledger where created_at >= start_ts group by 1 having sum(points) > 0),
       s_prev as (select user_id, sum(points)::int s from score_ledger where created_at >= start_ts and created_at < now() - interval '1 day' group by 1 having sum(points) > 0),
       r_now as (select user_id, s, rank() over (order by s desc) rk from s_now),
       r_prev as (select user_id, rank() over (order by s desc) rk from s_prev),
       j as (select n.user_id, n.rk as rnk, n.s as pts, (p.rk - n.rk)::int as chg, pr.username, pr.avatar_url, pr.level
             from r_now n left join r_prev p using (user_id) join profiles pr on pr.id = n.user_id)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(o order by o.rnk, o.username) from (select * from j order by rnk, username limit least(greatest(p_limit,1),100)) o), '[]'::jsonb),
    'me', (select to_jsonb(j) from j where user_id = uid)) into res;
  return res;
end $$;

create function recheck_badges() returns int language plpgsql security definer set search_path=public as $$
declare r record; n int := 0;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  for r in select id from profiles loop n := n + jsonb_array_length(_award_badges(r.id)); end loop;
  return n;
end $$;
revoke execute on function set_timezone, activity_calendar, badge_status, leaderboard, recheck_badges from public, anon;
grant execute on function set_timezone, activity_calendar, badge_status, recheck_badges to authenticated;
grant execute on function leaderboard, activity_calendar, badge_status to anon, authenticated;

-- backfill from history (UTC days), then award what existing learners already earned
insert into activity_days(user_id, day, actions, points)
select c.user_id, (c.completed_at at time zone 'UTC')::date, count(*), coalesce(sum(l.points), 0)
from task_completions c left join score_ledger l on l.user_id = c.user_id and l.task_id = c.task_id and l.reason = 'task'
group by 1, 2;
do $$ declare r record; begin for r in select id from profiles loop perform _award_badges(r.id); end loop; end $$;

-- <<< END 005_engagement.sql <<<

-- >>> BEGIN 006_certificates.sql >>>
-- AgriQuest Phase 6: certificates. Only for a COMPLETE learning path (never a single room).
-- Issued by issue_certificate() after the server re-checks completion; the name/path/hours are snapshotted at issue time.
-- The hours are the sum of admin-defined ESTIMATED room durations, not measured study time.
create table certificates(id uuid primary key default gen_random_uuid(), code text unique not null,
  user_id uuid not null references profiles on delete cascade, path_id uuid references paths on delete set null,
  learner_name text not null, path_name text not null, est_minutes int not null,
  issued_at timestamptz not null default now(), revoked boolean not null default false,
  unique(user_id, path_id));
alter table certificates enable row level security;
create policy "own certificates" on certificates for select using (user_id = auth.uid());
create policy admin_certs on certificates for all to authenticated using (is_admin()) with check (is_admin());
revoke insert, update, delete on certificates from authenticated, anon;
grant select on certificates to authenticated;
grant update (revoked) on certificates to authenticated;

create function issue_certificate(p_path uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; n int; mins int; c certificates; nm text; v_code text; tries int := 0;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into pth from paths where id = p_path and published;
  if not found then raise exception 'path unavailable'; end if;
  select * into c from certificates where user_id = uid and path_id = p_path;
  if not found then
    select count(*), coalesce(sum(est_minutes), 0) into n, mins from rooms where path_id = p_path and published;
    if n = 0 then raise exception 'path has no rooms'; end if;
    if exists(select 1 from rooms r where r.path_id = p_path and r.published and not exists(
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

create function my_certificates() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'path_name', path_name, 'issued_at', issued_at, 'est_minutes', est_minutes, 'revoked', revoked, 'path_id', path_id)
    order by issued_at desc), '[]'::jsonb) from certificates where user_id = auth.uid() $$;

-- public: anyone with the code can verify (name, path, date and estimated hours are what the certificate itself shows)
create function verify_certificate(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select case when c.id is null then null
    else jsonb_build_object('valid', not c.revoked, 'revoked', c.revoked, 'code', c.code, 'learner_name', c.learner_name,
      'path_name', c.path_name, 'issued_at', c.issued_at, 'est_minutes', c.est_minutes) end
  from (select 1) x left join certificates c on c.code = upper(trim(p_code)) $$;

revoke execute on function issue_certificate, my_certificates, verify_certificate from public, anon;
grant execute on function issue_certificate, my_certificates to authenticated;
grant execute on function verify_certificate to anon, authenticated;

-- <<< END 006_certificates.sql <<<

-- >>> BEGIN 007_room_video.sql >>>
-- 007: optional YouTube video per room (shown at the top of the room, like TryHackMe)
alter table rooms add column if not exists video_url text;

-- <<< END 007_room_video.sql <<<

-- >>> BEGIN 008_task_media.sql >>>
-- 008: optional image + links per task (shown inside the task body)
-- links: one per line, "العنوان | https://..."  (or just the URL)
alter table tasks add column if not exists image_url text, add column if not exists links text;

-- <<< END 008_task_media.sql <<<

-- >>> BEGIN 009_map_video_meta.sql >>>
-- 009: video title/date for rooms + "foundation" flag for specializations (map: foundations first, then specializations)
alter table rooms add column if not exists video_title text, add column if not exists video_date date;
alter table specializations add column if not exists is_foundation boolean not null default false;

-- <<< END 009_map_video_meta.sql <<<

-- >>> BEGIN 010_modules.sql >>>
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

-- <<< END 010_modules.sql <<<

-- >>> BEGIN 011_saved_rooms.sql >>>
-- AgriQuest Phase 13: "Save room" (bookmarks), like TryHackMe. Each learner sees and edits only their own saved rooms.
create table if not exists saved_rooms(
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  room_id uuid not null references rooms on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, room_id));
create index if not exists saved_rooms_user_idx on saved_rooms(user_id, created_at desc);
alter table saved_rooms enable row level security;
create policy "own saved select" on saved_rooms for select using (user_id = auth.uid());
create policy "own saved insert" on saved_rooms for insert with check (user_id = auth.uid());
create policy "own saved delete" on saved_rooms for delete using (user_id = auth.uid());
grant select, insert, delete on saved_rooms to authenticated;

-- <<< END 011_saved_rooms.sql <<<

-- >>> BEGIN 012_path_prerequisites.sql >>>
-- AgriQuest Phase 13: path page (prerequisites section) — run after 011.
-- One text column: one prerequisite per line. Empty = the page shows "لا تحتاج معرفة سابقة".
alter table paths add column if not exists prerequisites text not null default '';

-- path_map: identical to 010 plus path.prerequisites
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
      'cover_url', pth.cover_url, 'difficulty', pth.difficulty, 'access_status', pth.access_status, 'prerequisites', pth.prerequisites),
    'modules', mods_json,
    'rooms', rooms_json);
end $$;

-- <<< END 012_path_prerequisites.sql <<<

-- >>> BEGIN 013_social.sql >>>
-- صورة وروابط الملف الشخصي + المتابعة. آمن للتنفيذ أكثر من مرة.
alter table profiles add column if not exists links jsonb not null default '{}';

create or replace function valid_links(l jsonb) returns boolean language sql immutable as $$
  select case when jsonb_typeof(l) <> 'object' then false else not exists(
    select 1 from jsonb_each(l) e where jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 200
      or not coalesce((e.value #>> '{}') ~* case e.key
        when 'linkedin' then '^https://([a-z0-9-]+\.)?linkedin\.com/'
        when 'github' then '^https://(www\.)?github\.com/'
        when 'facebook' then '^https://([a-z0-9-]+\.)?facebook\.com/'
        when 'x' then '^https://(www\.)?(x|twitter)\.com/'
        when 'website' then '^https://[^[:space:]]+$'
      end, false)) end $$;
alter table profiles drop constraint if exists profiles_links_ok;
alter table profiles add constraint profiles_links_ok check (valid_links(links));
alter table profiles drop constraint if exists profiles_avatar_https;
alter table profiles add constraint profiles_avatar_https check (avatar_url ~ '^https://') not valid;
grant update (links) on profiles to authenticated;

create table if not exists follows(
  follower_id uuid not null default auth.uid() references profiles on delete cascade,
  following_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key(follower_id, following_id), check (follower_id <> following_id));
create index if not exists follows_following_idx on follows(following_id);
alter table follows enable row level security;
drop policy if exists "read follows" on follows;
create policy "read follows" on follows for select using (true);
drop policy if exists "follow as self" on follows;
create policy "follow as self" on follows for insert with check (follower_id = auth.uid());
drop policy if exists "unfollow own" on follows;
create policy "unfollow own" on follows for delete using (follower_id = auth.uid());
revoke all on follows from anon, authenticated;
grant select on follows to anon, authenticated;
grant insert, delete on follows to authenticated;

-- <<< END 013_social.sql <<<

-- >>> BEGIN 014_greenhouse.sql >>>
-- غرفة «اكتشف الصوبة». آمن للتنفيذ أكثر من مرة.
do $$
declare p uuid; r uuid; t uuid;
begin
  if exists(select 1 from rooms where slug='greenhouse-explore') then return; end if;
  select id into p from paths order by (slug = 'plant-basics') desc limit 1;
  if p is null then return; end if;
  insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,position,published)
    values (p,'greenhouse-explore','اكتشف الصوبة الزراعية','جولة تفاعلية داخل صوبة.','easy',10,20,1,true) returning id into r;
  insert into tasks(room_id,position,title,body,kind,points,hint,lab_type,lab_config)
    values (r,1,'أسرار الصوبة','وصلت إلى مزرعة حديثة، ووجدت مبنى ضخمًا مليئًا بالنباتات، لكنه مختلف عن أي حقل زراعي رأيته من قبل. درجة الحرارة والرطوبة والإضاءة والمياه يتم التحكم فيها بعناية. مهمتك اليوم: اكتشف أسرار هذا المكان، واعرف كيف يستطيع المهندس الزراعي توفير بيئة مناسبة للنبات.','lab',20,'فكر: ما الذي يفصل النبات عن الجو الخارجي؟','multiple_choice','{"multiple": false, "image_url": "/labs/greenhouse.svg", "spots": [{"id": "frame", "x": 14, "y": 33.6, "name": "الهيكل المعدني", "info": "يحمل الغطاء ويثبت الصوبة أمام الرياح."}, {"id": "cover", "x": 32, "y": 27, "name": "الغطاء البلاستيكي أو الزجاجي", "info": "يمرر الضوء، ويحمي من الرياح والأمطار والآفات، ويساعد على ضبط الحرارة والرطوبة."}, {"id": "plants", "x": 24, "y": 82, "name": "النباتات وصفوف الزراعة", "info": "تنظم في صفوف لتحصل على الضوء والهواء وتسهل خدمتها."}, {"id": "service", "x": 50, "y": 72, "name": "الممرات وأنظمة الخدمة", "info": "الممر للمرور والحصاد، وخطوط الري توصل الماء، والمراوح تجدد الهواء."}], "options": [{"id": "a", "text": "الهيكل المعدني"}, {"id": "b", "text": "الغطاء البلاستيكي أو الزجاجي"}, {"id": "c", "text": "صفوف الزراعة"}, {"id": "d", "text": "الممرات"}]}'::jsonb) returning id into t;
  insert into task_answers(task_id,lab_key) values (t,'{"options": {"a": {"correct": false}, "b": {"correct": true}, "c": {"correct": false}, "d": {"correct": false}}, "explanation": "الغطاء يفصل النباتات عن الجو الخارجي ويسمح بدخول الضوء، ومعه أنظمة التهوية والري يمكن ضبط بيئة النمو. الهيكل يحمل الغطاء."}'::jsonb);
end $$;

-- <<< END 014_greenhouse.sql <<<

-- >>> BEGIN 015_flags_preview.sql >>>
-- المهام ظاهرة للجميع، والإجابة بعد الانضمام، وعلم لمختبر الصوبة. آمن للتنفيذ أكثر من مرة.
drop policy if exists "tasks for joined" on tasks;
drop policy if exists "read published tasks" on tasks;
create policy "read published tasks" on tasks for select using (exists(select 1 from rooms r where r.id = tasks.room_id and r.published));
grant select on tasks to anon, authenticated;

create or replace function submit_answer(p_task uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; a task_answers; ok boolean;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task;
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select * into a from task_answers where task_id = p_task;
  if t.kind = 'lab' and a.answer is null then raise exception 'use submit_lab'; end if;
  if a.tolerance is not null then
    begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - a.answer::numeric) <= a.tolerance;
    exception when others then ok := false; end;
  elsif t.kind in ('flag','lab') then ok := trim(p_answer) = a.answer;
  else ok := lower(trim(p_answer)) = lower(a.answer);
  end if;
  return _record(uid, t, coalesce(ok, false));
end $$;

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

update task_answers set answer = 'AGRI{gr33nh0use_c0ver}' where task_id in (select id from tasks where lab_config->>'image_url' = '/labs/greenhouse.svg');
update tasks set lab_config = jsonb_set(lab_config || '{"flag": true}', '{spots}', (
  select jsonb_agg(s || case s->>'id'
    when 'frame' then '{"x":12,"y":56}'::jsonb
    when 'cover' then '{"x":31,"y":29,"info":"طبقة شفافة تغلف الصوبة من الخارج وتمرر ضوء الشمس."}'::jsonb
    when 'plants' then '{"x":29,"y":73}'::jsonb
    else '{"x":50,"y":87}'::jsonb end)
  from jsonb_array_elements(lab_config->'spots') s))
where lab_config->>'image_url' = '/labs/greenhouse.svg';

-- <<< END 015_flags_preview.sql <<<

-- >>> BEGIN 016_greenhouse_story.sql >>>
-- سيناريو أطول لمهمة الصوبة. آمن للتنفيذ أكثر من مرة.
update tasks set body = $t$صباح أول يوم تدريب لك، وصلت إلى مزرعة حديثة، ووجدت مبنى ضخمًا مليئًا بالنباتات، لكنه مختلف عن أي حقل زراعي رأيته من قبل.

في الخارج شمس حارقة ورياح محمّلة بالأتربة، أما في الداخل فالنباتات خضراء وثمارها سليمة. درجة الحرارة والرطوبة والإضاءة والمياه كلها يتم التحكم فيها بعناية.

استقبلك المهندس المشرف وقال: «قبل أن تلمس أي جهاز، تجوّل في المكان وتعرّف على كل جزء فيه. بعدها أخبرني: ما الذي يجعل الجو هنا مختلفًا عن الخارج؟».

مهمتك اليوم: افتح المختبر، واستكشف النقاط الأربع داخل الصوبة، ثم أجب عن السؤال العملي لتحصل على العلم.$t$
where lab_config->>'image_url' = '/labs/greenhouse.svg';

-- <<< END 016_greenhouse_story.sql <<<

-- >>> BEGIN 017_leaderboard_order.sql >>>
-- ترتيب بدون تعادل (الأسبق للنقاط أولا) + عدد الغرف. آمن للتنفيذ أكثر من مرة.
create or replace function leaderboard(p_period text, p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); start_ts timestamptz; res jsonb;
begin
  if p_period not in ('weekly','monthly','overall') then raise exception 'bad period'; end if;
  start_ts := case p_period when 'weekly' then date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
                            when 'monthly' then date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
                            else '-infinity'::timestamptz end;
  with s_now as (select user_id, sum(points)::int s, max(created_at) last_at from score_ledger where created_at >= start_ts group by 1 having sum(points) > 0),
       s_prev as (select user_id, sum(points)::int s, max(created_at) last_at from score_ledger where created_at >= start_ts and created_at < now() - interval '1 day' group by 1 having sum(points) > 0),
       r_now as (select user_id, s, row_number() over (order by s desc, last_at, user_id) rk from s_now),
       r_prev as (select user_id, row_number() over (order by s desc, last_at, user_id) rk from s_prev),
       j as (select n.user_id, n.rk as rnk, n.s as pts, (p.rk - n.rk)::int as chg, pr.username, pr.avatar_url, pr.level, (select count(*) from room_joins rj where rj.user_id = n.user_id) as rooms
             from r_now n left join r_prev p using (user_id) join profiles pr on pr.id = n.user_id)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(o order by o.rnk, o.username) from (select * from j order by rnk, username limit least(greatest(p_limit,1),100)) o), '[]'::jsonb),
    'me', (select to_jsonb(j) from j where user_id = uid)) into res;
  return res;
end $$;

-- <<< END 017_leaderboard_order.sql <<<

-- >>> BEGIN 018_my_answers.sql >>>
-- يرجع للمتعلم إجاباته الصحيحة للمهام التي أكملها فقط في غرفة معينة (لعرضها مقفلة بعد الحل). آمن للتنفيذ أكثر من مرة.
create or replace function my_answers(p_room uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(a.task_id::text, a.answer)
    from task_answers a join tasks t on t.id = a.task_id
    join task_completions c on c.task_id = t.id and c.user_id = uid
    where t.room_id = p_room and a.answer is not null), '{}'::jsonb);
end $$;
revoke execute on function my_answers from public, anon;
grant execute on function my_answers to authenticated;

-- <<< END 018_my_answers.sql <<<

-- >>> BEGIN 019_level_names.sql >>>
-- يشيل «الأساسيات 1/2» من أسماء المسارات والمجموعات فتبقى «المستوى الأول» / «المستوى الثاني». آمن للتنفيذ أكثر من مرة.
update paths set name_ar = trim(regexp_replace(regexp_replace(name_ar, '\s*[—–-]\s*الأساسيات\s*\d+', '', 'g'), 'الأساسيات\s*\d+\s*[—–-]\s*', '', 'g')) where name_ar ~ 'الأساسيات\s*\d';
update specializations set name_ar = trim(regexp_replace(regexp_replace(name_ar, '\s*[—–-]\s*الأساسيات\s*\d+', '', 'g'), 'الأساسيات\s*\d+\s*[—–-]\s*', '', 'g')) where name_ar ~ 'الأساسيات\s*\d';

-- <<< END 019_level_names.sql <<<

-- >>> BEGIN 020_paths_prerequisites_null_safe.sql >>>
-- AgriQuest: make paths.prerequisites null-safe (empty field in the admin form must save).
-- Run in Supabase SQL editor. Safe to run more than once.
create or replace function paths_prereq_coalesce() returns trigger language plpgsql as $$
begin
  new.prerequisites := coalesce(new.prerequisites, '');
  return new;
end $$;

drop trigger if exists trg_paths_prereq_coalesce on paths;
create trigger trg_paths_prereq_coalesce
  before insert or update on paths
  for each row execute function paths_prereq_coalesce();

-- <<< END 020_paths_prerequisites_null_safe.sql <<<

-- >>> BEGIN 021_certificate_settings.sql >>>
-- AgriQuest: certificate design settings (logo, seal, two signatures). One row only (id = 1). Run after 020.
create table if not exists certificate_settings(
  id int primary key default 1 check (id = 1),
  logo_url text, seal_url text,
  sig1_url text, sig1_label text,
  sig2_url text, sig2_label text,
  updated_at timestamptz not null default now());
insert into certificate_settings(id) values (1) on conflict (id) do nothing;
alter table certificate_settings enable row level security;
drop policy if exists cert_settings_read on certificate_settings;
create policy cert_settings_read on certificate_settings for select to anon, authenticated using (true);
drop policy if exists cert_settings_admin on certificate_settings;
create policy cert_settings_admin on certificate_settings for all to authenticated using (is_admin()) with check (is_admin());
grant select on certificate_settings to anon, authenticated;
grant insert, update on certificate_settings to authenticated;

-- <<< END 021_certificate_settings.sql <<<

-- >>> BEGIN 022_path_certificate_image.sql >>>
-- AgriQuest: per-path certificate image shown on the path page (run after 021).
-- Empty = the built-in generated certificate card is shown.
alter table paths add column if not exists certificate_url text;

-- path_map: identical to 012 plus path.certificate_url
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
      'cover_url', pth.cover_url, 'difficulty', pth.difficulty, 'access_status', pth.access_status, 'prerequisites', pth.prerequisites, 'certificate_url', pth.certificate_url),
    'modules', mods_json,
    'rooms', rooms_json);
end $$;

-- <<< END 022_path_certificate_image.sql <<<

-- @test-harness-content-fixture

-- >>> BEGIN 023_solar_pump_mission.sql >>>
-- مهمة «الشمس تتحول إلى طاقة» كمهمة 2 في غرفة المنشآت. آمن للتنفيذ أكثر من مرة.
do $$
declare r uuid; t uuid; n int;
  v_body text := $b$الطاقة الشمسية في الزراعة

تخيّل أنك تقف وسط مزرعة واسعة في منطقة بعيدة، حيث تمتد الحقول أمامك، وتشرق الشمس طوال النهار. على الرغم من توافر المياه في بئر قريب، فإن المزرعة لا تتصل بشبكة الكهرباء، ولا يستطيع صاحبها تشغيل طلمبة المياه لري المحاصيل بسهولة.

وبينما تتأمل المكان، تلاحظ مجموعة من الألواح الشمسية بجوار البئر. ترى كيف تستقبل أشعة الشمس، وتبدأ في تحويل ضوئها إلى طاقة كهربائية يمكن استخدامها في تشغيل المعدات الزراعية.

هنا تظهر فكرة مثيرة: هل يمكن للشمس أن تكون مصدر الطاقة الذي يروي هذه المزرعة؟

اكتشف كيف تعمل الطاقة الشمسية في الزراعة، وكيف تتحول أشعة الشمس إلى كهرباء تُستخدم في تشغيل طلمبات المياه.

في المختبر العملي، استكشف الألواح الشمسية، وجرّب تشغيل الطلمبة، وتابع رحلة المياه من البئر حتى وصولها إلى المحاصيل.

سؤال للتفكير: في أي وقت من اليوم تتوقع أن تعطي الألواح أكبر قدرة؟ جرّب في المختبر وتأكد.$b$;
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := null;
begin
  if room_slug is not null then
    select id into r from rooms where slug = room_slug;
  else
    select count(*) into n from rooms where title like '%منش%';
    if n = 1 then select id into r from rooms where title like '%منش%'; end if;
  end if;
  if r is null then raise exception 'لم يتم تحديد الغرفة: اكتب room_slug أعلى الملف'; end if;
  select id into t from tasks where room_id = r and title = 'الشمس تتحول إلى طاقة';
  if t is not null then
    -- المهمة موجودة من تشغيل سابق: نحدث نصها ونضيف العلم
    update tasks set body = v_body, lab_config = lab_config || '{"flag": true}' where id = t;
    update task_answers set answer = 'AGRI{sun_powers_the_farm}' where task_id = t;
    return;
  end if;

  -- إفساح المكان رقم 2
  update tasks set position = position + 1000 where room_id = r and position >= 2;
  update tasks set position = position - 999 where room_id = r and position >= 1000;

  insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
  values (r, 2, 'الشمس تتحول إلى طاقة',
v_body,
    'lab', 20, 'تذكّر ما الذي كان يغير قدرة الألواح أثناء اللعب.', 'multiple_choice',
    '{"scene":"solar_pump","flag":true,"multiple":false,"options":[{"id":"a","text":"الديزل"},{"id":"b","text":"ضوء الشمس عن طريق الألواح الشمسية"},{"id":"c","text":"مياه البئر"},{"id":"d","text":"شبكة كهرباء المدينة"}]}'::jsonb)
  returning id into t;

  insert into task_answers(task_id, answer, lab_key)
  values (t, 'AGRI{sun_powers_the_farm}', '{"options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},"explanation":"الألواح الشمسية حولت ضوء الشمس إلى كهرباء، والكهرباء شغلت الطلمبة فوصلت المياه للمزرعة. هذا تطبيق حقيقي للطاقة الشمسية في الزراعة."}'::jsonb);
end $$;

-- <<< END 023_solar_pump_mission.sql <<<

-- >>> BEGIN 024_grain_storage_mission.sql >>>
-- مهمة «أين يختبئ المحصول بعد الحصاد؟» (أسرار تخزين المحاصيل) كمهمة 3 في غرفة المنشآت، وشارة «حارس المحاصيل». آمن للتنفيذ أكثر من مرة.

-- 1) دعم شارات مرتبطة بإكمال مهمة محددة (condition_key = عنوان المهمة بالضبط)
alter table badges add column if not exists condition_key text;
alter table badges drop constraint if exists badges_condition_type_check;
alter table badges add constraint badges_condition_type_check check (condition_type in
  ('rooms_joined','rooms_completed','flags_completed','tasks_completed','hard_rooms_completed','paths_completed','streak_days','active_days','level_reached','xp_reached','task_completed'));

create or replace function _award_badges(uid uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare b badges; res jsonb := '[]'::jsonb; met boolean;
begin
  for b in select * from badges where active loop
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

-- 2) المهمة الثالثة في غرفة المنشآت
do $$
declare r uuid; t uuid; n int;
  v_title text := 'أين يختبئ المحصول بعد الحصاد؟';
  v_body text := $b$أسرار تخزين المحاصيل — Agricultural Storage | التخزين الزراعي

تخيّل أنك وصلت إلى منشأة زراعية ضخمة بعد موسم حصاد ناجح. أمامك شاحنات محمّلة بأطنان من القمح، وقد امتلأت الحقول بالمحصول الذي انتظره المزارعون طوال الموسم.

لكن هل تنتهي رحلة القمح بمجرد حصاده؟

في الواقع، تبدأ مرحلة لا تقل أهمية عن الزراعة نفسها؛ فالمحصول قد يتعرض للتلف بسبب الرطوبة أو ارتفاع درجة الحرارة أو الحشرات، وقد تتحول شهور من العمل إلى خسارة كبيرة إذا لم يُخزّن بطريقة صحيحة.

أمامك صوامع ضخمة ومخازن مجهزة، لكل منها دور في حماية المحصول والحفاظ على جودته.

اكتشف كيف تُخزّن المحاصيل، ولماذا تُعد الصوامع والمنشآت التخزينية جزءًا أساسيًا من منظومة الأمن الغذائي.

في المختبر العملي «أنقذ شحنة القمح!»: اضغط على أجزاء الصومعة والمخزن لتكتشفها، ثم اختر الظروف المناسبة لتخزين شحنة القمح، وشاهد نتيجة قرارك: هل بقي المحصول سليمًا أم تعرض للتلف؟$b$;
  v_cfg jsonb := $j${
    "scene":"grain_silo","flag":true,"multiple":false,
    "spots":[
      {"id":"body","x":25,"y":20,"name":"جسم الصومعة","info":"وعاء معدني أسطواني محكم يحمي الحبوب من المطر والرطوبة والقوارض."},
      {"id":"grain","x":25,"y":57,"name":"الحبوب المخزنة","info":"شحنة القمح التي يجب أن تبقى جافة وباردة حتى موعد الاستخدام."},
      {"id":"sensor","x":37,"y":37,"name":"حساس الرطوبة والحرارة","info":"يراقب الظروف داخل الصومعة وينبه عند ارتفاع الرطوبة أو الحرارة."},
      {"id":"fans","x":20,"y":82,"name":"مراوح التهوية","info":"تدفع الهواء بين الحبوب لتقليل الرطوبة ومنع التكتل والعفن."},
      {"id":"storage","x":78,"y":65,"name":"المخزن","info":"مكان تخزين الأكياس بعيدًا عن الرطوبة والحشرات، مع تهوية جيدة ومتابعة مستمرة."}
    ],
    "options":[
      {"id":"a","text":"تجاهل القراءة وتخزين القمح"},
      {"id":"b","text":"فحص حالة الحبوب واتخاذ إجراءات التجفيف والتهوية المناسبة"},
      {"id":"c","text":"زيادة كمية القمح داخل الصومعة"}
    ]
  }$j$::jsonb;
  v_key jsonb := $k${
    "options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false}},
    "explanation":"ارتفاع الرطوبة داخل الحبوب ينذر بالعفن والتكتل وارتفاع الحرارة، لذا فالصواب فحص حالة الحبوب ثم تجفيفها وتهويتها قبل التخزين. تجاهل القراءة أو زيادة الكمية يزيدان الخطر."
  }$k$::jsonb;
  v_flag text := 'AGRI{grain_guard_keeps_it_dry}';
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := null;
begin
  if room_slug is not null then
    select id into r from rooms where slug = room_slug;
  else
    select count(*) into n from rooms where title like '%منش%';
    if n = 1 then select id into r from rooms where title like '%منش%'; end if;
  end if;
  if r is null then raise exception 'لم يتم تحديد الغرفة: اكتب room_slug أعلى الملف'; end if;

  select id into t from tasks where room_id = r and title = v_title;
  if t is not null then
    update tasks set body = v_body, lab_config = v_cfg where id = t;
    update task_answers set answer = v_flag, lab_key = v_key where task_id = t;
  else
    -- إفساح المكان رقم 3
    update tasks set position = position + 1000 where room_id = r and position >= 3;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 3, v_title, v_body, 'lab', 20, 'تذكّر ماذا يحدث للحبوب عندما ترتفع الرطوبة داخلها.', 'multiple_choice', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- 3) شارة «حارس المحاصيل»: تمنح عند إكمال مهمة تخزين المحاصيل
insert into badges(slug, name_ar, description, icon, category, rarity, condition_type, threshold, position, active, condition_key)
values ('crop-guardian', 'حارس المحاصيل', 'أكملت مهمة تخزين المحاصيل وحميت شحنة القمح من التلف', 'ShieldCheck', 'تحد', 'rare', 'task_completed', 1, 12, true, 'أين يختبئ المحصول بعد الحصاد؟')
on conflict (slug) do update set
  name_ar = excluded.name_ar, description = excluded.description, icon = excluded.icon, category = excluded.category,
  rarity = excluded.rarity, condition_type = excluded.condition_type, threshold = excluded.threshold,
  position = excluded.position, active = excluded.active, condition_key = excluded.condition_key;

-- منح الشارة لمن أكمل المهمة بالفعل (مفيدة عند إعادة التنفيذ)
do $$ declare p record; begin for p in select id from profiles loop perform _award_badges(p.id); end loop; end $$;

-- <<< END 024_grain_storage_mission.sql <<<

-- >>> BEGIN 025_livestock_housing_mission.sql >>>
-- مهمة «وراء أبواب مزارع الإنتاج الحيواني» (أسرار منشآت الإنتاج الحيواني) كمهمة 4 في غرفة المنشآت، وشارة «مهندس المنشآت الحيوانية». آمن للتنفيذ أكثر من مرة.

-- 1) دعم شارات «إكمال مهمة محددة» (مكرر بأمان لو كانت 024 منفذة بالفعل)
alter table badges add column if not exists condition_key text;
alter table badges drop constraint if exists badges_condition_type_check;
alter table badges add constraint badges_condition_type_check check (condition_type in
  ('rooms_joined','rooms_completed','flags_completed','tasks_completed','hard_rooms_completed','paths_completed','streak_days','active_days','level_reached','xp_reached','task_completed'));

create or replace function _award_badges(uid uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare b badges; res jsonb := '[]'::jsonb; met boolean;
begin
  for b in select * from badges where active loop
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

-- 2) المهمة الرابعة في غرفة المنشآت
do $$
declare r uuid; t uuid; n int;
  v_title text := 'وراء أبواب مزارع الإنتاج الحيواني';
  v_body text := $b$أسرار منشآت الإنتاج الحيواني — Livestock Housing & Farm Buildings

تخيّل أنك تدخل مزرعة إنتاج حيواني حديثة، وعلى امتداد المكان ترى مباني واسعة تضم أبقارًا وأغنامًا ودواجن، لكنك تلاحظ أن كل مجموعة تعيش داخل منشأة مختلفة عن الأخرى.

تتساءل: لماذا لا تُربّى جميع الحيوانات داخل مبنى واحد؟ ولماذا تختلف طريقة تصميم حظائر الأبقار عن عنابر الدواجن؟

الحقيقة أن تصميم المنشأة له تأثير كبير على صحة الحيوانات وراحتها وكفاءة الإنتاج. فالإضاءة والتهوية ودرجة الحرارة والمساحة المتاحة ليست مجرد تفاصيل في المبنى، بل عوامل أساسية يجب مراعاتها عند تصميم منشآت الإنتاج الحيواني.

دعنا نكتشف كيف تُصمم هذه المنشآت، وما الذي يجعل كل منشأة مناسبة لنوع معين من الحيوانات.

في المختبر العملي «صمّم مزرعة مناسبة!»: أمامك 4 صور حقيقية لمنشآت مزارع مختلفة (أبقار، دواجن، أغنام، ماعز). وصّل كل صورة بالمنشأة المناسبة، واكتشف مكونات كل منشأة ووظيفة كل مكوّن، وبعدها واجه مشكلة ارتفاع الحرارة واختر التصرف المناسب.$b$;
  v_cfg jsonb := $j${
    "scene":"livestock","flag":true,"multiple":false,
    "options":[
      {"id":"a","text":"زيادة كمية العلف في المعالف"},
      {"id":"b","text":"تحسين التهوية وفتح المراوح وتوفير الظل ومياه الشرب الباردة"},
      {"id":"c","text":"إغلاق جميع فتحات التهوية لمنع دخول الحرارة"},
      {"id":"d","text":"زيادة عدد الحيوانات داخل نفس المساحة"}
    ]
  }$j$::jsonb;
  v_key jsonb := $k${
    "options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "explanation":"التهوية الجيدة والمراوح وتوفير الظل ومياه الشرب الباردة تخفض الحرارة والرطوبة داخل المنشأة وتقلل الإجهاد الحراري. أما إغلاق الفتحات أو زيادة كثافة الحيوانات فيزيدان الحرارة والرطوبة ويضاعفان المشكلة."
  }$k$::jsonb;
  v_flag text := 'AGRI{barn_design_protects_animals}';
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := null;
begin
  if room_slug is not null then
    select id into r from rooms where slug = room_slug;
  else
    select count(*) into n from rooms where title like '%منش%';
    if n = 1 then select id into r from rooms where title like '%منش%'; end if;
  end if;
  if r is null then raise exception 'لم يتم تحديد الغرفة: اكتب room_slug أعلى الملف'; end if;

  select id into t from tasks where room_id = r and title = v_title;
  if t is not null then
    update tasks set body = v_body, lab_config = v_cfg where id = t;
    update task_answers set answer = v_flag, lab_key = v_key where task_id = t;
  else
    -- إفساح المكان رقم 4
    update tasks set position = position + 1000 where room_id = r and position >= 4;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 4, v_title, v_body, 'lab', 20, 'فكّر: ما الذي يخفّض الحرارة والرطوبة داخل المنشأة؟', 'multiple_choice', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- 3) شارة «مهندس المنشآت الحيوانية»: تمنح عند إكمال مهمة منشآت الإنتاج الحيواني
insert into badges(slug, name_ar, description, icon, category, rarity, condition_type, threshold, position, active, condition_key)
values ('livestock-engineer', 'مهندس المنشآت الحيوانية', 'أكملت مهمة منشآت الإنتاج الحيواني واكتشفت كيف يُصمَّم المبنى المناسب لكل حيوان', 'Building2', 'هندسة', 'rare', 'task_completed', 1, 13, true, 'وراء أبواب مزارع الإنتاج الحيواني')
on conflict (slug) do update set
  name_ar = excluded.name_ar, description = excluded.description, icon = excluded.icon, category = excluded.category,
  rarity = excluded.rarity, condition_type = excluded.condition_type, threshold = excluded.threshold,
  position = excluded.position, active = excluded.active, condition_key = excluded.condition_key;

-- منح الشارة لمن أكمل المهمة بالفعل (مفيدة عند إعادة التنفيذ)
do $$ declare p record; begin for p in select id from profiles loop perform _award_badges(p.id); end loop; end $$;

-- <<< END 025_livestock_housing_mission.sql <<<

-- >>> BEGIN 026_tractor_power_mission.sql >>>
-- مهمة «رحلة القوة داخل الجرار»: المهمة الأولى في غرفة/مسار القوى والآلات.
-- لاب جديد lab_type = 'tractor': جولة بصور حقيقية + ترتيب مسار القوة + سؤال العلم (اختيار من متعدد) + سؤال نظري بعد الحروف.
-- آمن للتنفيذ أكثر من مرة.

-- 1) تطبيع بسيط للنص العربي لمقارنة كلمة السؤال النظري (يتجاهل المسافات والتشكيل وأشكال الألف والهمزة)
create or replace function _norm_ar(p text) returns text language sql immutable as $$
  select translate(regexp_replace(coalesce(p, ''), '[[:space:]ً-ٰـ]', '', 'g'), 'أإآٱىة', 'اااايه')
$$;

-- 1ب) السماح بنوع اللاب الجديد 'tractor' في قيد tasks.lab_type
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor'));

-- 2) submit_lab: إضافة حالة اللاب الجديد 'tractor' مع الحفاظ على كل الحالات القديمة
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

-- 3) تحويل المهمة الأولى في غرفة «القوى والآلات» إلى لاب الجرار (أو إنشاؤها لو الغرفة فاضية)
do $$
declare r uuid; t uuid; n int; v_flag text; v_key jsonb; v_cfg jsonb; v_body text;
  v_title text := 'رحلة القوة داخل الجرار';
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := null;
begin
  if room_slug is not null then
    select id into r from rooms where slug = room_slug;
  else
    select rm.id into r from rooms rm join paths p on p.id = rm.path_id
      where p.name_ar like '%قوى%' or p.name_ar like '%آلات%' or p.name_ar like '%الات%'
      order by rm.position, rm.id limit 1;
    if r is null then
      select id into r from rooms
        where title like '%قوى%' or title like '%آلات%' or title like '%الات%' or title like '%جرار%'
        order by position, id limit 1;
    end if;
  end if;
  if r is null then raise exception 'لم يتم تحديد غرفة القوى والآلات: اكتب room_slug أعلى الملف'; end if;

  v_body := $b$رحلة القوة داخل الجرار — How a Tractor Works

هل تساءلت يومًا كيف يستطيع جرار زراعي ضخم أن يجرّ محراثًا في الحقل؟ القوة لا تبدأ من العجلات، بل من المحرك.

في هذا المختبر ستقوم بجولة استكشافية داخل جرار حقيقي:
1) اختر نوع الجرار (صغير، متوسط، أو كبير) وتعرّف على استخدامه.
2) اضغط على أجزاء الجرار الأربعة: المحرك، القابض، ناقل الحركة، والعجلات الخلفية لتكتشف صورة كل جزء ووظيفته.
3) تتبّع رحلة القوة: رتّب الأجزاء بالترتيب الصحيح من المحرك حتى دوران العجلات.
4) شاهد الجرار وهو يعمل في الحقل، ثم أجب عن سؤال التحدي وسؤال نظري قصير (بعدد الحروف) للحصول على العلم.$b$;

  v_cfg := $j${
    "scene":"tractor","flag":true,
    "word_prompt":"الجزء الذي يحوّل الطاقة الناتجة عن احتراق الوقود إلى حركة ميكانيكية هو ...",
    "word_length":6,"word_hint":"يبدأ بحرف الألف",
    "options":[
      {"id":"a","text":"المحرك"},
      {"id":"b","text":"القابض"},
      {"id":"c","text":"العجلات الأمامية"},
      {"id":"d","text":"خزان الوقود"}
    ]
  }$j$::jsonb;

  v_key := $k${
    "options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "word":"المحرك",
    "order":["engine","clutch","gearbox","differential","wheels"],
    "explanation":"القابض يوصل القوة من المحرك إلى ناقل الحركة ويفصلها عنه؛ فلو تلف أو بقي مفصولًا لن تصل القوة إلى العجلات رغم أن المحرك يعمل. أما المحرك فيولّد الحركة، والعجلات الأمامية غير محركة في هذا النوع، وخزان الوقود لا ينقل الحركة. والكلمة المطلوبة في السؤال النظري هي «المحرك»: هو الذي يحوّل طاقة احتراق الوقود إلى حركة ميكانيكية."
  }$k$::jsonb;

  select id into t from tasks where room_id = r order by position, id limit 1;
  if t is not null then
    -- نحافظ على علم المهمة القديم إن وجد
    select answer into v_flag from task_answers where task_id = t;
    if v_flag is null or v_flag not like 'AGRI{%' then v_flag := 'AGRI{power_path_to_wheels}'; end if;
    update tasks set
      title = coalesce(nullif(trim(title), ''), v_title),
      body = v_body, kind = 'lab', lab_type = 'tractor',
      points = greatest(coalesce(points, 0), 20),
      hint = 'تتبّع القوة: المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات المحركة.',
      lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    v_flag := 'AGRI{power_path_to_wheels}';
    update tasks set position = position + 1000 where room_id = r and position >= 1;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title, v_body, 'lab', 20,
      'تتبّع القوة: المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات المحركة.',
      'tractor', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- <<< END 026_tractor_power_mission.sql <<<

-- >>> BEGIN 027_reset_all_progress.sql >>>
-- 027: "reset everyone's learning" command. Admin-only, so the whole cohort can start over from scratch.
-- Clears every learner's progress: room joins, task completions, attempts, XP ledger, activity days + streak,
-- earned badges and issued certificates. Resets profiles.xp = 0 and level = 1.
-- Kept as is: accounts/profiles (username, avatar, bio/links, timezone, role), content tables, saved_rooms, follows.
-- Use: from the app, an admin opens /admin/reset and presses the button (calls reset_all_progress() via RPC),
--      or in the Supabase SQL Editor run:  select reset_all_progress();   (as the postgres role in SQL Editor
--      is_admin() has no auth.uid(), so run the plain statements at the bottom instead).

create or replace function reset_all_progress() returns jsonb language plpgsql security definer set search_path=public as $$
declare n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int; n_certs int; n_profiles int;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from attempts;          get diagnostics n_attempts = row_count;
  delete from task_completions;  get diagnostics n_completions = row_count;
  delete from room_joins;        get diagnostics n_joins = row_count;
  delete from score_ledger;      get diagnostics n_ledger = row_count;
  delete from activity_days;     get diagnostics n_activity = row_count;
  delete from user_badges;       get diagnostics n_badges = row_count;
  delete from certificates;      get diagnostics n_certs = row_count;
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  return jsonb_build_object(
    'learners', n_profiles,
    'joins', n_joins,
    'completions', n_completions,
    'attempts', n_attempts,
    'ledger', n_ledger,
    'activity_days', n_activity,
    'badges', n_badges,
    'certificates', n_certs);
end $$;

revoke execute on function reset_all_progress from public, anon;
grant execute on function reset_all_progress to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Direct run from the Supabase SQL Editor (no admin session needed). Uncomment and execute this block to reset now:
--
-- begin;
--   delete from attempts;
--   delete from task_completions;
--   delete from room_joins;
--   delete from score_ledger;
--   delete from activity_days;
--   delete from user_badges;
--   delete from certificates;
--   update profiles set xp = 0, level = 1;
-- commit;

-- <<< END 027_reset_all_progress.sql <<<

-- >>> BEGIN 028_engine_power_mission.sql >>>
-- مهمة «اكتشف ما يحدث داخل محرك الجرار»: المهمة الثانية في غرفة «هندسة القوى والآلات» (بدون أي تعديل على المهمة الأولى).
-- النسخة النهائية:
--   * الشرح الكامل (فقرات + خطوط عريضة + جداول + صور حقيقية + خلاصات) داخل نص المهمة (tasks.body)، ويُعرض منسّقًا في لوحة المهمة.
--   * اللاب (lab_type = 'engine') عملي فقط: نقاط على صورة محرك مقطوع (المكبس/الأسطوانة/ذراع التوصيل/عمود المرفق)
--     + محاكاة متحركة لحركة المكبس + تحدٍ عملي + أسئلة نظرية (3 أسئلة، منها سؤال إضافي غير التحدي العملي).
--   * العلم: AQ{engine_power}.
-- آمن للتنفيذ أكثر من مرة. لو كنت نفّذت نسخة أقدم من هذا الملف فنفّذ 029 (أو أعد تنفيذ هذا الملف) للتحديث.

-- 1) تطبيع النص العربي
create or replace function _norm_ar(p text) returns text language sql immutable as $$
  select translate(regexp_replace(coalesce(p, ''), '[[:space:]ً-ٰـ]', '', 'g'), 'أإآٱىة', 'اااايه')
$$;

-- 2) السماح بنوع اللاب 'engine' في قيد tasks.lab_type مع الحفاظ على 'tractor' وباقي الأنواع
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine'));

-- 3) submit_lab: نفس التعريف الحالي مع فرع 'engine' (يتحقق من الأسئلة النظرية الثلاثة + التحدي العملي + الأجزاء المكتشفة)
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
      -- لكل سؤال (نظري 1، نظري 2، نظري 3، التحدي العملي) إجابة صحيحة واحدة محددة في المفتاح ويجب أن يختارها المتعلم
      ok := jsonb_typeof(k->'q1_options') = 'object' and exists(select 1 from jsonb_each(k->'q1_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q1_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q1_options') e where e.key = p_response->>'q1' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'q2_options') = 'object' and exists(select 1 from jsonb_each(k->'q2_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q2_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q2_options') e where e.key = p_response->>'q2' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'q3_options') = 'object' and exists(select 1 from jsonb_each(k->'q3_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q3_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q3_options') e where e.key = p_response->>'q3' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        -- يجب اكتشاف كل الأجزاء الأربعة في صورة المحرك المقطوع
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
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

-- 4) إضافة/تحديث المهمة الثانية (ترتيب 2) في غرفة «هندسة القوى والآلات» — المهمة الأولى (ترتيب 1) لا تُلمس
do $$
declare r uuid; t uuid; v_flag text := 'AQ{engine_power}'; v_key jsonb; v_cfg jsonb; v_body text; v_hint text;
  v_title text := 'اكتشف ما يحدث داخل محرك الجرار';
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := 'agri-eng-power-machinery';
begin
  select id into r from rooms where slug = room_slug;
  if r is null then
    select rm.id into r from rooms rm join paths p on p.id = rm.path_id
      where p.name_ar like '%قوى%' or p.name_ar like '%آلات%' or p.name_ar like '%الات%'
      order by rm.position, rm.id limit 1;
  end if;
  if r is null then
    select id into r from rooms
      where title like '%قوى%' or title like '%آلات%' or title like '%الات%' or title like '%جرار%'
      order by position, id limit 1;
  end if;
  if r is null then raise exception 'لم يتم تحديد غرفة هندسة القوى والآلات: اكتب room_slug أعلى الملف'; end if;

  v_hint := 'المكبس يتحرك لأعلى وأسفل داخل الأسطوانة، وذراع التوصيل ينقل الحركة إلى العمود الذي يدور. وتذكّر: PTO = مأخذ قدرة خلفي، ووقود الجرارات الأشهر هو السولار.';

  v_body := $b$## كيف يتحوّل الوقود إلى حركة داخل الجرار؟

الجرار الزراعي آلة ضخمة، لكن كل حركتها تبدأ من **محرك** يحوّل الطاقة المخزنة في الوقود إلى **حركة ميكانيكية**. في هذه المهمة ستتعرّف على رحلة الطاقة من خزان الوقود حتى العجلات، ثم تدخل المختبر لتستكشف أجزاء المحرك بنفسك.

![محرك ديزل حقيقي داخل جرار زراعي أخضر وغطاء المحرك مفتوح](/labs/engine-diesel.jpg "محرك ديزل حقيقي لجرار زراعي (Oliver Super 77) — الصورة: Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز")

## 1) من الوقود إلى الحركة

في محرك الجرار (محرك **الديزل**) يختلط **السولار** بالهواء المضغوط داخل **الأسطوانة**، فيشتعل ويحترق. تتحوّل طاقة الاحتراق إلى **طاقة حرارية** وضغط شديد يدفع **المكبس** لأسفل، فتتحول إلى **حركة ميكانيكية** تنقلها الأجزاء حتى تصل إلى العجلات.

| المرحلة | ما الذي يحدث؟ | النتيجة |
|---|---|---|
| 1. الاحتراق | يشتعل السولار مع الهواء المضغوط داخل الأسطوانة | طاقة حرارية وضغط شديد |
| 2. حركة المكبس | الضغط يدفع المكبس لأسفل داخل الأسطوانة | **حركة ترددية** (أعلى/أسفل) |
| 3. دوران عمود المرفق | ذراع التوصيل ينقل حركة المكبس إلى عمود المرفق | **حركة دورانية** |
| 4. نقل الحركة | القابض وناقل الحركة والتروس التفاضلية تنقل الدوران وتضبطه | عزم مناسب لجرّ المعدات |
| 5. العجلات | العجلات المحركة تدور وتدفع الجرار | الجرار يتحرك ويجرّ الآلات |

> **لماذا السولار غالبًا في الجرارات؟** لأن محرك الديزل يعطي **عزمًا كبيرًا** عند السرعات المنخفضة، ويستهلك **وقودًا أقل** في الأحمال الثقيلة مثل الحرث والجرّ، وهو مناسب للعمل الشاق الطويل في الحقول.

### خلاصة القسم

**سولار + هواء ← احتراق داخل الأسطوانة ← حركة ترددية للمكبس ← حركة دورانية لعمود المرفق ← ناقل الحركة ← العجلات.**

## 2) هل كل قوة المحرك تذهب إلى العجلات؟

**لا.** جزء من قدرة المحرك يمر عبر ناقل الحركة لتحريك العجلات، وجزء آخر يخرج من **عمود الإدارة الخلفي (PTO — Power Take-Off)** في مؤخرة الجرار؛ وهو عمود دوّار يوصَل بمأخذ القدرة في الآلة الزراعية لتشتغل بنفس المحرك.

![عمود الإدارة الخلفي PTO في مؤخرة جرار موصولًا بآلة زراعية](/labs/tractor-pto.jpg "عمود الإدارة الخلفي (PTO) موصولًا بآلة زراعية خلف الجرار — الصورة: MarkusHagenlocher، رخصة CC BY-SA 3.0، ويكيميديا كومنز")

| وجهة القدرة | كيف تصل؟ | أمثلة |
|---|---|---|
| **العجلات** (نقل الحركة) | المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات | تحريك الجرار وجرّ المحاريث والمقطورات |
| **عمود الإدارة الخلفي (PTO)** | عمود دوّار في مؤخرة الجرار يوصَل بمأخذ القدرة في الآلة | الرشاشات، المحشات، آلات فرم المخلفات |

> **تذكّر:** PTO اختصار **Power Take-Off** أي «مأخذ القدرة». وظيفته **نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية**، وليس زيادة سرعة الجرار أو تبريد المحرك أو توجيه العجلات.

## 3) الأجزاء التي ستستكشفها داخل المحرك

هذه هي الأجزاء الأربعة الرئيسية التي ستبحث عنها في صورة المحرك المقطوع داخل المختبر:

| الجزء | الاسم بالإنجليزية | صورته الحقيقية | وظيفته ببساطة |
|---|---|---|---|
| **المكبس** | Piston | ![المكبس داخل الأسطوانة](/labs/engine-piston.jpg) | يتحرك لأعلى وأسفل داخل الأسطوانة، ويستقبل قوة الاحتراق |
| **الأسطوانة** | Cylinder | ![تجويف الأسطوانة والصمامات](/labs/engine-cylinder.jpg) | التجويف الذي يحدث فيه الاحتراق ويتحرك داخله المكبس |
| **ذراع التوصيل** | Connecting Rod | ![ذراع التوصيل](/labs/engine-connecting-rod.jpg) | يربط المكبس بعمود المرفق وينقل إليه الحركة |
| **عمود المرفق** | Crankshaft | ![عمود المرفق وثقل الموازنة](/labs/engine-crankshaft.jpg) | يحوّل الحركة الترددية للمكبس إلى حركة دورانية |

## 4) دورك في المختبر العملي

الشرح انتهى، ودورك الآن في **المختبر**:

- اضغط على **النقاط المرقّمة** في صورة المحرك المقطوع لتكتشف الأجزاء الأربعة: صورة مقربة لكل جزء واسمه بالعربي والإنجليزي ووظيفته.
- شاهد **المحاكاة المتحركة** للمكبس وذراع التوصيل وعمود المرفق، وتأكد بنفسك كيف تتحول الحركة الترددية إلى حركة دورانية.
- أجب عن **التحدي العملي** ثم **الأسئلة النظرية**، وعند نجاحك في كل الخطوات سيظهر لك **العلم** لتكتبه في خانة الإجابة بالأسفل.$b$;

  v_cfg := $j${
    "scene":"engine","flag":true,
    "q1_prompt":"ما الوقود المستخدم غالبًا في محركات الجرارات الزراعية؟",
    "q1_options":[
      {"id":"a","text":"البنزين"},
      {"id":"b","text":"السولار"},
      {"id":"c","text":"الغاز الطبيعي"},
      {"id":"d","text":"الكهرباء"}
    ],
    "q2_prompt":"ما وظيفة عمود الإدارة الخلفي (PTO)؟",
    "q2_options":[
      {"id":"a","text":"زيادة سرعة الجرار على الطريق"},
      {"id":"b","text":"نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية"},
      {"id":"c","text":"تبريد المحرك"},
      {"id":"d","text":"توجيه العجلات الأمامية"}
    ],
    "q3_prompt":"أي جزء يتحرك لأعلى وأسفل داخل الأسطوانة ويستقبل قوة الاحتراق مباشرة؟",
    "q3_options":[
      {"id":"a","text":"المكبس (Piston)"},
      {"id":"b","text":"عمود المرفق (Crankshaft)"},
      {"id":"c","text":"الأسطوانة (Cylinder)"},
      {"id":"d","text":"عمود الإدارة الخلفي (PTO)"}
    ],
    "challenge_prompt":"أي جزء داخل المحرك يحوّل الحركة الترددية للمكبس (أعلى/أسفل) إلى حركة دورانية؟",
    "challenge_options":[
      {"id":"piston","text":"المكبس (Piston)"},
      {"id":"cylinder","text":"الأسطوانة (Cylinder)"},
      {"id":"rod","text":"ذراع التوصيل (Connecting Rod)"},
      {"id":"crankshaft","text":"عمود المرفق (Crankshaft)"}
    ]
  }$j$::jsonb;

  v_key := $k${
    "q1_options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "q2_options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "q3_options":{"a":{"correct":true},"b":{"correct":false},"c":{"correct":false},"d":{"correct":false}},
    "challenge_options":{"piston":{"correct":false},"cylinder":{"correct":false},"rod":{"correct":false},"crankshaft":{"correct":true}},
    "parts":["piston","cylinder","rod","crankshaft"],
    "explanation":"الوقود الغالب في محركات الجرارات الزراعية هو السولار (الديزل)؛ لأن محرك الديزل يعطي عزمًا كبيرًا ويستهلك وقودًا أقل عند الأحمال الثقيلة. ووظيفة عمود الإدارة الخلفي (PTO) هي نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية مثل الرشاشات والمحشات وآلات الفرم، وليس زيادة السرعة أو التبريد أو التوجيه. وداخل الأسطوانة يتحرك المكبس لأعلى وأسفل (حركة ترددية) مستقبلًا قوة الاحتراق مباشرة، وينقل ذراع التوصيل هذه الحركة إلى عمود المرفق الذي يحوّلها إلى حركة دورانية تدير ناقل الحركة ثم العجلات."
  }$k$::jsonb;

  select id into t from tasks where room_id = r and lab_type = 'engine' order by position, id limit 1;
  if t is not null then
    -- تحديث المهمة الثانية فقط لو كانت موجودة من قبل (بدون المساس بأي مهمة أخرى)
    update tasks set
      title = v_title, body = v_body, kind = 'lab', lab_type = 'engine',
      points = greatest(coalesce(points, 0), 20),
      hint = v_hint, lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    -- إخلاء الترتيب 2 بإزاحة المهام من الترتيب 2 وما بعده خطوة واحدة (المهمة الأولى في الترتيب 1 تبقى كما هي)
    update tasks set position = position + 1000 where room_id = r and position >= 2;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 2, v_title, v_body, 'lab', 20, v_hint, 'engine', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- <<< END 028_engine_power_mission.sql <<<

-- >>> BEGIN 029_engine_mission_rich_brief.sql >>>
-- تحديث مهمة «اكتشف ما يحدث داخل محرك الجرار» (المهمة الثانية في غرفة «هندسة القوى والآلات») إلى النسخة النهائية:
--   * الشرح الكامل (فقرات + خطوط عريضة + جداول + صور حقيقية + خلاصات) انتقل إلى نص المهمة (tasks.body).
--   * اللاب (lab_type = 'engine') عملي فقط: نقاط على صورة محرك مقطوع + محاكاة متحركة + تحدٍ عملي + 3 أسئلة نظرية (منها سؤال إضافي جديد).
--   * إضافة q3_options إلى مفتاح الإجابة وإلى تحقق submit_lab.
--   * العلم كما هو: AQ{engine_power}. المهمة الأولى (ترتيب 1) لا تُلمس.
-- نفّذ هذا الملف لو سبق تنفيذ 028 بنسختها القديمة. الملف مستقل وآمن للتنفيذ أكثر من مرة (نفس محتوى 028 النهائي).

-- 1) تطبيع النص العربي
create or replace function _norm_ar(p text) returns text language sql immutable as $$
  select translate(regexp_replace(coalesce(p, ''), '[[:space:]ً-ٰـ]', '', 'g'), 'أإآٱىة', 'اااايه')
$$;

-- 2) السماح بنوع اللاب 'engine' في قيد tasks.lab_type مع الحفاظ على 'tractor' وباقي الأنواع
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine'));

-- 3) submit_lab: نفس التعريف الحالي مع فرع 'engine' (يتحقق من الأسئلة النظرية الثلاثة + التحدي العملي + الأجزاء المكتشفة)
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
      -- لكل سؤال (نظري 1، نظري 2، نظري 3، التحدي العملي) إجابة صحيحة واحدة محددة في المفتاح ويجب أن يختارها المتعلم
      ok := jsonb_typeof(k->'q1_options') = 'object' and exists(select 1 from jsonb_each(k->'q1_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q1_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q1_options') e where e.key = p_response->>'q1' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'q2_options') = 'object' and exists(select 1 from jsonb_each(k->'q2_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q2_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q2_options') e where e.key = p_response->>'q2' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'q3_options') = 'object' and exists(select 1 from jsonb_each(k->'q3_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q3_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q3_options') e where e.key = p_response->>'q3' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        -- يجب اكتشاف كل الأجزاء الأربعة في صورة المحرك المقطوع
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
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

-- 4) إضافة/تحديث المهمة الثانية (ترتيب 2) في غرفة «هندسة القوى والآلات» — المهمة الأولى (ترتيب 1) لا تُلمس
do $$
declare r uuid; t uuid; v_flag text := 'AQ{engine_power}'; v_key jsonb; v_cfg jsonb; v_body text; v_hint text;
  v_title text := 'اكتشف ما يحدث داخل محرك الجرار';
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := 'agri-eng-power-machinery';
begin
  select id into r from rooms where slug = room_slug;
  if r is null then
    select rm.id into r from rooms rm join paths p on p.id = rm.path_id
      where p.name_ar like '%قوى%' or p.name_ar like '%آلات%' or p.name_ar like '%الات%'
      order by rm.position, rm.id limit 1;
  end if;
  if r is null then
    select id into r from rooms
      where title like '%قوى%' or title like '%آلات%' or title like '%الات%' or title like '%جرار%'
      order by position, id limit 1;
  end if;
  if r is null then raise exception 'لم يتم تحديد غرفة هندسة القوى والآلات: اكتب room_slug أعلى الملف'; end if;

  v_hint := 'المكبس يتحرك لأعلى وأسفل داخل الأسطوانة، وذراع التوصيل ينقل الحركة إلى العمود الذي يدور. وتذكّر: PTO = مأخذ قدرة خلفي، ووقود الجرارات الأشهر هو السولار.';

  v_body := $b$## كيف يتحوّل الوقود إلى حركة داخل الجرار؟

الجرار الزراعي آلة ضخمة، لكن كل حركتها تبدأ من **محرك** يحوّل الطاقة المخزنة في الوقود إلى **حركة ميكانيكية**. في هذه المهمة ستتعرّف على رحلة الطاقة من خزان الوقود حتى العجلات، ثم تدخل المختبر لتستكشف أجزاء المحرك بنفسك.

![محرك ديزل حقيقي داخل جرار زراعي أخضر وغطاء المحرك مفتوح](/labs/engine-diesel.jpg "محرك ديزل حقيقي لجرار زراعي (Oliver Super 77) — الصورة: Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز")

## 1) من الوقود إلى الحركة

في محرك الجرار (محرك **الديزل**) يختلط **السولار** بالهواء المضغوط داخل **الأسطوانة**، فيشتعل ويحترق. تتحوّل طاقة الاحتراق إلى **طاقة حرارية** وضغط شديد يدفع **المكبس** لأسفل، فتتحول إلى **حركة ميكانيكية** تنقلها الأجزاء حتى تصل إلى العجلات.

| المرحلة | ما الذي يحدث؟ | النتيجة |
|---|---|---|
| 1. الاحتراق | يشتعل السولار مع الهواء المضغوط داخل الأسطوانة | طاقة حرارية وضغط شديد |
| 2. حركة المكبس | الضغط يدفع المكبس لأسفل داخل الأسطوانة | **حركة ترددية** (أعلى/أسفل) |
| 3. دوران عمود المرفق | ذراع التوصيل ينقل حركة المكبس إلى عمود المرفق | **حركة دورانية** |
| 4. نقل الحركة | القابض وناقل الحركة والتروس التفاضلية تنقل الدوران وتضبطه | عزم مناسب لجرّ المعدات |
| 5. العجلات | العجلات المحركة تدور وتدفع الجرار | الجرار يتحرك ويجرّ الآلات |

> **لماذا السولار غالبًا في الجرارات؟** لأن محرك الديزل يعطي **عزمًا كبيرًا** عند السرعات المنخفضة، ويستهلك **وقودًا أقل** في الأحمال الثقيلة مثل الحرث والجرّ، وهو مناسب للعمل الشاق الطويل في الحقول.

### خلاصة القسم

**سولار + هواء ← احتراق داخل الأسطوانة ← حركة ترددية للمكبس ← حركة دورانية لعمود المرفق ← ناقل الحركة ← العجلات.**

## 2) هل كل قوة المحرك تذهب إلى العجلات؟

**لا.** جزء من قدرة المحرك يمر عبر ناقل الحركة لتحريك العجلات، وجزء آخر يخرج من **عمود الإدارة الخلفي (PTO — Power Take-Off)** في مؤخرة الجرار؛ وهو عمود دوّار يوصَل بمأخذ القدرة في الآلة الزراعية لتشتغل بنفس المحرك.

![عمود الإدارة الخلفي PTO في مؤخرة جرار موصولًا بآلة زراعية](/labs/tractor-pto.jpg "عمود الإدارة الخلفي (PTO) موصولًا بآلة زراعية خلف الجرار — الصورة: MarkusHagenlocher، رخصة CC BY-SA 3.0، ويكيميديا كومنز")

| وجهة القدرة | كيف تصل؟ | أمثلة |
|---|---|---|
| **العجلات** (نقل الحركة) | المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات | تحريك الجرار وجرّ المحاريث والمقطورات |
| **عمود الإدارة الخلفي (PTO)** | عمود دوّار في مؤخرة الجرار يوصَل بمأخذ القدرة في الآلة | الرشاشات، المحشات، آلات فرم المخلفات |

> **تذكّر:** PTO اختصار **Power Take-Off** أي «مأخذ القدرة». وظيفته **نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية**، وليس زيادة سرعة الجرار أو تبريد المحرك أو توجيه العجلات.

## 3) الأجزاء التي ستستكشفها داخل المحرك

هذه هي الأجزاء الأربعة الرئيسية التي ستبحث عنها في صورة المحرك المقطوع داخل المختبر:

| الجزء | الاسم بالإنجليزية | صورته الحقيقية | وظيفته ببساطة |
|---|---|---|---|
| **المكبس** | Piston | ![المكبس داخل الأسطوانة](/labs/engine-piston.jpg) | يتحرك لأعلى وأسفل داخل الأسطوانة، ويستقبل قوة الاحتراق |
| **الأسطوانة** | Cylinder | ![تجويف الأسطوانة والصمامات](/labs/engine-cylinder.jpg) | التجويف الذي يحدث فيه الاحتراق ويتحرك داخله المكبس |
| **ذراع التوصيل** | Connecting Rod | ![ذراع التوصيل](/labs/engine-connecting-rod.jpg) | يربط المكبس بعمود المرفق وينقل إليه الحركة |
| **عمود المرفق** | Crankshaft | ![عمود المرفق وثقل الموازنة](/labs/engine-crankshaft.jpg) | يحوّل الحركة الترددية للمكبس إلى حركة دورانية |

## 4) دورك في المختبر العملي

الشرح انتهى، ودورك الآن في **المختبر**:

- اضغط على **النقاط المرقّمة** في صورة المحرك المقطوع لتكتشف الأجزاء الأربعة: صورة مقربة لكل جزء واسمه بالعربي والإنجليزي ووظيفته.
- شاهد **المحاكاة المتحركة** للمكبس وذراع التوصيل وعمود المرفق، وتأكد بنفسك كيف تتحول الحركة الترددية إلى حركة دورانية.
- أجب عن **التحدي العملي** ثم **الأسئلة النظرية**، وعند نجاحك في كل الخطوات سيظهر لك **العلم** لتكتبه في خانة الإجابة بالأسفل.$b$;

  v_cfg := $j${
    "scene":"engine","flag":true,
    "q1_prompt":"ما الوقود المستخدم غالبًا في محركات الجرارات الزراعية؟",
    "q1_options":[
      {"id":"a","text":"البنزين"},
      {"id":"b","text":"السولار"},
      {"id":"c","text":"الغاز الطبيعي"},
      {"id":"d","text":"الكهرباء"}
    ],
    "q2_prompt":"ما وظيفة عمود الإدارة الخلفي (PTO)؟",
    "q2_options":[
      {"id":"a","text":"زيادة سرعة الجرار على الطريق"},
      {"id":"b","text":"نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية"},
      {"id":"c","text":"تبريد المحرك"},
      {"id":"d","text":"توجيه العجلات الأمامية"}
    ],
    "q3_prompt":"أي جزء يتحرك لأعلى وأسفل داخل الأسطوانة ويستقبل قوة الاحتراق مباشرة؟",
    "q3_options":[
      {"id":"a","text":"المكبس (Piston)"},
      {"id":"b","text":"عمود المرفق (Crankshaft)"},
      {"id":"c","text":"الأسطوانة (Cylinder)"},
      {"id":"d","text":"عمود الإدارة الخلفي (PTO)"}
    ],
    "challenge_prompt":"أي جزء داخل المحرك يحوّل الحركة الترددية للمكبس (أعلى/أسفل) إلى حركة دورانية؟",
    "challenge_options":[
      {"id":"piston","text":"المكبس (Piston)"},
      {"id":"cylinder","text":"الأسطوانة (Cylinder)"},
      {"id":"rod","text":"ذراع التوصيل (Connecting Rod)"},
      {"id":"crankshaft","text":"عمود المرفق (Crankshaft)"}
    ]
  }$j$::jsonb;

  v_key := $k${
    "q1_options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "q2_options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "q3_options":{"a":{"correct":true},"b":{"correct":false},"c":{"correct":false},"d":{"correct":false}},
    "challenge_options":{"piston":{"correct":false},"cylinder":{"correct":false},"rod":{"correct":false},"crankshaft":{"correct":true}},
    "parts":["piston","cylinder","rod","crankshaft"],
    "explanation":"الوقود الغالب في محركات الجرارات الزراعية هو السولار (الديزل)؛ لأن محرك الديزل يعطي عزمًا كبيرًا ويستهلك وقودًا أقل عند الأحمال الثقيلة. ووظيفة عمود الإدارة الخلفي (PTO) هي نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية مثل الرشاشات والمحشات وآلات الفرم، وليس زيادة السرعة أو التبريد أو التوجيه. وداخل الأسطوانة يتحرك المكبس لأعلى وأسفل (حركة ترددية) مستقبلًا قوة الاحتراق مباشرة، وينقل ذراع التوصيل هذه الحركة إلى عمود المرفق الذي يحوّلها إلى حركة دورانية تدير ناقل الحركة ثم العجلات."
  }$k$::jsonb;

  select id into t from tasks where room_id = r and lab_type = 'engine' order by position, id limit 1;
  if t is not null then
    -- تحديث المهمة الثانية فقط لو كانت موجودة من قبل (بدون المساس بأي مهمة أخرى)
    update tasks set
      title = v_title, body = v_body, kind = 'lab', lab_type = 'engine',
      points = greatest(coalesce(points, 0), 20),
      hint = v_hint, lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    -- إخلاء الترتيب 2 بإزاحة المهام من الترتيب 2 وما بعده خطوة واحدة (المهمة الأولى في الترتيب 1 تبقى كما هي)
    update tasks set position = position + 1000 where room_id = r and position >= 2;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 2, v_title, v_body, 'lab', 20, v_hint, 'engine', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- <<< END 029_engine_mission_rich_brief.sql <<<

-- >>> BEGIN 030_task_questions.sql >>>
-- 030: أسئلة متعددة داخل كل مهمة (على طريقة TryHackMe): شرح غني + تطبيق (لاب) + عدة أسئلة لكل منها خانة إجابة.
--   * المهمة تكتمل عندما: تُحل كل أسئلتها، ويُنجز الجزء الرئيسي إن وجد (لاب، أو Flag، أو الإجابة الرئيسية).
--   * مهمة بلا أي أسئلة تعمل تماما كما كانت قبل هذا الملف.
--   * الإجابات الصحيحة في جدول سري (task_question_answers): لا سياسة قراءة للمتعلمين، والتحقق داخل الدالة submit_question.
--   * يمكن وضع أكثر من إجابة مقبولة للسؤال النصي بفصلها بـ | (مثال:  قطر|diameter).
-- آمن للتنفيذ أكثر من مرة. نفذه بعد 029.

create or replace function _norm_ar(p text) returns text language sql immutable as $$
  select translate(regexp_replace(coalesce(p, ''), '[[:space:]ً-ٰـ]', '', 'g'), 'أإآٱىة', 'اااايه')
$$;

-- هل للمهمة إجابة رئيسية بخانة واحدة (غير الأسئلة الفرعية)؟ للمهام العادية يحددها المشرف، واللاب له جزء رئيسي دائما.
alter table tasks add column if not exists main_answer boolean not null default true;

create table if not exists task_questions(
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks on delete cascade,
  position int not null default 0,
  prompt text not null,
  hint text,
  placeholder text,
  kind text not null default 'text' check (kind in ('text', 'number', 'flag')),
  created_at timestamptz default now());
create index if not exists task_questions_task on task_questions(task_id, position);

-- مفاتيح الإجابة: RLS مفعل وبدون سياسة للمتعلمين => لا تقرأ من المتصفح
create table if not exists task_question_answers(
  question_id uuid primary key references task_questions on delete cascade,
  answer text not null,
  tolerance numeric);

create table if not exists question_completions(
  user_id uuid references profiles on delete cascade,
  question_id uuid references task_questions on delete cascade,
  answer text,
  completed_at timestamptz default now(),
  primary key(user_id, question_id));

-- إثبات أن المتعلم أنجز الجزء الرئيسي (اللاب/العلم) قبل أن تُحل كل الأسئلة. داخلي فقط.
create table if not exists task_main_passes(
  user_id uuid references profiles on delete cascade,
  task_id uuid references tasks on delete cascade,
  passed_at timestamptz default now(),
  primary key(user_id, task_id));

-- محاولات الأسئلة للحد من التخمين السريع. داخلي فقط.
create table if not exists question_attempts(
  id bigint generated always as identity primary key,
  user_id uuid references profiles on delete cascade,
  question_id uuid references task_questions on delete cascade,
  correct boolean not null,
  created_at timestamptz default now());
create index if not exists question_attempts_u on question_attempts(user_id, question_id, created_at);

alter table task_questions enable row level security;
alter table task_question_answers enable row level security;
alter table question_completions enable row level security;
alter table task_main_passes enable row level security;
alter table question_attempts enable row level security;

drop policy if exists "read published questions" on task_questions;
create policy "read published questions" on task_questions for select using (exists(
  select 1 from tasks t join rooms r on r.id = t.room_id where t.id = task_questions.task_id and r.published));
drop policy if exists admin_all on task_questions;
create policy admin_all on task_questions for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists admin_all on task_question_answers;
create policy admin_all on task_question_answers for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "own question completions" on question_completions;
create policy "own question completions" on question_completions for select using (user_id = auth.uid());

grant select on task_questions to anon, authenticated;
grant insert, update, delete on task_questions to authenticated;
grant select, insert, update, delete on task_question_answers to authenticated;
grant select on question_completions to authenticated;

create or replace function _has_main(t tasks) returns boolean language sql stable as $$
  select t.kind = 'lab' or t.main_answer
$$;

-- _record من المرحلة 5 مع بوابة: لا تكتمل مهمة لها أسئلة قبل حل كل أسئلتها.
create or replace function _record(uid uuid, t tasks, ok boolean) returns jsonb language plpgsql security definer set search_path=public as $$
declare pts int := 0; done boolean := false; recent int; rp int; first boolean := false; nb jsonb := '[]'::jsonb; gated boolean := false;
begin
  if not exists(select 1 from room_joins where user_id=uid and room_id=t.room_id) then raise exception 'join room first'; end if;
  select count(*) into recent from attempts where user_id=uid and task_id=t.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  insert into attempts(user_id, task_id, correct) values (uid, t.id, ok);
  if ok then
    gated := exists(select 1 from task_questions q where q.task_id = t.id and not exists(
        select 1 from question_completions c where c.user_id = uid and c.question_id = q.id))
      and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id);
    if gated then
      insert into task_main_passes(user_id, task_id) values (uid, t.id) on conflict do nothing;
      return jsonb_build_object('correct', true, 'points', 0, 'room_completed', false, 'new_badges', '[]'::jsonb, 'pending_questions', true);
    end if;
    insert into task_completions(user_id, task_id) values (uid, t.id) on conflict do nothing;
    if found then
      first := true; pts := t.points;
      insert into score_ledger(user_id, task_id, room_id, reason, points) values (uid, t.id, t.room_id, 'task', pts);
      update profiles set xp = xp + pts where id = uid;
    end if;
    if not exists(select 1 from tasks x where x.room_id=t.room_id and not exists(
        select 1 from task_completions c where c.user_id=uid and c.task_id=x.id)) then
      update room_joins set completed_at = now() where user_id=uid and room_id=t.room_id and completed_at is null;
      if found then
        done := true; select completion_points into rp from rooms where id = t.room_id;
        insert into score_ledger(user_id, room_id, reason, points) values (uid, t.room_id, 'room_complete', rp);
        update profiles set xp = xp + rp where id = uid;
      end if;
    end if;
    update profiles set level = (select max(level) from levels where min_xp <= profiles.xp) where id = uid;
    if first then perform _touch_activity(uid, pts + case when done then rp else 0 end); nb := _award_badges(uid); end if;
  end if;
  return jsonb_build_object('correct', ok, 'points', pts, 'room_completed', done, 'new_badges', nb);
end $$;

-- التحقق من إجابة سؤال فرعي. نصي: لا يفرق بين الحروف الكبيرة والصغيرة ولا المسافات وأشكال الألف والتاء المربوطة.
-- رقمي (له نطاق مقبول): يقبل الفاصلة العشرية. Flag: مطابقة حرفية.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; res jsonb;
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
  select * into a from task_question_answers where question_id = q.id;
  if not found then raise exception 'question has no answer'; end if;
  if a.tolerance is not null then
    begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
    exception when others then ok := false; end;
  elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
  else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, trim(p_answer)) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  -- كل الأسئلة حُلت: تكتمل المهمة إن لم يكن لها جزء رئيسي، أو أنجز المتعلم جزءها الرئيسي من قبل، أو كانت مكتملة أصلا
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

-- تصفير التقدم يشمل الجداول الجديدة (نفس 027 مع إضافتها)
create or replace function reset_all_progress() returns jsonb language plpgsql security definer set search_path=public as $$
declare n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int; n_certs int; n_profiles int; n_questions int;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from question_attempts;
  delete from task_main_passes;
  delete from question_completions; get diagnostics n_questions = row_count;
  delete from attempts;          get diagnostics n_attempts = row_count;
  delete from task_completions;  get diagnostics n_completions = row_count;
  delete from room_joins;        get diagnostics n_joins = row_count;
  delete from score_ledger;      get diagnostics n_ledger = row_count;
  delete from activity_days;     get diagnostics n_activity = row_count;
  delete from user_badges;       get diagnostics n_badges = row_count;
  delete from certificates;      get diagnostics n_certs = row_count;
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  return jsonb_build_object(
    'learners', n_profiles, 'joins', n_joins, 'completions', n_completions, 'attempts', n_attempts,
    'ledger', n_ledger, 'activity_days', n_activity, 'badges', n_badges, 'certificates', n_certs, 'questions', n_questions);
end $$;
revoke execute on function reset_all_progress from public, anon;
grant execute on function reset_all_progress to authenticated;

-- <<< END 030_task_questions.sql <<<

-- >>> BEGIN 031_engine_mission_questions.sql >>>
-- 031: تطوير مهمة «اكتشف ما يحدث داخل محرك الجرار» (المهمة الثانية في غرفة هندسة القوى والآلات)
--   * شرح أغنى: دورة الأربعة أشواط (جدول)، مقارنة الديزل بالبنزين (جدول)، القدرة والعزم مع معادلة ومثال محلول،
--     معرض صور لرحلة نقل الحركة (المحرك ← القابض ← ناقل الحركة)، وتنبيه سلامة لعمود الـ PTO.
--   * خمسة أسئلة جديدة بخانات إجابة مستقلة (سؤالان نصيان، ثلاثة رقمية) غير العلم؛ لا تكتمل المهمة إلا بحلها كلها مع اللاب والعلم.
--   * العلم AQ{engine_power} واللاب وأسئلته الثلاثة النظرية كما هي. من أكمل المهمة سابقا تبقى مكتملة له.
-- شروط التنفيذ: بعد 029 و030. آمن للتكرار (لا يضيف الشرح ولا الأسئلة مرتين). لتعديل الأسئلة لاحقا استخدم لوحة الإدارة.

do $$
declare t uuid; v_body text; v_new text; q uuid;
  m_old text := '## 4) دورك في المختبر العملي';
begin
  select id into t from tasks where lab_type = 'engine' order by position, id limit 1;
  if t is null then raise exception 'لا توجد مهمة محرك الجرار: نفّذ 029_engine_mission_rich_brief.sql أولا'; end if;

  select body into v_body from tasks where id = t;
  if position(m_old in coalesce(v_body, '')) > 0 then
    v_new := $n$## 4) دورة المحرك ذي الأربعة أشواط

يعمل محرك الجرار في **دورة متكررة من أربعة أشواط**، والشوط هو حركة واحدة للمكبس من أعلى إلى أسفل أو العكس. هذا ما يحدث في محرك **الديزل**:

| الشوط | ماذا يحدث داخل الأسطوانة؟ | حركة المكبس |
|---|---|---|
| 1. السحب | يدخل **هواء فقط** (بدون وقود) إلى الأسطوانة | لأسفل |
| 2. الانضغاط | يضغط المكبس الهواء بشدة فترتفع حرارته كثيرًا | لأعلى |
| 3. القدرة (الاحتراق) | يُرَشّ **السولار** في الهواء الساخن فيشتعل ويدفع المكبس بقوة | لأسفل |
| 4. العادم | يخرج الغاز المحترق من الأسطوانة | لأعلى |

> **لا توجد شمعة إشعال في الديزل:** يشتعل السولار من **حرارة الهواء المضغوط** نفسها، وهذا ما يميّزه عن محرك البنزين الذي يحتاج إلى شرارة.

> **تذكّر:** المكبس يتحرك أربع حركات في الدورة الكاملة، فيدور **عمود المرفق دورتين كاملتين** خلال الدورة الواحدة.

## 5) الديزل أم البنزين؟

| وجه المقارنة | محرك الديزل (الجرارات) | محرك البنزين |
|---|---|---|
| طريقة الإشعال | حرارة الهواء المضغوط | شرارة من شمعة الإشعال |
| الضغط داخل الأسطوانة | مرتفع جدًا | أقل |
| العزم عند السرعات المنخفضة | كبير | أقل |
| استهلاك الوقود في الأحمال الثقيلة | أقل | أكثر |
| أشهر استخدام | الجرارات والمعدات الثقيلة | السيارات الصغيرة والمعدات الخفيفة |

## 6) قدرة المحرك وعزمه

**العزم (Torque)** هو قوة الالتواء (اللَّفّ) على عمود المحرك، و**القدرة (Power)** هي مقدار الشغل المنجز في الثانية. العلاقة بينهما:

> **القدرة (kW) = 2 × π × السرعة (rpm) × العزم (N·m) ÷ 60000**

**مثال محلول:** محرك يعطي عزمًا قدره 250 N·m عند سرعة 1800 rpm:

1. نضرب: 2 × 3.1416 × 1800 × 250 ≈ 2,827,433
2. نقسم على 60000: القدرة ≈ **47.12 kW**

### خلاصة القسم

كلما زاد **العزم** أو زادت **السرعة** زادت **القدرة**، والجرار يحتاج عزمًا كبيرًا عند السرعات المنخفضة ليجرّ الأحمال الثقيلة.

## 7) رحلة الحركة في الصور

بعد أن يدور عمود المرفق، تمر الحركة بثلاث محطات حتى تصل إلى العجلات:

![محرك جرار Fordson](/labs/tractor-engine.jpg "1) المحرك (Flickr، CC BY)")
![قرص القابض](/labs/tractor-clutch.jpg "2) القابض (ويكيميديا، CC BY-SA)")
![ناقل الحركة في جرار Farmall](/labs/tractor-gearbox.jpg "3) ناقل الحركة (ويكيميديا، CC BY-SA)")

> **سلامة:** لا تقترب من عمود الـ PTO وهو يدور، ولا تنزع غطاءه الواقي أبدًا، وأوقف المحرك قبل تنظيف أو فك أي آلة موصولة به.

## 8) دورك في المختبر العملي$n$;
    v_body := replace(v_body, m_old, v_new) || E'\n- بعد ذلك أجب عن **الأسئلة الخمسة** أسفل الشرح؛ تكتمل المهمة عند حلها كلها مع التحدي العملي والعلم.';
    update tasks set body = v_body where id = t;
  end if;

  if not exists(select 1 from task_questions where task_id = t) then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
      values (t, 1, 'كم عدد الأشواط في دورة المحرك الواحدة التي درسناها؟', 'راجع جدول الأشواط في القسم 4.', 'اكتب رقمًا', 'number') returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, '4', 0);

    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
      values (t, 2, 'في محرك الديزل، ما الذي يدخل إلى الأسطوانة وحده في شوط السحب؟ (كلمة واحدة)', 'ليس الوقود في هذا الشوط.', 'كلمة واحدة', 'text') returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, 'هواء|الهواء|هواء فقط|الهواء فقط|air', null);

    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
      values (t, 3, 'كم دورة كاملة يدورها عمود المرفق خلال الدورة الواحدة ذات الأشواط الأربعة؟', 'المكبس يتحرك أربع حركات، وكل دورة للعمود تساوي حركتين للمكبس.', 'اكتب رقمًا', 'number') returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, '2', 0);

    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
      values (t, 4, 'ما اسم الشوط الذي يُرَشّ فيه السولار فيشتعل ويدفع المكبس بقوة لأسفل؟', 'اسمه يدل على أنه الشوط الذي يعطي المحرك قدرته.', 'اسم الشوط', 'text') returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, 'القدرة|شوط القدرة|الاحتراق|شوط الاحتراق|الشغل|شوط الشغل|power', null);

    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
      values (t, 5, E'محرك جرار يعطي عزمًا قدره **300 N·m** عند سرعة **2000 rpm**. احسب قدرته بالكيلوواط (kW) بالمعادلة في القسم 6.\n\nاكتب الناتج بمنزلتين عشريتين.', 'القدرة = 2 × π × 2000 × 300 ÷ 60000', 'kW', 'number') returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, '62.83', 0.3);
  end if;
end $$;

-- <<< END 031_engine_mission_questions.sql <<<

-- >>> BEGIN 032_conclusion_mission.sql >>>
-- 032: المهمة الثالثة في غرفة «هندسة القوى والآلات»: الخاتمة (ملخص المهمتين + «هذه مجرد البداية»).
--   * نوع سؤال جديد 'ack' (بدون إجابة، على طريقة TryHackMe «No answer needed»): خانة بلا كتابة وزر إرسال فقط.
--     عند الضغط تُحسب الإجابة صحيحة تلقائيا وتظهر الخانة باهتة مع «إجابة صحيحة».
--   * المهمة: 5 نقاط XP، شرح فقط (بدون علم أو لاب)، وسؤال واحد من نوع ack.
-- شروط التنفيذ: بعد 031. آمن للتنفيذ أكثر من مرة.

-- 1) السماح بنوع السؤال الجديد
alter table task_questions drop constraint if exists task_questions_kind_check;
alter table task_questions add constraint task_questions_kind_check check (kind in ('text', 'number', 'flag', 'ack'));

-- 2) submit_question: نفس تعريف 030 مع فرع 'ack' (لا يحتاج صف إجابة سرية)
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; res jsonb;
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

-- 3) مهمة الخاتمة
do $$
declare r uuid; t uuid; q uuid; v_body text;
  v_title text := 'الخاتمة: هذه مجرد البداية';
  room_slug text := 'agri-eng-power-machinery';
begin
  select id into r from rooms where slug = room_slug;
  if r is null then
    select rm.id into r from rooms rm join paths p on p.id = rm.path_id
      where p.name_ar like '%قوى%' or p.name_ar like '%آلات%' or p.name_ar like '%الات%'
      order by rm.position, rm.id limit 1;
  end if;
  if r is null then raise exception 'لم يتم تحديد غرفة هندسة القوى والآلات: اكتب room_slug أعلى الملف'; end if;

  v_body := $b$## ماذا أنجزت في هذه الغرفة؟

أنهيت مهمتين تكشفان كيف تتحول **طاقة الوقود** إلى **حركة** تجرّ بها الجرارات والآلات الزراعية أحمالها:

| المهمة | ماذا تعلمت؟ |
|---|---|
| **1) رحلة القوة داخل الجرار** | القوة تبدأ من **المحرك** لا من العجلات، وتمر بالترتيب: المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات المحركة. والقابض يوصل القوة ويفصلها. |
| **2) ما يحدث داخل محرك الجرار** | دورة **الأربعة أشواط** (سحب، انضغاط، قدرة، عادم)، والفرق بين **الديزل** والبنزين، والعلاقة بين **العزم** و**السرعة** و**القدرة**. |

## هذه مجرد البداية

ما تعلمته هنا هو الأساس فقط؛ ما زال أمامك الكثير لتتعلمه وتستكشفه في عالم القوى والآلات الزراعية، مثل: أنواع المحركات وأنظمة الوقود، وصيانة الجرار والآلات الموصولة به، وكفاءة استهلاك الوقود، والآلات التي تعمل بعمود الـ PTO، والتقنيات الحديثة كالجرارات الذكية والتحكم الدقيق.

> **نصيحة:** كل ما تعلمته يصبح أرسخ حين تطبّقه على جرار حقيقي. اسأل مهندسًا أو ميكانيكيًا، وجرّب أن تتتبع رحلة القوة بنفسك، وواصل رحلتك مع بقية غرف المسار.

اضغط **إرسال** في الأسفل لتؤكد أنك أنهيت الرحلة.$b$;

  select id into t from tasks where room_id = r and title = v_title limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, coalesce((select max(position) from tasks where room_id = r), 0) + 1, v_title, v_body, 'question', 5, false)
    returning id into t;
  else
    update tasks set body = v_body, points = 5, main_answer = false where id = t;
  end if;

  if not exists(select 1 from task_questions where task_id = t) then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, 'أفهم أن ما تعلمته في مهمتي الجرار والمحرك هو بداية رحلتي، وسأواصل التعلم والاستكشاف!', 'لا إجابة مطلوبة', 'ack')
    returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null);
  end if;
end $$;

-- <<< END 032_conclusion_mission.sql <<<

-- >>> BEGIN 033_engine_lab_remove_theory_questions.sql >>>
-- 033: حذف الأسئلة النظرية الثلاثة من لاب «اكتشف ما يحدث داخل محرك الجرار» (المهمة الثانية في غرفة هندسة القوى والآلات).
--   * يبقى في اللاب: اكتشاف الأجزاء الأربعة + المحاكاة المتحركة + التحدي العملي. المحذوف: أسئلة الوقود وPTO والسؤال الإضافي.
--   * العلم AQ{engine_power} والأسئلة الخمسة أسفل الشرح (من 031) كما هي. من أكمل المهمة سابقا تبقى مكتملة له.
-- شروط التنفيذ: بعد 032. آمن للتنفيذ أكثر من مرة.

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
      -- التحدي العملي + اكتشاف الأجزاء الأربعة (بدون أسئلة نظرية)
      ok := jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        -- يجب اكتشاف كل الأجزاء الأربعة في صورة المحرك المقطوع
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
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

do $$
declare t uuid; v_body text;
begin
  select id into t from tasks where lab_type = 'engine' order by position, id limit 1;
  if t is null then raise exception 'لا توجد مهمة محرك الجرار'; end if;

  -- مفتاح الإجابة: حذف خيارات الأسئلة النظرية وتحديث الشرح
  update task_answers set lab_key = (coalesce(lab_key, '{}'::jsonb) - 'q1_options' - 'q2_options' - 'q3_options')
    || jsonb_build_object('explanation', 'داخل الأسطوانة يتحرك المكبس لأعلى وأسفل (حركة ترددية) مستقبلًا قوة الاحتراق مباشرة، وينقل ذراع التوصيل هذه الحركة إلى عمود المرفق الذي يحوّلها إلى حركة دورانية تدير ناقل الحركة ثم العجلات.')
  where task_id = t;

  -- إعدادات اللاب: حذف نصوص الأسئلة النظرية وخياراتها
  update tasks set
    lab_config = coalesce(lab_config, '{}'::jsonb) - 'q1_prompt' - 'q2_prompt' - 'q3_prompt' - 'q1_options' - 'q2_options' - 'q3_options',
    hint = 'المكبس يتحرك لأعلى وأسفل داخل الأسطوانة، وذراع التوصيل ينقل الحركة إلى العمود الذي يدور.'
  where id = t;

  -- نص المهمة
  select body into v_body from tasks where id = t;
  v_body := replace(v_body, 'أجب عن **التحدي العملي** ثم **الأسئلة النظرية**، وعند نجاحك في كل الخطوات سيظهر لك',
    'أجب عن **التحدي العملي**، وعند نجاحك سيظهر لك');
  update tasks set body = v_body where id = t;
end $$;

-- <<< END 033_engine_lab_remove_theory_questions.sql <<<

-- >>> BEGIN 034_reset_everything.sql >>>
-- 034: توسيع «تصفير الجميع» ليشمل كل شيء: الغرف المحفوظة والمتابعات أيضا (بالإضافة لما في 030).
-- الحسابات والمحتوى (مسارات/موديولات/غرف/مهام/أسئلة) تبقى. نفذه بعد 033، ثم من /admin/reset اضغط التصفير.
create or replace function reset_all_progress() returns jsonb language plpgsql security definer set search_path=public as $$
declare n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int; n_certs int; n_profiles int; n_questions int; n_saved int; n_follows int;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from question_attempts;
  delete from task_main_passes;
  delete from question_completions; get diagnostics n_questions = row_count;
  delete from attempts;          get diagnostics n_attempts = row_count;
  delete from task_completions;  get diagnostics n_completions = row_count;
  delete from room_joins;        get diagnostics n_joins = row_count;
  delete from score_ledger;      get diagnostics n_ledger = row_count;
  delete from activity_days;     get diagnostics n_activity = row_count;
  delete from user_badges;       get diagnostics n_badges = row_count;
  delete from certificates;      get diagnostics n_certs = row_count;
  delete from saved_rooms;       get diagnostics n_saved = row_count;
  delete from follows;           get diagnostics n_follows = row_count;
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  return jsonb_build_object(
    'learners', n_profiles, 'joins', n_joins, 'completions', n_completions, 'attempts', n_attempts,
    'ledger', n_ledger, 'activity_days', n_activity, 'badges', n_badges, 'certificates', n_certs,
    'questions', n_questions, 'saved_rooms', n_saved, 'follows', n_follows);
end $$;
revoke execute on function reset_all_progress from public, anon;
grant execute on function reset_all_progress to authenticated;

-- <<< END 034_reset_everything.sql <<<
