-- >>> BEGIN 050_irrigation_card_challenge.sql >>>
-- 050: Irrigation room (agri-eng-water-irrigation) becomes a single-task room.
--   * Task 2 («المزرعة القريبة من الترعة») is removed.
--   * Task 1 keeps its content (the four water sources) but its challenge is replaced by a new practical
--     game: lab type 'watercards' — a timed card game ("مدير مياه المزرعة"), 8 rounds, 20s each, 3 lives.
--   * Per-round feedback comes from submit_lab ({check:{round,pick}}) so the answer key stays secret.
--   * Flag: AQ{water_source_rush}, plus one text question taken from the task content.
-- Safe to run more than once. Run after 049.

-- 1) Allow the new lab type.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory','watercards'));

-- 2) submit_lab: add the 'watercards' branches while keeping every previous branch.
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

revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- 3) Rebuild task 1, delete task 2, add the content question.
do $$
declare
  r uuid; t1 uuid; q uuid; u record; rp int;
  v_flag text := 'AQ{water_source_rush}';
  v_title text := 'التحدي العملي: مدير مياه المزرعة';
  v_old_titles text[] := array['التحدي الأول: صورة البئر', 'التحدي الأول: اكتشف مصادر المياه', 'التحدي العملي: مدير مياه المزرعة'];
  v_old2 text := 'التحدي الثاني: المزرعة القريبة من الترعة';
  v_qprompt text := 'ما الوسيلة التي تُرفع بها المياه الجوفية من البئر إلى الحقل؟';
  v_hint text := 'اقرأ فقرة «المياه الجوفية» أعلاه: ما الذي يرفع الماء من البئر؟ وفي الجولات التي لا تعرف إجابتها، اقرأ الشرح بعد كل اختيار.';
  v_desc text := 'وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. استكشف مصادر المياه: السطحية، الجوفية، الأمطار، والمخزنة، ثم أنجز التحدي العملي «مدير مياه المزرعة» لتختار المصدر المناسب لكل موقف قبل أن ينتهي الوقت.';
  v_cfg jsonb;
  v_key jsonb;
  v_body text;
  room_slug text := 'agri-eng-water-irrigation';
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'غرفة الري (agri-eng-water-irrigation) غير موجودة: نفّذ 050 بعد 049';
  end if;

  v_body := $body$## من أين تأتي المياه؟ 💧

وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. لكن قبل تشغيل أي نظام ري، عليك معرفة مصادر المياه المتاحة وكيف يمكن الاستفادة منها.

الماء لا يأتي من مصدر واحد فقط. هناك أربع طرق رئيسية، وكل نوع له استفادته وقيوده:

### 1) المياه السطحية

![قناة ري بين حقول الأرز في بنغلاديش — صورة: MIR ABU KALAM، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-canal-bangladesh.jpg)

الأنهار والترع والمصارف والمستقعات والبحيرات: هذه مياه سطحية. يمكن استخدام مياه الترعة أو النهر في الري إذا كانت متوفرة ومسموح بها. في الأنظمة الحديثة يُنقل الماء عبر قنوات أو أنابيب، ويُوزّع على الحقول بالغسل أو التنقيط أو الرش. الميزة: الوصول الأسهل والكمية الأكبر عادةً. التحدي: التبخر والتسرب في القنوات وتنافس الاستخدامات.

### 2) المياه الجوفية

![طلمبة بئر عميق في مزرعة — صورة: ABHIJEET، CC BY-SA 3.0، ويكيميديا كومنز](/labs/water-bore-well-pump.jpg)

المياه الجوفية موجودة في الطبقات المسامية (الصخور الناعمة المفصولة بالفراغات) تحت الأرض، ونحصل عليها من الآبار. يتم رفعها بطلمبة أو مضخة، ثم تُوزّع على الحقل. الميزة: توفر مستمر غالبًا حتى في فترات الجفاف، ويمكن أن تكون قريبة من الحقل. التحدي: الاستخدام المفرط يخفض مستوى الماء ويزيد خطر شح المياه والملوحة، ويشترط فحص الجودة وصيانة البئر.

### 3) مياه الأمطار

![خزان جمع مياه الأمطار التقليدي في Rajasthan، الهند — صورة: Spiritualfade، ملكية عامة، ويكيميديا كومنز](/labs/water-rain-tank-rajasthan.jpg)

يمكن جمع مياه الأمطار من أسطح المباني أو من سطح الأرض، وتخزينها في خزانات أو بحيرات أو أحواض. تُستخدم في ري المحاصيل ذات الاحتياج المائي المنخفض أو كماء مساعد، وقد تُجمع مع مصادر أخرى أو تُنقّى حسب الجودة. الميزة: مصدر محلي ومجاني نسبيًا يقلل الاعتماد على المياه القريبة. التحدي: يعتمد على هطول الأمطار، ويحتاج جمعًا وتخزينًا وتنظيفًا وحماية من التبخر والطلوخ.

### 4) المياه المخزنة

