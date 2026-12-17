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
