-- 062: مختبر تجميع الكمبيوتر (المهمة 2 في «التعرف على الكمبيوتر ومكوناته»). بعد 061، وآمن للإعادة.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory','watercards','pathfinder','pcbuild'));

create or replace function submit_lab(p_task uuid, p_response jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; k jsonb; f text; ok boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task and kind = 'lab';
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select answer into f from task_answers where task_id = p_task;
  select lab_key into k from task_answers where task_id = p_task; k := coalesce(k, '{}'::jsonb);
  -- watercards: per-round instant feedback. Checks one pick against the hidden key, records nothing.
  if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then
    return jsonb_build_object(
      'round', p_response->'check'->>'round',
      'round_ok', coalesce((k->'rounds'->(p_response->'check'->>'round')->>'answer') = (p_response->'check'->>'pick'), false),
      'answer', k->'rounds'->(p_response->'check'->>'round')->>'answer',
      'explanation', k->'rounds'->(p_response->'check'->>'round')->>'why');
  end if;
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
    when 'pcbuild' then
      ok := jsonb_typeof(k->'placements') = 'object'
        and coalesce(p_response->'placed' = k->'placements', false)
        and coalesce(array_position(array(select jsonb_array_elements_text(p_response->'order')), 'z1')
                   < array_position(array(select jsonb_array_elements_text(p_response->'order')), 'z2'), false);
    when 'engine' then
      ok := jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
    when 'receiving' then
      ok := jsonb_typeof(k->'groups') = 'object'
        and jsonb_typeof(p_response->'decisions') = 'object'
        and not exists(select 1 from jsonb_each(k->'groups') g
              where not coalesce((g.value->'options'->(p_response->'decisions'->>g.key)->>'correct') = 'true', false))
        and abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric)
              <= coalesce((k->>'tolerance')::numeric, 0);
    when 'factory' then
      ok := jsonb_typeof(t.lab_config->'stations') = 'array'
        and jsonb_array_length(t.lab_config->'stations') > 0
        and jsonb_typeof(t.lab_config->'faults') = 'array'
        and jsonb_array_length(t.lab_config->'faults') > 0
        and jsonb_typeof(k->'stations') = 'object'
        and jsonb_typeof(k->'faults') = 'object'
        and jsonb_typeof(p_response->'visited') = 'array'
        and jsonb_typeof(p_response->'mini') = 'object'
        and jsonb_typeof(p_response->'order') = 'array'
        and jsonb_typeof(p_response->'faults') = 'object'
        -- all stations visited (no missing, no unknown ids)
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'visited') v)
          = (select coalesce(array_agg(st->>'id' order by st->>'id'), '{}') from jsonb_array_elements(t.lab_config->'stations') st)
        -- mini challenge: for every station the chosen function is its own id
        and not exists (select 1 from jsonb_array_elements(t.lab_config->'stations') st
          where (p_response->'mini'->>(st->>'id')) is distinct from (st->>'id'))
        -- trace mode: order matches the hidden steps (every station must have a step)
        and (select count(*) from jsonb_array_elements(t.lab_config->'stations') st
              where k->'stations'->(st->>'id')->>'step' is not null) = jsonb_array_length(t.lab_config->'stations')
        and p_response->'order' = coalesce((
          select jsonb_agg(x.id order by x.step)
          from (
            select st->>'id' as id, (k->'stations'->(st->>'id')->>'step')::numeric as step
            from jsonb_array_elements(t.lab_config->'stations') st
          ) x
        ), '[]'::jsonb)
        -- fault quiz: every fault is attributed to the right station
        and not exists (select 1 from jsonb_array_elements(t.lab_config->'faults') fl
          where (p_response->'faults'->>(fl->>'id')) is distinct from (k->'faults'->(fl->>'id')->>'station'));
    when 'watercards' then
      -- every round answered; first-try mistakes must stay within the allowed lives
      ok := jsonb_typeof(k->'rounds') = 'object'
        and jsonb_typeof(p_response->'firsts') = 'object'
        and exists(select 1 from jsonb_each(k->'rounds'))
        and not exists(select 1 from jsonb_each(k->'rounds') e where (p_response->'firsts'->>e.key) is null)
        and (select count(*) from jsonb_each(k->'rounds') e
              where (p_response->'firsts'->>e.key) is distinct from (e.value->>'answer'))
            <= coalesce((k->>'max_mistakes')::int, 2);
    when 'pathfinder' then
      -- لا توجد إجابة صحيحة أو خاطئة في هذا اللاب (اختبار ميول): يُقبل الإرسال إذا أُجيب كل موقف
      -- باختيار صالح (رقم صحيح من 0 إلى عدد خيارات الموقف - 1) وبنفس عدد المواقف في الإعداد.
      ok := jsonb_typeof(t.lab_config->'questions') = 'array'
        and jsonb_array_length(t.lab_config->'questions') > 0
        and jsonb_typeof(p_response->'answers') = 'array'
        and jsonb_array_length(p_response->'answers') = jsonb_array_length(t.lab_config->'questions')
        and not exists (
          select 1 from jsonb_array_elements(t.lab_config->'questions') with ordinality as q(item, n)
           where jsonb_typeof(p_response->'answers'->((q.n - 1)::int)) is distinct from 'number'
              or (p_response->'answers'->>((q.n - 1)::int))::numeric <> trunc((p_response->'answers'->>((q.n - 1)::int))::numeric)
              or (p_response->'answers'->>((q.n - 1)::int))::numeric < 0
              or (p_response->'answers'->>((q.n - 1)::int))::numeric > jsonb_array_length(q.item->'options') - 1
        );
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
  if ok then
    return _record(uid, t, true)
      || jsonb_build_object('flag', f, 'explanation', k->>'explanation');
  end if;
  return _record(uid, t, false)
    || jsonb_build_object('explanation', null);