![بحيرة/خزان لمشروع سابورماتي للري في Rajasthan — صورة: Deccantrap، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-sabarmati-reservoir.jpg)

الخزانات والبحيرات الصناعية والمستقعات تحفظ الماء من موسم إلى آخر، أو من عام إلى آخر. قد تُملأ من نهر أو جدول أو أمطار، ثم تُستخدم في الجفاف. الميزة: تخزين أكبر واستقرار في التوفير. التحدي: التبخر والتسرب والرواسب، وتكلفة البناء والصيانة، وتأثيرات على الموائل والبيئة المائية.

> **هل تعلم؟**
> تعتمد الزراعة المروية عالميًا على مصدرين رئيسيين للمياه: المياه السطحية، مثل الأنهار والترع، والمياه الجوفية التي يتم استخراجها من الآبار.
>
> ووفقًا لتقرير FAO، توفر المياه السطحية نحو 62% والمياه الجوفية نحو 38% من المساحة المجهزة للري في البيانات الواردة بالتقرير.
>
> ومع انتشار الطلمبات التي تعمل بالطاقة الشمسية، أصبح ضخ المياه الجوفية أقل تكلفة في بعض المناطق، وهو ما قد يزيد خطر الاستنزاف إذا لم تتم مراقبة كميات المياه المسحوبة.

## التحدي العملي: مدير مياه المزرعة ⏱️

الآن دورك. في المختبر ستدير مزرعة تحت الضغط: كل جولة تعرض عليك **موقفًا ميدانيًا** أو **وصفًا لمصدر مياه** (ميزته وتحدياته)، وعليك أن تختار بطاقة المصدر المناسب قبل أن ينتهي الوقت.

- ثماني جولات، ولكل جولة **20 ثانية**.
- معك **3 قلوب**: كل إجابة خاطئة أو انتهاء للوقت يخسّرك قلبًا، وإذا انتهت القلوب أعد التحدي من البداية.
- بعد كل اختيار يظهر لك لماذا كانت الإجابة صحيحة أو خاطئة، فاستفد منه في الجولات التالية.
- عند إنهاء كل الجولات اضغط «تحقق من الإجابة» داخل المختبر ليظهر لك **العلم**، ثم اكتبه في خانة الإجابة وأجب عن السؤال الأخير.

