-- @production-content
-- 058: غرفة «اكتشف مسارك التعليمي» (موديول مقدمة إلى الهندسة الزراعية) — مهمتان:
--   * المهمة 1 «اكتشف أين تبدأ رحلتك!»: نص مقدمة فقط، يكتمل بزر «أنهيت قراءة المهمة»
--     (مهمة من نوع 'question' بلا إجابة رئيسية + سؤال واحد من نوع 'ack' ومؤشره 'content_done'، نفس آلية 051).
--   * المهمة 2 «مختبر اكتشاف المسار التعليمي»: نوع لاب جديد 'pathfinder' (8 مواقف عملية ← نسبة التوافق مع
--     الأقسام الأربعة). لا يوجد علم (flag) ولا إجابة صحيحة؛ التحقق في submit_lab = كل المواقف مُجابة باختيار صالح.
--     محتوى اللاب (الأقسام والمواقف والدرجات) في tasks.lab_config، والحساب والعرض في المتصفح.
-- الغرفة تُحدَّد بالـ slug في room_slug، ولو تركته null يبحث عن غرفة عنوانها فيه «اكتشف مسارك».
-- شروط التنفيذ: بعد 057. آمن للتنفيذ أكثر من مرة (يحدّث المهمتين بدل ما يكررهم).

-- 1) السماح بنوع اللاب الجديد.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in
  ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory','watercards','pathfinder'));

-- 2) submit_lab: نفس تعريف 050 بالكامل + فرع 'pathfinder'.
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

revoke execute on function submit_lab from public, anon;
grant execute on function submit_lab to authenticated;

-- 3) المهمتان.
do $$
declare
  room_slug text := null;  -- مثال: 'agri-eng-discover-path'. لو null يبحث بالعنوان.
  r uuid; n int; listing text; t1 uuid; t2 uuid; q uuid;
  v_t1_title text := 'اكتشف أين تبدأ رحلتك!';
  v_t2_title text := 'مختبر اكتشاف المسار التعليمي';
  v_ack_prompt text := 'قرأت المقدمة، وأنا جاهز لدخول مختبر اكتشاف المسار التعليمي.';
  v_body1 text;
  v_body2 text;
  v_cfg jsonb;
begin
  if room_slug is not null then
    select id into r from rooms where slug = room_slug;
  else
    select count(*) into n from rooms where title like '%اكتشف مسارك%';
    if n = 1 then
      select id into r from rooms where title like '%اكتشف مسارك%';
    elsif n > 1 then
      select string_agg(slug || '  |  ' || title, E'\n' order by position) into listing from rooms where title like '%اكتشف مسارك%';
      raise exception E'058: لقيت أكتر من غرفة عنوانها فيه «اكتشف مسارك». اكتب slug الغرفة الصحيحة في room_slug أعلى الـ DO block:\n%', listing;
    end if;
  end if;
  if r is null then
    select string_agg(slug || '  |  ' || title, E'\n' order by position) into listing from rooms;
    raise exception E'058: مش لاقي غرفة «اكتشف مسارك التعليمي». اكتب slug الغرفة في room_slug أعلى الـ DO block. الغرف الموجودة:\n%', coalesce(listing, '(لا توجد غرف)');
  end if;

  v_body1 := $body$## مقدمة

لقد خضت رحلة استكشافية بين أربعة من أهم مجالات الهندسة الزراعية، وتعرّفت على عالم المنشآت والتحكم البيئي، والقوى والآلات الزراعية، وتصنيع المنتجات الزراعية، ونظم المياه والري.

لكن هل تساءلت يومًا: أيّ هذه المجالات أقرب إلى اهتماماتك؟ وأيّها يمكن أن تبني فيه مستقبلك المهني؟

ليس بالضرورة أن يكون المجال الذي تعرف عنه أكثر هو المجال الذي يناسبك، فقد تكتشف أن لديك شغفًا بمجال لم تكن تعرف عنه الكثير من قبل.

في هذه التجربة لن نطلب منك اختيار تخصص عشوائي، بل سنساعدك على اكتشاف ميولك من خلال مجموعة من الأسئلة والمواقف التفاعلية التي تقيس اهتماماتك وطريقة تفكيرك.

## ماذا ينتظرك؟

في المهمة التالية ستدخل إلى مختبر اكتشاف المسار التعليمي، حيث ستجيب عن مجموعة من الأسئلة، ومع كل إجابة ستتغير مؤشرات التوافق مع المجالات المختلفة.

وفي النهاية ستحصل على تحليل يوضح مدى اقتراب اهتماماتك من كل قسم، مع ترشيح المجال الأقرب إليك وخريطة تعليمية تساعدك على البدء.

