-- >>> BEGIN 038_mango_receiving_mission.sql >>>
-- 038: first manufacturing task — receiving and inspection of a 1000 kg mango shipment.
--   * New lab type 'receiving': four decision groups + the accepted quantity.
--   * Task 1 in the food-processing room (agri-eng-food-processing).
--   * Flag: AQ{mango_receiving_ok}
-- Safe to run more than once. Run after 036/037.
--
-- 1) Allow the new lab type.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving'));

-- 2) submit_lab: add the 'receiving' branch while keeping every previous branch.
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

-- 3) Create/update the task in the food-processing room.
do $$
declare
  r uuid; t uuid;
  v_flag text := 'AQ{mango_receiving_ok}';
  v_key jsonb;
  v_cfg jsonb;
  v_body text;
  v_hint text;
  v_title text := 'شحنة تحت الفحص';
  room_slug text := 'agri-eng-food-processing';
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 038 بعد التأكد من وجود الغرفة';
  end if;

  v_hint := 'اقبل السليمة الناضجة، احجز غير الناضجة لإعادة تقييم النضج، افصل وتفرز التالفة جزئيًا، واستبعد العفن. ثم اجمع الكمية التي تُقبل مباشرة: 600 + 120 = 720 كغ.';

  v_body := $body$## صباح أول يوم في مصنع العصير

أنت مهندس تصنيع جديد، ومسؤوليتك الأولى أن تستلم شحنة مانجو وتفحصها قبل أن تدخل خط الإنتاج. الشحنة **1000 كغ** وصلت إلى المستودع، والمسؤول أرسل نتيجة فحص عينة ممثلة. القرار هنا ليس أكاديميًا: ثمار سيئة قد تفسد الدفتر كله، وثمار غير ناضجة لا تعطي النكهة والقوام المطلوبين.

![صورة حقيقية للمانجو في سوق — مجموعة ثمار سليمة تُستقبل للفحص](/labs/mango-fruits.jpg "مانجو طازج في السوق — الصورة: Bhaskaranaidu، رخصة CC BY-SA 3.0، ويكيميديا كومنز")

## 1) ماذا تفعل قبل التصنيع؟

المصنع لا يتعامل مع كل الثمار كأنها متساوية. تمر الخامات بثلاث عمليات:

1. **الفحص (Inspection):** تتحقق من الحالة — تعفن؟ كدمة؟ تلف؟ هل النضج مناسب؟
2. **الفرز (Sorting):** تفصل الثمار أو الأجزاء حسب حالتها: سليمة، تالفة جزئيًا، فضيحة.
3. **التدريج (Grading):** تُصنّف المجموعات المقبولة إلى درجات جودة حسب النضج والحجم واللون، وفق مواصفات المصنع.

**الفرق:** الفرز يفصل إلى مجموعات حسب الحالة أو الخصية؛ والتدريج يحدد درجة الجودة لكل مجموعة وفق مواصفات محددة. في هذه المهمة تركّز على الفحص والفرز، والتدريج يأتي لاحقًا للثمار المقبولة.

![مانجو غير مكتمل النضج](/labs/mango-unripe.jpg "مانجو غير ناضج — الصورة: Aathavan jaffna، رخصة CC BY-SA 3.0، ويكيميديا كومنز")

## 2) بيانات الشحنة بعد الفحص

| حالة الثمار | الوزن |
|---|---:|
| سليمة وناضجة | 600 كغ |
| سليمة وغير مكتملة النضج | 200 كغ |
| بها كدمات وتلف جزئي | 120 كغ |
| مصابة بالعفن والفساد | 80 كغ |
| **الإجمالي** | **1000 كغ** |

الأرقام افتراضية لأغراض التدريب، وتمثّل توزيع الشحنة بعد الفحص.

![مانجو متفسد](/labs/mango-rotten.jpg "مانجو متفسد — الصورة: Jessephu، رخصة CC BY-SA 4.0، ويكيميديا كومنز")

## 3) قرار كل مجموعة

**1) سليمة وناضجة — 600 كغ**
- قبول للتصنيع
- حجز حتى اكتمال النضج
- استبعاد

**2) سليمة وغير مكتملة النضج — 200 كغ**
- قبول مباشر
- حجز وإعادة تقييم النضج
- استبعاد فوري

**3) بها كدمات وتلف جزئي — 120 كغ**
- قبول كلها دون فحص
- فحص وفرز الأجزاء أو الثمار المتضررة وفق مواصفات المصنع
- خلطها مع السليمة

**4) مصابة بالعفن والفساد — 80 كغ**
- قبول بعد الغسيل
- استبعادها من التصنيع
- خلطها مع الثمار الناضجة

