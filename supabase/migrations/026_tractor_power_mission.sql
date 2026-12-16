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
