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
 ('first-join','أول خطوة','انضممت إلى أول غرفة','Footprints','تعلّم','common','rooms_joined',1,1),
 ('first-room','أول غرفة','أكملت أول غرفة','Trophy','تعلّم','common','rooms_completed',1,2),
 ('rooms-5','مثابر','أكملت 5 غرف','Medal','تعلّم','rare','rooms_completed',5,3),
 ('first-flag','صائد الأعلام','حللت أول Flag','Flag','تحدٍّ','common','flags_completed',1,4),
 ('hard-room','تحدي الصعب','أكملت غرفة صعبة أو مجنونة','Mountain','تحدٍّ','epic','hard_rooms_completed',1,5),
 ('first-path','خريج مسار','أكملت مسارًا تعليميًا كاملًا','Map','تعلّم','epic','paths_completed',1,6),
 ('streak-3','ثلاثة أيام','تعلّمت 3 أيام متتالية','Flame','التزام','common','streak_days',3,7),
 ('streak-7','أسبوع كامل','تعلّمت 7 أيام متتالية','Flame','التزام','rare','streak_days',7,8),
 ('streak-30','شهر من الالتزام','تعلّمت 30 يومًا متتاليًا','Flame','التزام','legendary','streak_days',30,9),
 ('days-30','ثلاثون يوم نشاط','30 يوم تعلّم نشط','CalendarCheck','التزام','epic','active_days',30,10),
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