> **نصيحة:** راجع الأنواع الأربعة أعلاه قبل البدء: السطحية، الجوفية، الأمطار، والمخزنة، وانتبه لميزة كل نوع وتحديه.$body$;

  v_cfg := $cfg${
  "flag": true,
  "seconds": 20,
  "lives": 3,
  "sources": [
    {
      "id": "surface",
      "name": "المياه السطحية",
      "en": "Surface"
    },
    {
      "id": "ground",
      "name": "المياه الجوفية",
      "en": "Ground"
    },
    {
      "id": "rain",
      "name": "مياه الأمطار",
      "en": "Rain"
    },
    {
      "id": "stored",
      "name": "المياه المخزنة",
      "en": "Stored"
    }
  ],
  "rounds": [
    {
      "id": "r1",
      "tag": "موقف ميداني",
      "text": "مزرعتك تقع على ضفة ترعة، والماء متوفر أمامك طوال العام. من أين ستأخذ مياه الري؟"
    },
    {
      "id": "r2",
      "tag": "موقف ميداني",
      "text": "أرضك بعيدة عن أي ترعة أو نهر، وتحتها طبقة مياه يمكن الوصول إليها بحفر بئر وتركيب طلمبة. ما المصدر الذي ستجهّزه؟"
    },
    {
      "id": "r3",
      "tag": "موقف ميداني",
      "text": "جاء موسم الأمطار، ولديك صوبة ذات سقف كبير، وتريد جمع الماء من السقف لري محصول يحتاج كمية قليلة من الماء. ما المصدر؟"
    },
    {
      "id": "r4",
      "tag": "موقف ميداني",
      "text": "جاء الصيف وانخفض الماء حولك، لكن لديك خزانًا كبيرًا امتلأ في الشتاء. من أي مصدر سترويّ الآن؟"
    },
    {
      "id": "r5",
      "tag": "من أنا؟",
      "text": "ميزتي: متوفرة باستمرار حتى في فترات الجفاف. تحدّيي: الإفراط في السحب يخفض مستوى الماء ويزيد خطر شح المياه والملوحة."
    },
    {
      "id": "r6",
      "tag": "من أنا؟",
      "text": "ميزتي: الوصول الأسهل والكمية الأكبر عادةً. تحدّيي: التبخر والتسرب في القنوات وتنافس الاستخدامات."
    },
    {
      "id": "r7",
      "tag": "من أنا؟",
      "text": "ميزتي: مصدر محلي ومجاني نسبيًا. تحدّيي: أعتمد على هطول الأمطار، وأحتاج جمعًا وتخزينًا وتنظيفًا وحماية من التبخر."
    },
    {
      "id": "r8",
      "tag": "من أنا؟",
      "text": "ميزتي: أحفظ الماء من موسم إلى آخر لأُستخدم وقت الجفاف. تحدّياتي: التبخر والتسرب والرواسب، وتكلفة البناء والصيانة."
    }
  ]
}$cfg$::jsonb;

  v_key := $key${
  "max_mistakes": 2,
  "rounds": {
    "r1": {
      "answer": "surface",
      "why": "الترعة مصدر سطحي: الماء متاح في مكانه ويُوزَّع عبر القناة إلى الحقل، فلا حاجة لبئر ولا لجمع أمطار."
    },
    "r2": {
      "answer": "ground",
      "why": "المياه الجوفية موجودة في الطبقات المسامية تحت الأرض، وتُرفع من البئر بطلمبة أو مضخة."
    },
    "r3": {
      "answer": "rain",
      "why": "مياه الأمطار تُجمع من الأسطح أو سطح الأرض وتُخزَّن في خزانات، وتناسب المحاصيل قليلة الاحتياج للماء."
    },
    "r4": {
      "answer": "stored",
      "why": "المياه المخزنة في الخزانات والبحيرات الصناعية تحفظ الماء من موسم إلى آخر لتُستخدم وقت الجفاف."
    },
    "r5": {
      "answer": "ground",
      "why": "هذه صفة المياه الجوفية: توفر مستمر غالبًا، لكن الاستخدام المفرط يخفض المنسوب ويحتاج فحص الجودة وصيانة البئر."
    },
    "r6": {
      "answer": "surface",
      "why": "هذه صفة المياه السطحية (أنهار وترع ومصارف وبحيرات): كميتها كبيرة، لكن القنوات تفقد جزءًا منها بالتبخر والتسرب."
    },
    "r7": {
      "answer": "rain",
      "why": "هذه صفة مياه الأمطار: محلية ورخيصة، لكنها تعتمد على الهطول وتحتاج جمعًا وتخزينًا وتنظيفًا."
    },
    "r8": {
      "answer": "stored",
      "why": "هذه صفة المياه المخزنة (خزانات وبحيرات صناعية): استقرار في التوفير، مقابل تكلفة وفاقد بالتبخر والتسرب."
    }
  },
  "explanation": "المياه السطحية (ترع وأنهار): وصول أسهل وكمية أكبر. الجوفية (بئر وطلمبة): متوفرة في الجفاف لكن الإفراط يخفض المنسوب. الأمطار: محلية ومجانية لكنها موسمية وتحتاج جمعًا. المخزنة: تحفظ الماء من موسم لآخر مقابل تكلفة وفاقد بالتبخر والتسرب."
}$key$::jsonb;

  select id into t1 from tasks where room_id = r and title = any(v_old_titles) order by position, id limit 1;
  if t1 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title, v_body, 'lab', 20, v_hint, 'watercards', v_cfg)
    returning id into t1;
  else
    update tasks set position = 1, title = v_title, body = v_body, kind = 'lab', points = 20,
      hint = v_hint, lab_type = 'watercards', lab_config = v_cfg
    where id = t1;
  end if;

  insert into task_answers(task_id, answer, lab_key) values (t1, v_flag, v_key)
  on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;

  -- Task 2 is removed (answers, attempts, completions and questions cascade; score_ledger keeps its rows).
  delete from tasks where room_id = r and id <> t1 and title = v_old2;

  update rooms set description = v_desc, updated_at = now() where id = r;

  -- Learners who had finished the old task 1 but not the old task 2 now have every task done:
  -- close the room for them once and award the completion points once.
  select completion_points into rp from rooms where id = r;
  for u in
    select j.user_id from room_joins j
     where j.room_id = r and j.completed_at is null
       and exists(select 1 from task_completions c where c.user_id = j.user_id and c.task_id = t1)
  loop
    update room_joins set completed_at = now() where user_id = u.user_id and room_id = r and completed_at is null;
    if not exists(select 1 from score_ledger where user_id = u.user_id and room_id = r and reason = 'room_complete') then
      insert into score_ledger(user_id, room_id, reason, points) values (u.user_id, r, 'room_complete', rp);
      update profiles set xp = xp + rp where id = u.user_id;
    end if;
  end loop;

  -- One question from the task content (the flag itself is asked by the lab's own answer box).
  if not exists (select 1 from task_questions where task_id = t1 and prompt = v_qprompt) then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
    values (t1, 1, v_qprompt, 'ابحث في فقرة المياه الجوفية عن الأداة التي تُرفع بها المياه.', 'اكتب الإجابة', 'text')
    returning id into q;
    insert into task_question_answers(question_id, answer) values (q, 'طلمبة|مضخة|الطلمبة|المضخة|بطلمبة|بمضخة|بالطلمبة|بالمضخة|طلمبة أو مضخة|طلمبة او مضخة|مضخة أو طلمبة|مضخة او طلمبة|طلمبة مياه|مضخة مياه');
  end if;
end $$;

-- <<< END 050_irrigation_card_challenge.sql <<<
