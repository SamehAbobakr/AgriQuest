-- مهمة «اكتشف ما يحدث داخل محرك الجرار»: المهمة الثانية في غرفة «هندسة القوى والآلات» (بدون أي تعديل على المهمة الأولى).
-- لاب جديد lab_type = 'engine': قسمان تعليميان بصور حقيقية + سؤال لكل قسم + لاب عملي (نقاط على صورة محرك مقطوع)
-- + محاكاة متحركة لحركة المكبس + تحدٍ عملي. العلم: AQ{engine_power}.
-- آمن للتنفيذ أكثر من مرة.

-- 1) تطبيع النص العربي (نفس التعريف المستخدم في لاب الجرار، مكرر هنا ليعمل الملف بشكل مستقل)
create or replace function _norm_ar(p text) returns text language sql immutable as $$
  select translate(regexp_replace(coalesce(p, ''), '[[:space:]ً-ٰـ]', '', 'g'), 'أإآٱىة', 'اااايه')
$$;

-- 2) السماح بنوع اللاب الجديد 'engine' في قيد tasks.lab_type مع الحفاظ على 'tractor' وباقي الأنواع
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine'));

-- 3) submit_lab: نفس التعريف الحالي مع إضافة حالة 'engine' فقط (كل الحالات القديمة كما هي)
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
      -- سؤال القسم 1 + سؤال القسم 2 + التحدي العملي: لكل سؤال إجابة صحيحة واحدة فقط في المفتاح
      ok := jsonb_typeof(k->'q1_options') = 'object' and jsonb_typeof(k->'q2_options') = 'object' and jsonb_typeof(k->'challenge_options') = 'object'
        and exists(select 1 from jsonb_each(k->'q1_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q1_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q1_options') e where e.key = p_response->>'q1' and e.value->>'correct' = 'true'), '{}')
        and exists(select 1 from jsonb_each(k->'q2_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q2_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'q2_options') e where e.key = p_response->>'q2' and e.value->>'correct' = 'true'), '{}')
        and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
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

-- 4) إضافة المهمة الثانية (ترتيب 2) في غرفة «هندسة القوى والآلات» — المهمة الأولى (ترتيب 1) لا تُلمس
do $$
declare r uuid; t uuid; v_flag text := 'AQ{engine_power}'; v_key jsonb; v_cfg jsonb; v_body text;
  v_title text := 'اكتشف ما يحدث داخل محرك الجرار';
  v_hint text := 'المكبس يتحرك لأعلى وأسفل داخل الأسطوانة، وذراع التوصيل ينقل الحركة إلى العمود الذي يدور. وتذكّر: PTO = مأخذ قدرة خلفي، ووقود الجرارات الأشهر هو السولار.';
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

  v_body := $b$اكتشف ما يحدث داخل محرك الجرار — Inside the Tractor Engine (5–8 دقائق)

كيف يتحول وقود مثل السولار إلى قوة تحرك جرارًا كاملًا؟ في هذه المهمة قسمان قصيران بصور حقيقية، ثم لاب عملي داخل محرك جرار:

1) من الوقود إلى الحركة: كيف يحوّل محرك الديزل احتراق الوقود إلى حركة ميكانيكية تصل إلى العجلات؟ + سؤال سريع.
2) هل كل قوة المحرك تذهب إلى العجلات؟ تعرّف على عمود الإدارة الخلفي (PTO) + سؤال سريع.
3) اللاب العملي: على صورة حقيقية لمحرك ديزل مقطوع، اضغط على النقاط واكتشف: المكبس، الأسطوانة، ذراع التوصيل، وعمود المرفق (صورة مقربة واسم عربي وإنجليزي ووظيفة مبسطة لكل جزء).
4) شاهد المحاكاة المتحركة: المكبس يتحرك لأعلى وأسفل (حركة ترددية) وذراع التوصيل ينقل الحركة إلى عمود المرفق فيدور (حركة دورانية).
5) أجب عن التحدي العملي: أي جزء يحوّل الحركة الترددية إلى حركة دورانية؟ عند نجاحك في كل الخطوات يظهر لك العلم، اكتبه في خانة الإجابة بالأسفل لإتمام المهمة.$b$;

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
    "challenge_options":{"piston":{"correct":false},"cylinder":{"correct":false},"rod":{"correct":false},"crankshaft":{"correct":true}},
    "parts":["piston","cylinder","rod","crankshaft"],
    "explanation":"الوقود الغالب في محركات الجرارات الزراعية هو السولار (الديزل)؛ لأن محرك الديزل يعطي عزمًا كبيرًا ويستهلك وقودًا أقل عند الأحمال الثقيلة. ووظيفة عمود الإدارة الخلفي (PTO) هي نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية مثل الرشاشات والمحشات وآلات الفرم، وليس زيادة السرعة أو التبريد أو التوجيه. وداخل المحرك يتحرك المكبس لأعلى وأسفل (حركة ترددية) داخل الأسطوانة، وينقل ذراع التوصيل هذه الحركة إلى عمود المرفق الذي يحوّلها إلى حركة دورانية تدير ناقل الحركة ثم العجلات."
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
