-- 079: غرفة مستقلة جديدة «أول يوم في ورشة صيانة الجرارات» (AgriQuest)
-- ونوع مختبر جديد tractor_workshop بوضعين:
--   * engine_intro: استكشاف مكوّنات محرك الديزل (8 مكوّنات) ثم مطابقة الأسماء بالصور.
--   * breakdown_report: بلاغ عطل جرار لا يعمل عبر 5 مشاهد (استلام، فحص، تشخيص، إصلاح، تسليم).
-- لا يعدّل الغرف أو المهام الموجودة ولا يحذف محتوى، وآمن للإعادة (idempotent).

-- 1) السماح بنوع المختبر الجديد tractor_workshop
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (
  lab_type is null or lab_type in (
    'image_match','drag_drop','multiple_choice','calc','diagnosis','simulation',
    'hotspots','tractor','engine','receiving','factory','watercards','pathfinder',
    'pcbuild','workshop_safety','explore_network','tractor_workshop'
  )
);

-- 2) دالة تقييم مختبر ورشة صيانة الجرارات (ترجع تفاصيل صحة كل عنصر دون كشف مفتاح الإجابة)
create or replace function _tw_eval(p_key jsonb, p_response jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  k jsonb := coalesce(p_key, '{}'::jsonb);
  r jsonb := coalesce(p_response, '{}'::jsonb);
  mode text := coalesce(nullif(k->>'mode', ''), 'breakdown_report');
  e record;
  v text;
  arr jsonb;
  items_explore jsonb := '{}'::jsonb;
  items_matching jsonb := '{}'::jsonb;
  items_inspect jsonb := '{}'::jsonb;
  items_diag jsonb := '{}'::jsonb;
  items_repair jsonb := '{}'::jsonb;
  ok_explore boolean := false;
  ok_matching boolean := false;
  ok_inspect boolean := false;
  ok_cause boolean := false;
  ok_reason boolean := false;
  ok_removed boolean := false;
  ok_installed boolean := false;
  ok_safety boolean := false;
  has_matching boolean := false;
begin
  if mode = 'engine_intro' then
    -- مرحلة الاستكشاف: يجب أن يكون الطالب قد فتح كل نقاط المكوّنات
    if jsonb_typeof(k->'explored') = 'array' then
      ok_explore := true;
      arr := case when jsonb_typeof(r->'explored') = 'array' then r->'explored' else '[]'::jsonb end;
      for e in select jsonb_array_elements_text(k->'explored') as id loop
        if arr ? e.id then
          items_explore := items_explore || jsonb_build_object(e.id, jsonb_build_object('ok', true, 'reason', 'ok'));
        else
          items_explore := items_explore || jsonb_build_object(e.id, jsonb_build_object('ok', false, 'reason', 'missing'));
          ok_explore := false;
        end if;
      end loop;
    end if;

    -- مرحلة المطابقة: اسم كل مكوّن مع صورته
    if jsonb_typeof(k->'matching') = 'object' then
      ok_matching := true;
      for e in select key, value from jsonb_each_text(k->'matching') loop
        has_matching := true;
        v := case when jsonb_typeof(r->'matching') = 'object' then nullif(r->'matching'->>e.key, '') else null end;
        if v is null then
          items_matching := items_matching || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
          ok_matching := false;
        elsif v = e.value then
          items_matching := items_matching || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
        else
          items_matching := items_matching || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
          ok_matching := false;
        end if;
      end loop;
    end if;
    ok_matching := ok_matching and has_matching;

    return jsonb_build_object(
      'all_ok', ok_explore and ok_matching,
      'mode', mode,
      'stage_ok', jsonb_build_object(
        'explore', ok_explore,
        'matching', ok_matching
      ),
      'explore', items_explore,
      'matching', items_matching,
      'inspect', '{}'::jsonb,
      'diagnosis', '{}'::jsonb,
      'repair', '{}'::jsonb,
      'safety', jsonb_build_object('ok', true)
    );
  end if;

  -- وضع بلاغ العطل: الفحص ثم التشخيص ثم الإصلاح ثم الإقرار بملاحظة السلامة
  if jsonb_typeof(k->'inspect') = 'array' then
    ok_inspect := true;
    arr := case when jsonb_typeof(r->'inspected') = 'array' then r->'inspected' else '[]'::jsonb end;
    for e in select jsonb_array_elements_text(k->'inspect') as id loop
      if arr ? e.id then
        items_inspect := items_inspect || jsonb_build_object(e.id, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_inspect := items_inspect || jsonb_build_object(e.id, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_inspect := false;
      end if;
    end loop;
  end if;

  -- التشخيص: العنصر المسبب + سبب العطل
  v := case when jsonb_typeof(r->'diagnosis') = 'object' then nullif(r->'diagnosis'->>'cause', '') else null end;
  if v is null then
    items_diag := items_diag || jsonb_build_object('cause', jsonb_build_object('ok', false, 'reason', 'missing'));
  elsif v = (k->'diagnosis'->>'cause') then
    ok_cause := true;
    items_diag := items_diag || jsonb_build_object('cause', jsonb_build_object('ok', true, 'reason', 'ok'));
  else
    items_diag := items_diag || jsonb_build_object('cause', jsonb_build_object('ok', false, 'reason', 'wrong'));
  end if;

  v := case when jsonb_typeof(r->'diagnosis') = 'object' then nullif(r->'diagnosis'->>'reason', '') else null end;
  if v is null then
    items_diag := items_diag || jsonb_build_object('reason', jsonb_build_object('ok', false, 'reason', 'missing'));
  elsif v = (k->'diagnosis'->>'reason') then
    ok_reason := true;
    items_diag := items_diag || jsonb_build_object('reason', jsonb_build_object('ok', true, 'reason', 'ok'));
  else
    items_diag := items_diag || jsonb_build_object('reason', jsonb_build_object('ok', false, 'reason', 'wrong'));
  end if;

  -- الإصلاح: إزالة الفلتر القديم + تركيب الفلتر البديل الصحيح
  v := case when jsonb_typeof(r->'repair') = 'object' then nullif(r->'repair'->>'removed', '') else null end;
  if v is not null and v = (k->'repair'->>'removed') then
    ok_removed := true;
    items_repair := items_repair || jsonb_build_object('removed', jsonb_build_object('ok', true, 'reason', 'ok'));
  elsif v is null then
    items_repair := items_repair || jsonb_build_object('removed', jsonb_build_object('ok', false, 'reason', 'missing'));
  else
    items_repair := items_repair || jsonb_build_object('removed', jsonb_build_object('ok', false, 'reason', 'wrong'));
  end if;

  v := case when jsonb_typeof(r->'repair') = 'object' then nullif(r->'repair'->>'installed', '') else null end;
  if v is not null and v = (k->'repair'->>'installed') then
    ok_installed := true;
    items_repair := items_repair || jsonb_build_object('installed', jsonb_build_object('ok', true, 'reason', 'ok'));
  elsif v is null then
    items_repair := items_repair || jsonb_build_object('installed', jsonb_build_object('ok', false, 'reason', 'missing'));
  else
    items_repair := items_repair || jsonb_build_object('installed', jsonb_build_object('ok', false, 'reason', 'wrong'));
  end if;

  -- الإقرار بملاحظة السلامة (مطلوب فقط عند ضبط require_safety في المفتاح)
  if coalesce((k->>'require_safety')::boolean, false) then
    ok_safety := lower(coalesce(r->>'safety_ack', '')) = 'true';
  else
    ok_safety := true;
  end if;

  return jsonb_build_object(
    'all_ok', ok_inspect and ok_cause and ok_reason and ok_removed and ok_installed and ok_safety,
    'mode', mode,
    'stage_ok', jsonb_build_object(
      'inspect', ok_inspect,
      'diagnosis', ok_cause and ok_reason,
      'repair', ok_removed and ok_installed,
      'safety', ok_safety
    ),
    'explore', '{}'::jsonb,
    'matching', '{}'::jsonb,
    'inspect', items_inspect,
    'diagnosis', items_diag,
    'repair', items_repair,
    'safety', jsonb_build_object('ok', ok_safety)
  );
end $$;

-- 3) تحديث submit_lab لدعم:
--    - التحقق المستقل لكل مرحلة عبر p_response->>'check_stage' (لا يسجل محاولة ولا يكشف مفتاح الإجابة)
--    - التحقق النهائي لكل خطوات المهمة مع إرجاع details لتحديد الأخطاء
do $fn$
declare
  d text;
  anchor_early text := $tok$if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then$tok$;
  new_early text := $new$-- tractor_workshop: per-stage instant feedback (records nothing, never exposes answer key)
  if t.lab_type = 'tractor_workshop' and jsonb_exists(p_response, 'check_stage') then
    declare
      tw_st text := p_response->>'check_stage';
      tw_ev jsonb := _tw_eval(k, p_response);
    begin
      if tw_st not in ('explore', 'matching', 'inspect', 'diagnosis', 'repair') then
        raise exception 'invalid stage';
      end if;
      return jsonb_build_object(
        'stage', tw_st,
        'stage_ok', coalesce((tw_ev->'stage_ok'->>tw_st)::boolean, false),
        'items', coalesce(tw_ev->tw_st, '{}'::jsonb)
      );
    end;
  end if;
$new$;
  anchor_case text := $tok$when 'explore_network' then$tok$;
  new_case text := $new$when 'tractor_workshop' then
      ok := coalesce((_tw_eval(k, p_response)->>'all_ok')::boolean, false);
    when 'explore_network' then$new$;
begin
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);

  if position($tok$'tractor_workshop: per-stage instant feedback'$tok$ in d) = 0 then
    if position(anchor_early in d) = 0 then
      raise exception '079: مرساة watercards غير موجودة داخل submit_lab';
    end if;
    d := replace(d, anchor_early, new_early || anchor_early);
  end if;

  if position($tok$when 'tractor_workshop' then$tok$ in d) = 0 then
    if position(anchor_case in d) = 0 then
      raise exception '079: فرع explore_network غير موجود داخل submit_lab';
    end if;
    d := replace(d, anchor_case, new_case);
  end if;

  if position($tok$'details', _tw_eval(k, p_response)$tok$ in d) = 0 then
    if position($tok$'details', _en_eval(k, p_response)$tok$ in d) = 0 then
      raise exception '079: تفاصيل explore_network غير موجودة داخل submit_lab';
    end if;
    d := regexp_replace(
      d,
      $re$when\s+t\.lab_type\s*=\s*'explore_network'\s+then\s+jsonb_build_object\('details',\s*_en_eval\(k,\s*p_response\)\)(\s*else)$re$,
      $rep$when t.lab_type = 'explore_network' then jsonb_build_object('details', _en_eval(k, p_response))
         when t.lab_type = 'tractor_workshop' then jsonb_build_object('details', _tw_eval(k, p_response))\1$rep$,
      'g'
    );
    if position($tok$'details', _tw_eval(k, p_response)$tok$ in d) = 0 then
      raise exception '079: تعذر تحديث تفاصيل الأخطاء داخل submit_lab';
    end if;
  end if;

  execute d;
end $fn$;

-- 4) إنشاء المجال والغرفة المستقلة والمهمتين
do $mig$
declare
  v_dom uuid;
  r uuid;
  t uuid;
  v_room_desc text := 'تجربة عملية في AgriQuest: تعرّف على مكوّنات محرك الديزل، ثم استلم بلاغ عطل جرار لا يعمل، افحصه بصريًا، شخّص العطل، نفّذ الإصلاح، وسلّم تقرير العمل.';
  flag1 text := 'AQ{ENGINE_EXPLORER}';
  flag2 text := 'AQ{TRACTOR_TROUBLESHOOTER}';
  cfg1 jsonb := $cfg1${
    "mode": "engine_intro",
    "supervisor": {
      "name": "مسؤول الورشة",
      "role": "قسم صيانة وإصلاح الجرارات — AgriQuest",
      "greeting": "صباح الخير! أنا مسؤول الورشة. اليوم أول يوم لك معنا في قسم صيانة وإصلاح الجرارات الزراعية. قبل أن نستلم أي بلاغ، خذ جولة قصيرة على محرك الديزل: تعرّف على مكوّناته الأساسية ثم اختبر معرفتك بمطابقة الأسماء بالصور."
    },
    "components": [
      {
        "id": "engine_block",
        "name_ar": "جسم المحرك",
        "name_en": "Engine Block",
        "image_url": "/labs/tw-engine-block.jpg",
        "image_alt": "جسم محرك معدني تظهر فيه فتحات الأسطوانات وسلسلة التوقيت",
        "explanation": "الجسم المعدني القوي الذي يحتوي على الأسطوانات وممرات الزيت وماء التبريد، وتُثبَّت عليه بقية أجزاء المحرك."
      },
      {
        "id": "cylinder_head",
        "name_ar": "رأس الأسطوانة",
        "name_en": "Cylinder Head",
        "image_url": "/labs/tw-cylinder-head.jpg",
        "image_alt": "رأس أسطوانة محرك ديزل معدني بعد فكه",
        "explanation": "القطعة التي تُغلق أعلى الأسطوانات وتحتوي على الصمامات وممرات الهواء والوقود."
      },
      {
        "id": "piston",
        "name_ar": "المكبس",
        "name_en": "Piston",
        "image_url": "/labs/engine-piston.jpg",
        "image_alt": "مكبس معدني داخل أسطوانة محرك",
        "explanation": "قطعة معدنية تتحرك لأعلى وأسفل داخل الأسطوانة، ويضغطها الاحتراق فتنقل الحركة إلى عمود المرفق."
      },
      {
        "id": "crankshaft",
        "name_ar": "عمود المرفق",
        "name_en": "Crankshaft",
        "image_url": "/labs/engine-crankshaft.jpg",
        "image_alt": "عمود مرفق وترس مسنّن داخل محرك",
        "explanation": "يحوّل حركة المكبس الترددية (أعلى وأسفل) إلى حركة دورانية تدير ناقل الحركة ثم العجلات."
      },
      {
        "id": "fuel_injector",
        "name_ar": "حاقن الوقود",
        "name_en": "Fuel Injector",
        "image_url": "/labs/tw-injector.jpg",
        "image_alt": "حاقن وقود ديزل معدني أسطواني",
        "explanation": "يرش السولار على شكل رذاذ ناعم داخل الأسطوانة فيشتعل مع الهواء المضغوط الساخن."
      },
      {
        "id": "air_filter",
        "name_ar": "فلتر الهواء",
        "name_en": "Air Filter",
        "image_url": "/labs/tw-air-filter.jpg",
        "image_alt": "فلتر هواء ورقي أبيض بتضليعات",
        "explanation": "ينظّف الهواء الداخل إلى المحرك من الغبار والأتربة قبل أن يختلط بالوقود."
      },
      {
        "id": "radiator",
        "name_ar": "المشع (الردياتير)",
        "name_en": "Radiator",
        "image_url": "/labs/tw-radiator.jpg",
        "image_alt": "إضافة سائل التبريد إلى مشع جرار قديم",
        "explanation": "يبرّد سائل التبريد الذي يمر داخل المحرك حتى لا ترتفع حرارته أكثر من اللازم."
      },
      {
        "id": "oil_filter",
        "name_ar": "فلتر الزيت",
        "name_en": "Engine Oil Filter",
        "image_url": "/labs/tw-oil-filter.jpg",
        "image_alt": "فلتر زيت محرك أسود مثبت على المحرك",
        "explanation": "يزيل الشوائب الدقيقة من زيت المحرك ليحمي الأجزاء المتحركة من التآكل."
      }
    ],
    "explorer_images": [
      {
        "id": "exp_diesel",
        "image_url": "/labs/engine-diesel.jpg",
        "alt": "محرك ديزل داخل جرار زراعي أخضر وغطاء المحرك مفتوح",
        "caption": "محرك ديزل في جرار زراعي",
        "spots": [
          { "id": "fuel_injector", "x": 33, "y": 48 },
          { "id": "engine_block", "x": 47, "y": 62 },
          { "id": "oil_filter", "x": 58, "y": 60 },
          { "id": "air_filter", "x": 25, "y": 50 }
        ]
      },
      {
        "id": "exp_cutaway",
        "image_url": "/labs/engine-cutaway.jpg",
        "alt": "مقطع داخلي لمحرك يظهر المكبس وأجزاء عمود المرفق",
        "caption": "مقطع داخلي للمحرك",
        "spots": [
          { "id": "cylinder_head", "x": 52, "y": 10 },
          { "id": "piston", "x": 47, "y": 30 },
          { "id": "crankshaft", "x": 46, "y": 82 }
        ]
      },
      {
        "id": "exp_radiator",
        "image_url": "/labs/tw-radiator.jpg",
        "alt": "مشع جرار قديم أثناء إضافة سائل التبريد",
        "caption": "تبريد المحرك",
        "spots": [
          { "id": "radiator", "x": 42, "y": 70 }
        ]
      }
    ],
    "matching_items": [
      { "id": "m1", "image_url": "/labs/tw-oil-filter.jpg", "alt": "صورة المكوّن 1" },
      { "id": "m2", "image_url": "/labs/tw-cylinder-head.jpg", "alt": "صورة المكوّن 2" },
      { "id": "m3", "image_url": "/labs/tw-air-filter.jpg", "alt": "صورة المكوّن 3" },
      { "id": "m4", "image_url": "/labs/tw-engine-block.jpg", "alt": "صورة المكوّن 4" },
      { "id": "m5", "image_url": "/labs/tw-radiator.jpg", "alt": "صورة المكوّن 5" },
      { "id": "m6", "image_url": "/labs/tw-injector.jpg", "alt": "صورة المكوّن 6" },
      { "id": "m7", "image_url": "/labs/engine-crankshaft.jpg", "alt": "صورة المكوّن 7" },
      { "id": "m8", "image_url": "/labs/engine-piston.jpg", "alt": "صورة المكوّن 8" }
    ]
  }$cfg1$::jsonb;
  key1 jsonb := $key1${
    "mode": "engine_intro",
    "explored": ["engine_block","cylinder_head","piston","crankshaft","fuel_injector","air_filter","radiator","oil_filter"],
    "matching": {
      "m1": "oil_filter",
      "m2": "cylinder_head",
      "m3": "air_filter",
      "m4": "engine_block",
      "m5": "radiator",
      "m6": "fuel_injector",
      "m7": "crankshaft",
      "m8": "piston"
    },
    "explanation": "أحسنت! تعرّفت على مكوّنات محرك الديزل: جسم المحرك ورأس الأسطوانة والمكبس وعمود المرفق وحاقن الوقود وفلتر الهواء والمشع وفلتر الزيت. هذه المعرفة أساس فحص أي جرار قبل تشخيص أعطاله."
  }$key1$::jsonb;
  cfg2 jsonb := $cfg2${
    "mode": "breakdown_report",
    "reward_points": 60,
    "supervisor": {
      "name": "مسؤول الورشة",
      "role": "قسم صيانة وإصلاح الجرارات — AgriQuest",
      "greeting": "صباح الخير. وصلنا بلاغ من أحد عملائنا بخصوص جرار زراعي لا يعمل. تم نقل الجرار إلى منطقة الفحص، وأريد منك مساعدتي في إجراء الفحص الأولي وتحديد سبب المشكلة."
    },
    "report": {
      "id": "AQ-TR-001",
      "tractor_type": "جرار زراعي ديزل",
      "complaint": "المحرك لا يبدأ التشغيل",
      "department": "الصيانة الميكانيكية",
      "level": "مبتدئ",
      "status": "قيد التنفيذ"
    },
    "scene": {
      "image_url": "/labs/workshop-safety/scene-mechanical.webp",
      "alt": "جرار زراعي أحمر داخل ورشة صيانة وغطاء المحرك مفتوح",
      "caption": "منطقة الفحص — الجرار داخل الورشة وغطاء المحرك مفتوح",
      "spots": [
        { "id": "battery", "x": 24, "y": 62, "label": "البطارية" },
        { "id": "air_filter", "x": 54, "y": 29, "label": "فلتر الهواء" },
        { "id": "fuel_filter", "x": 31, "y": 49, "label": "فلتر الوقود" }
      ]
    },
    "inspect_items": {
      "battery": {
        "id": "battery",
        "name_ar": "البطارية",
        "name_en": "Battery",
        "image_url": "/labs/tw-battery.jpg",
        "image_alt": "أطراف بطارية سيارة/جرار مع توصيلاتها",
        "description": "افحص أطراف البطارية وتأكد من إحكام توصيلها وعدم وجود تآكل أو ارتخاء.",
        "result": "الأطراف سليمة ومحكمة التوصيل، وقراءة الجهد طبيعية (12.6 فولت). البطارية قادرة على تدوير المحرك."
      },
      "air_filter": {
        "id": "air_filter",
        "name_ar": "فلتر الهواء",
        "name_en": "Air Filter",
        "image_url": "/labs/tw-air-filter.jpg",
        "image_alt": "فلتر هواء ورقي أبيض بتضليعات",
        "description": "افحص فلتر الهواء وتأكد من نظافته وعدم انسداد مسامه.",
        "result": "الفلتر متسخ قليلًا لكن الهواء يمر عبره بشكل طبيعي. لا يمنع تشغيل المحرك."
      },
      "fuel_filter": {
        "id": "fuel_filter",
        "name_ar": "فلتر الوقود",
        "name_en": "Fuel Filter",
        "image_url": "/labs/tw-fuel-filter-clogged.jpg",
        "image_alt": "فلتر وقود مفتوح يظهر داخله الشوائب والطين المتراكمة",
        "description": "افحص فلتر الوقود ووسط الفلتر من الداخل وتأكد من مرور السولار بحرية.",
        "result": "وسط الفلتر مشبع بالشوائب والطين، والوقود يمر منه بضعف شديد. الفلتر مسدود ويمنع وصول الوقود بالمعدل المطلوب إلى المحرك."
      }
    },
    "diagnosis": {
      "element_prompt": "ما العنصر المسبب للمشكلة؟",
      "element_options": [
        { "id": "battery", "text": "البطارية" },
        { "id": "air_filter", "text": "فلتر الهواء" },
        { "id": "fuel_filter", "text": "فلتر الوقود" }
      ],
      "reason_prompt": "ما سبب العطل؟",
      "reason_options": [
        { "id": "clogged", "text": "فلتر الوقود مسدود بالشوائب فيمنع وصول الوقود بالمعدل المطلوب" },
        { "id": "loose_terminal", "text": "أطراف البطارية مرتخية فلا تصل الكهرباء إلى المحرك" },
        { "id": "dirty_air", "text": "فلتر الهواء متسخ فيمنع دخول الهواء الكافي" },
        { "id": "weak_battery", "text": "البطارية فارغة ولا تستطيع تدوير المحرك" }
      ]
    },
    "repair": {
      "title": "استبدال فلتر الوقود",
      "instruction": "أزل فلتر الوقود القديم من موضعه، ثم اختر الفلتر البديل الصحيح من الرف وركّبه في موضع التركيب.",
      "old": {
        "id": "old_fuel_filter",
        "name_ar": "فلتر الوقود القديم",
        "image_url": "/labs/tw-fuel-filter-old.jpg",
        "image_alt": "فلتر وقود قديم متسخ مثبت في المحرك"
      },
      "new": {
        "id": "new_fuel_filter",
        "name_ar": "فلتر الوقود الجديد",
        "image_url": "/labs/tw-fuel-filter-new.jpg",
        "image_alt": "فلتر وقود ديزل جديد نظيف"
      },
      "distractors": [
        {
          "id": "air_filter_spare",
          "name_ar": "فلتر هواء احتياطي",
          "image_url": "/labs/tw-air-filter.jpg",
          "image_alt": "فلتر هواء ورقي احتياطي"
        },
        {
          "id": "oil_filter_spare",
          "name_ar": "فلتر زيت احتياطي",
          "image_url": "/labs/tw-oil-filter.jpg",
          "image_alt": "فلتر زيت محرك احتياطي"
        }
      ],
      "safety_note": "ملاحظة تعليمية: هذه بيئة تدريبية محاكية وليست كافية للصيانة الفعلية. الصيانة الواقعية تتطلب دليل الشركة المصنعة، واحتياطات السلامة المناسبة (مثل إغلاق المحرك والانتظار حتى يبرد وتخفيف ضغط الوقود)، وإشراف مختص."
    },
    "closing": {
      "supervisor_message": "عمل جيد. تمكنت من تحديد سبب العطل واختيار الفلتر البديل المناسب. سننتقل الآن إلى اختبار النظام بعد الصيانة."
    }
  }$cfg2$::jsonb;
  key2 jsonb := $key2${
    "mode": "breakdown_report",
    "inspect": ["battery", "air_filter", "fuel_filter"],
    "diagnosis": { "cause": "fuel_filter", "reason": "clogged" },
    "repair": { "removed": "old_fuel_filter", "installed": "new_fuel_filter" },
    "require_safety": true,
    "explanation": "أحسنت! فحصت البطارية وفلتر الهواء وفلتر الوقود، واكتشفت أن فلتر الوقود مسدود بالشوائب فيمنع وصول الوقود بالمعدل المطلوب. أزلت الفلتر القديم وركّبت البديل الصحيح، وأتممت العمل بأمان."
  }$key2$::jsonb;
  body1 text := $body1$## أول يوم في ورشة صيانة الجرارات

