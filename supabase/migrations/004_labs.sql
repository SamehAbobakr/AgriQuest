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