> **قاعدة المصنع:** العفن والفساد لا يُشرب ولا يُفرَّز لإنتاج العصير. الكدمات والتلف الجزئي يُفحصان ويُفرَّزان؛ الأجزاء الصالحة يمكن استخدامها في العصير، أما الأجزاء غير الصالحة تُزال ولا تُضاف إلى الكمية المقبولة.

## 4) حساب الكمية المقبولة مباشرة

بعد اتخاذ قرارات الفرز:

- السليمة الناضجة: **600 كغ** تُقبل مباشرة.
- غير الناضجة: **200 كغ** تُحجز وتُعاد تقييم النضج، لذا ليست جزءًا من الكمية المباشرة الآن.
- التالفة جزئيًا: **120 كغ** تُفحص وتُفرز. في هذا التدريب نفترض أن الفرز لا يغيّر الوزن وأن الـ120 كغ كلها صالحة للعصير بعد إزالة الأجزاء المتضررة، فتُحتسب ضمن الكمية المقبولة بعد الفرز.
- العفن والفساد: **80 كغ** تُستبعد.

**الكمية المقبولة مباشرة بعد الفرز = 600 + 120 = 720 كغ.**

## 5) ماذا تعلمت؟

- دور مهندس التصنيع في استلام الخامات وفحصها قبل الإنتاج.
- الفرق بين الفحص والفرز والتدريج.
- اتخاذ قرار قبول أو حجز أو استبعاد لكل مجموعة.
- حساب الكمية المقبولة من الشحنة بدلًا من جمع كل الأرقام.

**الخطوة التالية:** بعد اعتماد الشحنة، تنتقل المانجو المقبولة إلى التجهيز والغسيل وإعدادها للدخول في خط إنتاج العصير.$body$;

  v_cfg := $cfg${
    "flag": true,
    "groups": [
      { "id": "ripe", "title": "سليمة وناضجة", "weight": 600,
        "options": [
          { "id": "accept", "text": "قبول للتصنيع" },
          { "id": "hold", "text": "حجز حتى اكتمال النضج" },
          { "id": "reject", "text": "استبعاد" }
        ] },
      { "id": "unripe", "title": "سليمة وغير مكتملة النضج", "weight": 200,
        "options": [
          { "id": "direct", "text": "قبول مباشر" },
          { "id": "hold", "text": "حجز وإعادة تقييم النضج" },
          { "id": "reject", "text": "استبعاد فوري" }
        ] },
      { "id": "damaged", "title": "بها كدمات وتلف جزئي", "weight": 120,
        "options": [
          { "id": "accept_all", "text": "قبول كلها دون فحص" },
          { "id": "sort", "text": "فحص وفرز الأجزاء أو الثمار المتضررة وفق مواصفات المصنع" },
          { "id": "mix", "text": "خلطها مع السليمة" }
        ] },
      { "id": "moldy", "title": "مصابة بالعفن والفساد", "weight": 80,
        "options": [
          { "id": "wash", "text": "قبول بعد الغسيل" },
          { "id": "reject", "text": "استبعادها من التصنيع" },
          { "id": "mix", "text": "خلطها مع الثمار الناضجة" }
        ] }
    ]
  }$cfg$::jsonb;

  v_key := $key${
    "answer": 720,
    "unit": "كجم",
    "tolerance": 0,
    "groups": {
      "ripe": { "options": { "accept": { "correct": true }, "hold": { "correct": false }, "reject": { "correct": false } } },
      "unripe": { "options": { "direct": { "correct": false }, "hold": { "correct": true }, "reject": { "correct": false } } },
      "damaged": { "options": { "accept_all": { "correct": false }, "sort": { "correct": true }, "mix": { "correct": false } } },
      "moldy": { "options": { "wash": { "correct": false }, "reject": { "correct": true }, "mix": { "correct": false } } }
    },
    "explanation": "السليمة الناضجة 600 كغ تُقبل مباشرة. غير الناضجة 200 كغ تُحجز وتُعاد تقييم النضج، فلا تدخل الكمية المباشرة. التالفة جزئيًا 120 كغ تُفحص وتُفرز، ووفق افتراض التدريب أنها كلها صالحة للعصير بعد إزالة الأجزاء المتضررة، فتُحتسب 120 كغ. العفن والفساد 80 كغ تُستبعد. المجموع: 600 + 120 = 720 كغ."
  }$key$::jsonb;

  select id into t from tasks where room_id = r and title = v_title order by position, id limit 1;
  if t is not null then
    update tasks set
      title = v_title, body = v_body, kind = 'lab', lab_type = 'receiving',
      points = greatest(coalesce(points, 0), 20),
      hint = v_hint, lab_config = v_cfg
    where id = t;
    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key)
      on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
  else
    update tasks set position = position + 1000 where room_id = r and position >= 1;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title, v_body, 'lab', 20, v_hint, 'receiving', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- <<< END 038_mango_receiving_mission.sql >>>