**مسؤول الورشة:** «صباح الخير! أنا مسؤول الورشة. اليوم أول يوم لك معنا في قسم صيانة وإصلاح الجرارات الزراعية. قبل أن نستلم أي بلاغ، خذ جولة قصيرة على محرك الديزل: تعرّف على مكوّناته الأساسية، ثم اختبر معرفتك بمطابقة الأسماء بالصور.»

### ماذا ستفعل في المختبر؟
1. اضغط على النقاط المضيئة في صور المحرك لتقرأ عن كل مكوّن من المكوّنات الثمانية.
2. بعد استكشاف جميع المكوّنات، أعد مطابقة كل اسم مع صورته الصحيحة.
3. اضغط زر التسليم في نهاية المختبر ليظهر لك العلم، ثم انسخه وأدخله في إجابة المهمة لتكتمل وتنتقل إلى مهمة البلاغ العملي.$body1$;
  body2 text := $body2$## بلاغ عطل — الجرار لا يعمل

**مسؤول الورشة:** «صباح الخير. وصلنا بلاغ من أحد عملائنا بخصوص جرار زراعي لا يعمل. تم نقل الجرار إلى منطقة الفحص، وأريد منك مساعدتي في إجراء الفحص الأولي وتحديد سبب المشكلة.»

### خطوات المهمة
1. **استلام البلاغ:** اقرأ أمر العمل وتعرّف على الشكوى.
2. **فحص الجرار:** افحص النقاط الثلاث في صورة الجرار (البطارية، فلتر الهواء، فلتر الوقود) وسجّل النتائج.
3. **اكتشاف العطل:** راجع نتائج الفحص وحدّد العنصر المسبب للمشكلة وسببها.
4. **تنفيذ الإصلاح:** أزل الجزء التالف واختر البديل الصحيح من الرف وركّبه.
5. **تسليم المهمة:** اقرأ رسالة مسؤول الورشة وسلّم تقرير العمل النهائي، ثم انسخ العلم الظاهر وأدخله في إجابة المهمة لتسجيل النقاط.$body2$;
  hint1 text := 'اضغط على كل النقاط المضيئة في صور المحرك (8 مكوّنات) لتفتح مرحلة المطابقة، ثم اختر اسم كل صورة واضغط «تحقق من المطابقة» قبل التسليم.';
  hint2 text := 'افحص النقاط الثلاث كلها أولًا، ثم استخدم نتائج الفحص للتشخيص. في الإصلاح أزل الفلتر القديم أولًا ثم ركّب البديل الصحيح، ولا تنسَ الإقرار بملاحظة السلامة.';