end $$;

-- يركّب الاختبار داخل المهمة 2 الموجودة: العنوان والنص والأسئلة والنقاط كما هي.
do $$
declare r uuid; t tasks; n int;
begin
  select id into r from rooms where slug = 'cf-computer-components';
  if r is null then raise exception '062: الغرفة cf-computer-components غير موجودة'; end if;

  -- لو نسخة سابقة من الملف أنشأت مهمة اختبار منفصلة، احذفها وأعد الترتيب
  delete from tasks where room_id = r and lab_type = 'pcbuild' and title = 'اختبار: ركّب الكمبيوتر';
  if found then
    update tasks set position = position - 1 where room_id = r and position > 2;
  end if;

  select count(*) into n from tasks where room_id = r and position = 2;
  if n <> 1 then raise exception '062: المتوقع مهمة واحدة في الترتيب 2، الموجود %', n; end if;
  select * into t from tasks where room_id = r and position = 2;
  if t.kind = 'lab' and t.lab_type <> 'pcbuild' then
    raise exception '062: المهمة 2 فيها مختبر آخر (%)', t.lab_type;
  end if;

  update tasks set kind = 'lab', lab_type = 'pcbuild', lab_config = '{"board": "/labs/pc/board.webp", "zones": [{"id": "z1", "label": "سوكيت المعالج", "x": 54, "y": 32}, {"id": "z2", "label": "فوق المعالج", "x": 54, "y": 11}, {"id": "z3", "label": "فتحات الذاكرة", "x": 83, "y": 27}, {"id": "z4", "label": "فتحة M.2", "x": 73, "y": 72}, {"id": "z5", "label": "فتحة PCIe x16", "x": 34, "y": 62}, {"id": "z6", "label": "موصل الطاقة 24 سنًا", "x": 94, "y": 49}], "parts": [{"id": "gpu", "name": "كارت الشاشة", "en": "GPU", "image": "/labs/pc/gpu.webp"}, {"id": "psu", "name": "كابل مزود الطاقة", "en": "PSU cable"}, {"id": "cpu", "name": "المعالج", "en": "CPU"}, {"id": "ssd", "name": "قرص التخزين", "en": "NVMe SSD"}, {"id": "cooler", "name": "مروحة التبريد", "en": "CPU cooler", "image": "/labs/pc/fan.webp"}, {"id": "ram", "name": "الذاكرة العشوائية", "en": "RAM", "image": "/labs/pc/ram.webp"}]}'::jsonb,
    hint = coalesce(nullif(hint, ''), 'المعالج يُركّب قبل مروحة التبريد.')
  where id = t.id;

  insert into task_answers(task_id, answer, lab_key) values (t.id, '', '{"placements": {"z1": "cpu", "z2": "cooler", "z3": "ram", "z4": "ssd", "z5": "gpu", "z6": "psu"}}'::jsonb)
  on conflict (task_id) do update set lab_key = excluded.lab_key;
end $$;
