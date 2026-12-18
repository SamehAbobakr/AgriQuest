-- >>> BEGIN 042_juice_factory_tour.sql >>>
-- 042: Task 2 in the food-processing room — interactive juice factory tour.
--   * New lab type 'factory': Explore (factory map + mini challenge), Trace (stage order), Fault Quiz.
--   * Task «جولة داخل مصنع العصائر» at position 2, right after «شحنة تحت الفحص».
--   * Flag: AQ{juice_factory_tour}
-- Safe to run more than once. Run after 041.

-- 1) Allow the new lab type.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory'));

-- 2) submit_lab: add the 'factory' branch while keeping every previous branch.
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

revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- 3) Create/update Task 2 in the food-processing room, with one extra question among the task questions.
do $$
declare
  r uuid; t uuid; q uuid;
  v_flag text := 'AQ{juice_factory_tour}';
  v_key jsonb;
  v_cfg jsonb;
  v_body text;
  v_hint text;
  v_title text := 'جولة داخل مصنع العصائر';
  v_qprompt text := 'بعد أن قُبل 720 كغ من المانجو في مهمة «شحنة تحت الفحص»، إذا فقد التقشير ونزع النواة 30% من وزن المانجو المقبول، فكم كيلوجرامًا يصل إلى مرحلة استخلاص اللب؟';
  room_slug text := 'agri-eng-food-processing';
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 042 بعد التأكد من وجود الغرفة';
  end if;

  v_hint := 'أكمل الأنماط الثلاثة في المختبر: استكشف المحطات الخمس وأتقن تحدّيها المصغّر، رتّب مراحل الإنتاج في «تتبّع»، وشخّص الأعطال الأربعة في «اختبر نفسك»، ثم سيظهر لك العلم.';

  v_body := $body$## من الشحنة إلى العبوة

في المهمة السابقة فحصت شحنة المانجو وقررت أن **720 كغ** منها صالحة للتصنيع. اليوم ستنتقل خطوة إلى الأمام: تدخل إلى مصنع العصير لتتابع رحلة هذه الكمية عبر خمس محطات حتى تصبح عبوات عصير جاهزة.

![محطة معالجة مانجو ضمن سلسلة قيمة المانجو في مالي — الصورة: USAID in Africa، ملكية عامة، ويكيميديا كومنز](/labs/factory-hero.jpg)

## 1) خريطة المصنع: خمس محطات على خط واحد

| المحطة | الاسم بالإنجليزية | الوظيفة الأساسية | ماذا يحدث لو أُهملت؟ |
|---|---|---|---|
| الغسيل والتنظيف | Washing & Cleaning | غسل الثمار وإزالة الأتربة والطين والميكروبات السطحية | أتربة وحصى يتلفان الشفرات وتزداد الحمولة الميكروبية |
| التقشير ونزع النواة | Peeling & Pitting | إزالة القشر والنواة للحصول على لب صافٍ | طعم مرّ وجزيئات خشنة في العصير |
| استخلاص اللب | Pulp Extraction | هرس اللب وعصره لفصله عن الألياف | إنتاجية أقل وقوام غير مناسب |
| المعالجة الحرارية | Thermal Processing | بسترة (تسخين ثم تبريد سريع) لقتل الميكروبات وتثبيط الإنزيمات | فساد سريع وانتفاخ العبوات |
| التعبئة والتغليف | Filling & Packaging | تعبئة محكمة ونظيفة في عبوات | تلوث ثانوي أو تسرب أو أوزان ناقصة |

## 2) لماذا هذا الترتيب مهم؟

- لا يصح تقشير ثمار غير مغسولة: الأتربة والحصى تُتلف الشفرات وتلوّث اللب.
- لا يمكن استخلاص العصير قبل إزالة القشر والنواة، وإلا انتقل الطعم المر والألياف إلى المنتج.
- البسترة تأتي **بعد** الاستخلاص: لا فائدة من تعقيم عصير ثم تلويثه في خطوات لاحقة.
- التعبئة هي آخر خط دفاع: عبوة غير محكمة أو بيئة غير نظيفة تعيد التلوث إلى منتج سليم.

