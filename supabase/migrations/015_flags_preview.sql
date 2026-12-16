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