> **تذكّر:** لا توجد إجابات خاطئة، ولا يوجد تخصص أفضل للجميع. الهدف هو أن تكتشف المجال الذي يناسب اهتماماتك وتطلعاتك.

**استعد لاكتشاف مسارك!**$body$;

  v_body2 := $body$تعرّف على المجالات المختلفة للهندسة الزراعية، واكتشف أيّها يتوافق أكثر مع اهتماماتك وميولك.

استعد لخوض تجربة تفاعلية تساعدك على تحديد مسارك التعليمي والبدء في بناء مستقبلك المهني.

## كيف تُنجز المهمة؟

- اضغط **افتح المختبر** وأجب عن 8 مواقف عملية، ولا توجد إجابة صحيحة أو خاطئة.
- في النهاية سيظهر لك القسم الأقرب إلى ميولك ونسبة توافقك مع الأقسام الأربعة.
- اضغط **سجّل النتيجة وأكمل المهمة** أسفل المختبر لتُحسب المهمة منجزة.$body$;

  v_cfg := $cfg${
  "flag": false,
  "module_label": "مقدمة إلى الهندسة الزراعية",
  "departments": [
    {
      "id": "structures",
      "name": "هندسة المنشآت والتحكم البيئي",
      "short": "المنشآت والتحكم البيئي",
      "desc": "تصميم المنشآت الزراعية، الصوب، وأنظمة التحكم البيئي لتهيئة الظروف المناسبة لنمو النبات وحماية الإنتاج الزراعي.",
      "why": "اختياراتك تُظهر ميلاً قوياً لتصميم البيئات المحمية، والتحكم في الحرارة والرطوبة والتهوية، وتوفير منشآت زراعية ذكية ومستدامة."
    },
    {
      "id": "power",
      "name": "هندسة القوى والآلات",
      "short": "القوى والآلات",
      "desc": "محركات الجرارات والآلات الزراعية، أنظمة نقل القدرة، وتشغيلها لتنفيذ العمليات الزراعية بكفاءة عالية.",
      "why": "تمتلك عقلية ميكانيكية وعملية واضحة؛ تفضل العمل مع المحركات والمعدات الثقيلة وتطوير الأداء الميداني للآلات الزراعية."
    },
    {
      "id": "processing",
      "name": "هندسة تصنيع المنتجات الزراعية",
      "short": "تصنيع المنتجات الزراعية",
      "desc": "عمليات التصنيع والحفظ والتعبئة، وتحويل المحاصيل والمواد الخام إلى منتجات غذائية ذات قيمة مضافة.",
      "why": "لديك اهتمام واضح بجودة المنتج النهائي وخطوط الإنتاج، وكيفية الحفاظ على المحاصيل وتحويلها لمنتجات آمنة ومربحة."
    },
    {
      "id": "irrigation",
      "name": "هندسة نظم المياه والري",
      "short": "نظم المياه والري",
      "desc": "نظم الري المختلفة، مصادر المياه والمضخات، وتصميم شبكات الري ونقل المياه بكفاءة إلى الحقول الزراعية.",
      "why": "تفكر دائماً في كفاءة الموارد المائية والهيدروليك؛ وتبرع في تصميم شبكات النقل والتوزيع والضخ بأقل فاقد ممكن."
    }
  ],
  "questions": [
    {
      "text": "تُكلفك مزرعة حديثة ببدء مشروع جديد لزيادة الإنتاجية. ما أول جانب هندسي تتحمس للعمل عليه؟",
      "options": [
        {
          "label": "أ",
          "text": "تصميم الصوب الزراعية وأنظمة التبريد والتهوية الآلية داخلها.",
          "scores": {
            "structures": 3,
            "irrigation": 1
          }
        },
        {
          "label": "ب",
          "text": "اختيار الجرارات والمعدات الميكانيكية المناسبة للحرث والبذر والحصاد.",
          "scores": {
            "power": 3,
            "structures": 1
          }
        },
        {
          "label": "ج",
          "text": "تخطيط شبكة الري بالمضخات والأنابيب لضمان وصول المياه لكل نبات بكفاءة.",
          "scores": {
            "irrigation": 3,
            "power": 1
          }
        },
        {
          "label": "د",
          "text": "تجهيز وحدة فرز وتعبئة وتبريد لحفظ المحصول بعد حصاده مباشرة.",
          "scores": {
            "processing": 3,
            "structures": 1
          }
        }
      ]
    },
    {
      "text": "خلال موجة حر شديدة في الصيف، أي مشكلة هندسية ترى أنك الأقدر على حلها بسرعة؟",
      "options": [
        {
          "label": "أ",
          "text": "ارتفاع درجة الحرارة والرطوبة داخل الصوب أو عنابر الإنتاج وتعديل التحكم البيئي.",
          "scores": {
            "structures": 3,
            "processing": 1
          }
        },
        {
          "label": "ب",
          "text": "زيادة استهلاك المياه وتبخرها وتطوير جدول وضغط تشغيل شبكة الري.",
          "scores": {
            "irrigation": 3,
            "structures": 1
          }
        },
        {
          "label": "ج",
          "text": "تلف الثمار السريع بعد الحصاد والحاجة لتفعيل التبريد والتصنيع الفوري.",
          "scores": {
            "processing": 3,
            "irrigation": 1
          }
        },
        {
          "label": "د",
          "text": "ارتفاع حرارة محرك الجرار أو ضعف أداء نظام نقل القدرة أثناء العمل.",
          "scores": {
            "power": 3,
            "irrigation": 1
          }
        }
      ]
    },
    {
      "text": "أي نوع من الأنشطة العملية أو المشاريع الجامعية يجذبك أكثر؟",
      "options": [
        {
          "label": "أ",
          "text": "فحص المحركات، التروس، والأنظمة الهيدروليكية للآلات الزراعية.",
          "scores": {
            "power": 3,
            "irrigation": 1
          }
        },
        {
          "label": "ب",
          "text": "حساب الفواقد الهيدروليكية، اختيار المضخات، وتوزيع الرشاشات والمنقطات.",
          "scores": {
            "irrigation": 3,
            "power": 1
          }
        },
        {
          "label": "ج",
          "text": "إجراء تجارب التجفيف، البسترة، والتعبئة لرفع جودة المنتجات الزراعية.",
          "scores": {
            "processing": 3,
            "power": 1
          }
        },
        {
          "label": "د",
          "text": "رسم وتخطيط هياكل المنشآت الزراعية وحساب الإضاءة والتهوية والعزل.",
          "scores": {
            "structures": 3,
            "processing": 1
          }
        }
      ]
    },
    {
      "text": "لو تم اختيارك لتطوير منتج أو جهاز زراعي مبتكر، ماذا تختار أن يكون؟",
      "options": [
        {
          "label": "أ",
          "text": "نظام تحكم ذكي يفتح ويغلق نوافذ الصوبة ويشغل التبريد تلقائياً.",
          "scores": {
            "structures": 3,
            "power": 1
          }
        },
        {
          "label": "ب",
          "text": "حساس رطوبة أرضية يتحكم في محابس ومضخات الري لمنع هدر المياه.",
          "scores": {
            "irrigation": 3,
            "structures": 1
          }
        },
        {
          "label": "ج",
          "text": "ملحق آلي للجرار ينفذ عمليتين زراعيتين معاً في وقت أقل واستهلاك وقود أقل.",
          "scores": {
            "power": 3,
            "irrigation": 1
          }
        },
        {
          "label": "د",
          "text": "آلة فرز وتغليف ذكية تطيل عمر المحصول وتحافظ على قيمته الغذائية.",
          "scores": {
            "processing": 3,
            "power": 1
          }
        }
      ]
    },
    {
      "text": "أين تتخيل بيئة عملك المثالية بعد التخرج؟",
      "options": [
        {
          "label": "أ",
          "text": "في مصانع الأغذية، خطوط الإنتاج، ومعامل التعبئة ومراقبة الجودة.",
          "scores": {
            "processing": 3,
            "structures": 1
          }
        },
        {
          "label": "ب",
          "text": "في المكتب الهندسي ومواقع تنفيذ شبكات الري ومحطات رفع المياه.",
          "scores": {
            "irrigation": 3,
            "structures": 1
          }
        },
        {
          "label": "ج",
          "text": "في تصميم وتنفيذ الصوب الذكية، مخازن التبريد، ومباني الإنتاج الحيواني.",
          "scores": {
            "structures": 3,
            "processing": 1
          }
        },
        {
          "label": "د",
          "text": "في الورش الهندسية، شركات المعدات الزراعية، وإدارة أساطيل الميكنة.",
          "scores": {
            "power": 3,
            "processing": 1
          }
        }
      ]
    },
    {
      "text": "حدث فائض كبير في محصول الطماطم هذا الموسم وأصبحت الأسعار منخفضة. ما الحل الهندسي الذي تقترحه؟",
      "options": [
        {
          "label": "أ",
          "text": "تحويل الفائض إلى صلصة أو منتجات مجففة ومعلبة لبيعها بقيمة أعلى.",
          "scores": {
            "processing": 3,
            "power": 1
          }
        },
        {
          "label": "ب",
          "text": "تخزينه في مخازن مبردة ذات تحكم دقيق في الحرارة والرطوبة والغازات.",
          "scores": {
            "structures": 3,
            "processing": 1
          }
        },
        {
          "label": "ج",
          "text": "استخدام آلات حصاد ونقل ميكانيكية تقلل الفاقد وتخفض تكلفة الجمع.",
          "scores": {
            "power": 3,
            "irrigation": 1
          }
        },
        {
          "label": "د",
          "text": "إعادة توزيع المياه والري في الحقول لجدولة مواسم الحصاد وتقليل الإجهاد المائي.",
          "scores": {
            "irrigation": 3,
            "structures": 1
          }
        }
      ]
    },
    {
      "text": "في مشروع استصلاح أرض جديدة في الصحراء، ما المهمة الأساسية التي ستتولاها؟",
      "options": [
        {
          "label": "أ",
          "text": "دراسة مصادر المياه الجوفية وتصميم شبكة الري بالتنقيط والرش.",
          "scores": {
            "irrigation": 3,
            "power": 1
          }
        },
        {
          "label": "ب",
          "text": "توفير الجرارات والآلات الثقيلة اللازمة لتسوية الأرض وتجهيزها للزراعة.",
          "scores": {
            "power": 3,
            "irrigation": 1
          }
        },
        {
          "label": "ج",
          "text": "إنشاء مجمعات الصوب الزراعية والمباني الخدمية المقاومة للرياح والحرارة.",
          "scores": {
            "structures": 3,
            "irrigation": 1
          }
        },
        {
          "label": "د",
          "text": "تأسيس محطة لتدريج وتعبئة وتبريد المحاصيل قبل شحنها للتصدير.",
          "scores": {
            "processing": 3,
            "structures": 1
          }
        }
      ]
    },
    {
      "text": "أي عبارة تصف أسلوب تفكيرك وشغفك الهندسي بأفضل شكل؟",
      "options": [
        {
          "label": "أ",
          "text": "أحب الآلات والحركة وأفهم بسرعة كيف تعمل المحركات وتنتقل القدرة.",
          "scores": {
            "power": 3,
            "processing": 1
          }
        },
        {
          "label": "ب",
          "text": "أستمتع بتحويل المادة الخام إلى منتج نهائي عالي الجودة بأحدث تقنيات التصنيع.",
          "scores": {
            "processing": 3,
            "power": 1
          }
        },
        {
          "label": "ج",
          "text": "أركز على كفاءة الموارد المائية وكيفية تصميم شبكات نقل وتوزيع ذكية.",
          "scores": {
            "irrigation": 3,
            "structures": 1
          }
        },
        {
          "label": "د",
          "text": "أهتم بالبيئة المحيطة وأحب تصميم منشآت تحمي الإنتاج وتوفر الظروف المثالية.",
          "scores": {
            "structures": 3,
            "irrigation": 1
          }
        }
      ]
    }
  ]
}$cfg$::jsonb;

  -- المهمة 1: مقدمة (قراءة فقط)
  select id into t1 from tasks where room_id = r and title = v_t1_title order by position, id limit 1;
  if t1 is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, coalesce((select max(position) from tasks where room_id = r), 0) + 1, v_t1_title, v_body1, 'question', 5, false)
    returning id into t1;
  else
    update tasks set body = v_body1, kind = 'question', points = 5, main_answer = false, hint = null,
      lab_type = null, lab_config = null
    where id = t1;
  end if;

  select id into q from task_questions where task_id = t1 and kind = 'ack' order by position, id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t1, 1, v_ack_prompt, 'content_done', 'ack')
    returning id into q;
  else
    update task_questions set position = 1, prompt = v_ack_prompt, placeholder = 'content_done' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null)
    on conflict (question_id) do update set answer = 'ack', tolerance = null;

  -- المهمة 2: اللاب
  select id into t2 from tasks where room_id = r and title = v_t2_title order by position, id limit 1;
  if t2 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, coalesce((select max(position) from tasks where room_id = r), 0) + 1, v_t2_title, v_body2, 'lab', 20, null, 'pathfinder', v_cfg)
    returning id into t2;
  else
    update tasks set body = v_body2, kind = 'lab', points = 20, hint = null, main_answer = true,
      lab_type = 'pathfinder', lab_config = v_cfg
    where id = t2;
  end if;
end $$;