> **ملاحظة:** المعالجة الحرارية لا «تطبخ» العصير فقط، بل تقتل الميكروبات الممرضة وتُثبّط الإنزيمات المسؤولة عن تغيّر اللون والطعم، ثم يُبرَّد العصير سريعًا للحفاظ على النكهة.

## 3) مهمتك العملية: جولة تفاعلية داخل المصنع

انتقل إلى المختبر العملي وجرّب الأنماط الثلاثة:

1. **استكشف:** اضغط على محطات خريطة المصنع، واكتشف صورة المعدة واسمها ووظيفتها، وأجب عن التحدي المصغّر لكل محطة.
2. **تتبّع:** رتّب المحطات الخمس حسب مسار حبة المانجو من الاستلام إلى العبوة.
3. **اختبر نفسك:** تظهر أعطال أو أعراض في محطة ما، فحدّد المعدة أو المرحلة المسؤولة.

بعد إكمال الجولة كاملة يظهر لك **العلم (Flag)**، اكتبه في خانة الإجابة، ثم أجب عن السؤال الموجود أسفل المهمة.

![عبوات عصير مانجو طازجة — الصورة: Nikitha Jotheswari، رخصة CC BY-SA 4.0، ويكيميديا كومنز](/labs/factory-juice.jpg)$body$;

  v_cfg := $cfg${
    "flag": true,
    "intro": "جولة داخل مصنع العصائر: خمس محطات على خط الإنتاج، استكشف المعدات الحقيقية، تتبّع مسار المانجو، ثم شخّص الأعطال.",
    "stations": [
      {
        "id": "washing",
        "name": "منطقة الغسيل والتنظيف",
        "en": "Washing & Cleaning",
        "image_url": "/labs/factory-washing.jpg",
        "short": "غسل الثمار بالماء لإزالة الأتربة والطين والميكروبات السطحية",
        "info": "خط غسيل بالماء والفراشي الدوارة يزيل الأتربة والطين وبقايا المبيدات السطحية والميكروبات العالقة بالقشر. تنظيف الثمار هنا يحمي المعدات التالية من التآكل ويقلل الحمل الميكروبي قبل التقشير."
      },
      {
        "id": "peeling",
        "name": "منطقة التقشير ونزع النواة",
        "en": "Peeling & Pitting",
        "image_url": "/labs/factory-peeling.jpg",
        "short": "إزالة القشر والنواة للحصول على لُب المانجو الصافي",
        "info": "تُزال القشرة الخارجية وتُستخرج النواة الصلبة من قلب الثمرة، فلا يصل إلى العصير طعم مرّ أو ألياف خشنة. في المصانع الكبيرة تتم هذه الخطوة بآلات تقشير وتقطيع دوارة، وهنا تظهر الصورة يدويًا لمبدأ العمل نفسه."
      },
      {
        "id": "extraction",
        "name": "منطقة استخلاص اللب",
        "en": "Pulp Extraction",
        "image_url": "/labs/factory-extraction.jpg",
        "short": "هرس وعصر لُب المانجو لفصل العصير واللب عن الألياف الخشنة",
        "info": "آلة استخلاص (عصّارة) تضغط لُب المانجو وتفصله عن الألياف والبقايا الصلبة، فيخرج عصير أو لب خام ناعم جاهز للمعالجة. كفاءة الاستخلاص تحدد كمية المنتج النهائي وجودة قوامه."
      },
      {
        "id": "thermal",
        "name": "منطقة المعالجة الحرارية",
        "en": "Thermal Processing (Pasteurization)",
        "image_url": "/labs/factory-thermal.jpg",
        "short": "تسخين العصير لدرجة حرارة محددة ثم تبريده لقتل الميكروبات وتثبيط الإنزيمات",
        "info": "مبادل حراري/سخّان صناعي يرفع حرارة العصير لدرجة وزمن محددين (البسترة) لقتل الميكروبات الممرضة وتثبيط الإنزيمات التي تغيّر اللون والطعم، ثم يُبرَّد بسرعة. هذه الخطوة هي خط الدفاع الأهم ضد فساد العصير."
      },
      {
        "id": "packaging",
        "name": "منطقة التعبئة والتغليف",
        "en": "Filling & Packaging",
        "image_url": "/labs/factory-packaging.png",
        "fit": "contain",
        "short": "تعبئة العصير في عبوات نظيفة محكمة وإغلاقها دون تلامس مع الهواء",
        "info": "خط تعبئة آلي يملأ العبوات بالعصير المعالج ويغلقها بإحكام في بيئة نظيفة، ثم يمررها على سير للتغليف والتاريخ. التعبئة السيئة تعني تلوثًا ثانويًا أو تسربًا يفسد كل ما سبق."
      }
    ],
    "faults": [
      { "id": "f1", "text": "لاحظ مشغّل خط التقشير أن الأتربة والحصى الصغير وصلت مع الثمار إلى الشفرات وتسببت في تآكلها السريع. أي محطة لم تؤدِّ وظيفتها؟" },
      { "id": "f2", "text": "ظهر في العصير طعم مرّ وجزيئات قشر ونوى صغيرة بعد الاستخلاص. أي محطة يجب أن تُراجع أولًا؟" },
      { "id": "f3", "text": "بعد أسبوع من التخزين انتفخت عبوات محكمة الغلق وتغيّر طعم العصير، رغم أن العبوات لم تتسرب. أي مرحلة لم تحقق الحرارة والزمن المطلوبين؟" },
      { "id": "f4", "text": "عبوات كثيرة تخرج بأوزان ناقصة وبها هواء وغطاء غير محكم، مع أن جودة العصير قبل التعبئة كانت ممتازة. أين الخلل؟" }
    ]
  }$cfg$::jsonb;

  v_key := $key${
    "stations": {
      "washing": { "step": 1 },
      "peeling": { "step": 2 },
      "extraction": { "step": 3 },
      "thermal": { "step": 4 },
      "packaging": { "step": 5 }
    },
    "faults": {
      "f1": { "station": "washing" },
      "f2": { "station": "peeling" },
      "f3": { "station": "thermal" },
      "f4": { "station": "packaging" }
    },
    "explanation": "الترتيب الصحيح: الغسيل والتنظيف (1) ← التقشير ونزع النواة (2) ← استخلاص اللب (3) ← المعالجة الحرارية/البسترة (4) ← التعبئة والتغليف (5). الأعطال: الأتربة والحصى في الشفرات سببها الغسيل (f1)، والطعم المر وجزيئات القشر سببها التقشير ونزع النواة (f2)، وانتفاخ العبوات المحكمة سببه فشل البسترة الحرارية (f3)، والأوزان الناقصة والهواء سببها التعبئة والتغليف (f4). والسؤال الحسابي: 720 × 0.70 = 504 كغ."
  }$key$::jsonb;

  select id into t from tasks where room_id = r and title = v_title order by position, id limit 1;
  if t is not null then
    update tasks set
      title = v_title, body = v_body, kind = 'lab', lab_type = 'factory',
      points = greatest(coalesce(points, 0), 25),
      hint = v_hint, lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    update tasks set position = position + 1000 where room_id = r and position >= 2;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 2, v_title, v_body, 'lab', 25, v_hint, 'factory', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;

  if not exists (select 1 from task_questions where task_id = t and prompt = v_qprompt) then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind)
    values (t, 1, v_qprompt, 'اضرب 720 في (1 − 0.30).', 'اكتب الناتج بالكيلوجرام', 'number')
    returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, '504', 1);
  end if;
end $$;

-- <<< END 042_juice_factory_tour.sql <<<