begin
  -- المجال (يُنشأ في بيئات الاختبار إن لم يكن موجودًا، ولا يُعدّل مجالًا قائمًا)
  select id into v_dom from domains where slug = 'agricultural-engineering';
  if v_dom is null then
    insert into domains(slug, name_ar, position)
    values ('agricultural-engineering', 'الهندسة الزراعية', coalesce((select max(position) + 1 from domains), 0))
    returning id into v_dom;
  end if;

  -- الغرفة المستقلة: البحث بالـ slug ثم بالعنوان ثم الإنشاء
  select id into r from rooms where slug = 'tractor-workshop-first-day';
  if r is null then
    select id into r from rooms where title = 'أول يوم في ورشة صيانة الجرارات' order by created_at, id limit 1;
  end if;

  if r is null then
    insert into rooms(domain_id, path_id, module_id, slug, title, description, cover_url, difficulty, est_minutes, completion_points, position, published, access_status)
    values (v_dom, null, null, 'tractor-workshop-first-day', 'أول يوم في ورشة صيانة الجرارات', v_room_desc,
            '/labs/workshop-safety/scene-mechanical.webp', 'easy', 25, 20,
            coalesce((select max(position) + 1 from rooms), 1), true, 'open')
    returning id into r;
  else
    update rooms
    set domain_id = coalesce(domain_id, v_dom),
        slug = 'tractor-workshop-first-day',
        title = 'أول يوم في ورشة صيانة الجرارات',
        description = v_room_desc,
        cover_url = coalesce(nullif(cover_url, ''), '/labs/workshop-safety/scene-mechanical.webp'),
        difficulty = 'easy',
        est_minutes = 25,
        completion_points = greatest(coalesce(completion_points, 20), 20),
        published = true,
        access_status = 'open'
    where id = r;
  end if;

  -- المهمة 1: تعرّف على محرك الجرار
  select id into t from tasks where room_id = r and position = 1 order by id limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, hint, kind, points, main_answer, lab_type, lab_config)
    values (r, 1, 'تعرّف على محرك الجرار', body1, hint1, 'lab', 20, true, 'tractor_workshop', cfg1 || jsonb_build_object('flag', true))
    returning id into t;
  else
    update tasks
    set position = 1,
        title = 'تعرّف على محرك الجرار',
        body = body1,
        hint = hint1,
        kind = 'lab',
        points = 20,
        main_answer = true,
        lab_type = 'tractor_workshop',
        lab_config = cfg1 || jsonb_build_object('flag', true)
    where id = t;
  end if;
  insert into task_answers(task_id, answer, lab_key)
  values (t, flag1, key1)
  on conflict (task_id) do update
  set answer = excluded.answer, lab_key = excluded.lab_key;

  -- المهمة 2: بلاغ عطل — الجرار لا يعمل
  select id into t from tasks where room_id = r and position = 2 order by id limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, hint, kind, points, main_answer, lab_type, lab_config)
    values (r, 2, 'بلاغ عطل — الجرار لا يعمل', body2, hint2, 'lab', 60, true, 'tractor_workshop', cfg2 || jsonb_build_object('flag', true))
    returning id into t;
  else
    update tasks
    set position = 2,
        title = 'بلاغ عطل — الجرار لا يعمل',
        body = body2,
        hint = hint2,
        kind = 'lab',
        points = 60,
        main_answer = true,
        lab_type = 'tractor_workshop',
        lab_config = cfg2 || jsonb_build_object('flag', true)
    where id = t;
  end if;
  insert into task_answers(task_id, answer, lab_key)
  values (t, flag2, key2)
  on conflict (task_id) do update
  set answer = excluded.answer, lab_key = excluded.lab_key;
end $mig$;
