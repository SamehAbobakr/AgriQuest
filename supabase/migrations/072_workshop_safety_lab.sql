-- 072: ترقية المهمة الخامسة (اكتشف مخاطر الورشة) إلى مختبر السلامة التفاعلي ذي المراحل الثلاث.
-- يتضمن: تحقق مستقل لكل مرحلة + تحديد مكان الخطأ بدقة + تحقق نهائي وإصدار العلم.
-- يحافظ تمامًا على محتوى الغرفة والمهام 1 إلى 4 كما هي دون أي تعديل.
-- آمن للإعادة (idempotent).

-- 1) السماح بنوع المختبر الجديد workshop_safety
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (
  lab_type is null or lab_type in (
    'image_match','drag_drop','multiple_choice','calc','diagnosis','simulation',
    'hotspots','tractor','engine','receiving','factory','watercards','pathfinder',
    'pcbuild','workshop_safety'
  )
);

-- 2) دالة مساعدة لتقييم إجابات مختبر السلامة وإرجاع تفاصيل الأخطاء بدون تسريب مفاتيح الإجابة
create or replace function _ws_eval(p_key jsonb, p_response jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  e record;
  pin jsonb;
  v_ok boolean;
  v_reason text;
  v_inspect jsonb := '{}'::jsonb;
  v_ppe jsonb := '{}'::jsonb;
  v_emerg jsonb := '{}'::jsonb;
  ok_inspect boolean := true;
  ok_ppe boolean := true;
  ok_emerg boolean := true;
begin
  -- مرحلة 1: جولة التفتيش (Hotspots)
  if jsonb_typeof(p_key->'inspect') <> 'object' then
    ok_inspect := false;
  else
    for e in select key, value from jsonb_each(p_key->'inspect') loop
      pin := case when jsonb_typeof(p_response->'inspect') = 'object' then p_response->'inspect'->e.key else null end;
      v_ok := false;
      v_reason := 'missing';
      if pin is not null and jsonb_typeof(pin) = 'object' and nullif(pin->>'scene', '') is not null then
        if (pin->>'scene') is distinct from (e.value->>'scene') then
          v_reason := 'wrong_scene';
        else
          begin
            if ((pin->>'x')::numeric between (e.value->>'x')::numeric and (e.value->>'x')::numeric + (e.value->>'w')::numeric)
               and ((pin->>'y')::numeric between (e.value->>'y')::numeric and (e.value->>'y')::numeric + (e.value->>'h')::numeric) then
              v_ok := true;
              v_reason := 'ok';
            else
              v_reason := 'off_target';
            end if;
          exception when others then
            v_reason := 'off_target';
          end;
        end if;
      end if;
      if not v_ok then ok_inspect := false; end if;
      v_inspect := v_inspect || jsonb_build_object(e.key, jsonb_build_object('ok', v_ok, 'reason', v_reason));
    end loop;
  end if;

  -- مرحلة 2: الوقاية والمخاطر (PPE)
  if jsonb_typeof(p_key->'ppe') <> 'object' then
    ok_ppe := false;
  else
    for e in select key, value from jsonb_each_text(p_key->'ppe') loop
      v_reason := case when jsonb_typeof(p_response->'ppe') = 'object' then nullif(p_response->'ppe'->>e.key, '') else null end;
      if v_reason is null then
        v_ok := false;
        v_reason := 'missing';
      elsif v_reason = e.value then
        v_ok := true;
        v_reason := 'ok';
      else
        v_ok := false;
        v_reason := 'wrong';
      end if;
      if not v_ok then ok_ppe := false; end if;
      v_ppe := v_ppe || jsonb_build_object(e.key, jsonb_build_object('ok', v_ok, 'reason', v_reason));
    end loop;
  end if;

  -- مرحلة 3: الاستجابة للطوارئ (Emergency)
  if jsonb_typeof(p_key->'emergency') <> 'object' then
    ok_emerg := false;
  else
    for e in select key, value from jsonb_each_text(p_key->'emergency') loop
      v_reason := case when jsonb_typeof(p_response->'emergency') = 'object' then nullif(p_response->'emergency'->>e.key, '') else null end;
      if v_reason is null then
        v_ok := false;
        v_reason := 'missing';
      elsif v_reason = e.value then
        v_ok := true;
        v_reason := 'ok';
      else
        v_ok := false;
        v_reason := 'wrong';
      end if;
      if not v_ok then ok_emerg := false; end if;
      v_emerg := v_emerg || jsonb_build_object(e.key, jsonb_build_object('ok', v_ok, 'reason', v_reason));
    end loop;
  end if;

  return jsonb_build_object(
    'all_ok', ok_inspect and ok_ppe and ok_emerg,
    'stage_ok', jsonb_build_object('inspect', ok_inspect, 'ppe', ok_ppe, 'emergency', ok_emerg),
    'inspect', v_inspect,
    'ppe', v_ppe,
    'emergency', v_emerg
  );
end $$;

-- 3) تحديث submit_lab لدعم:
--    - التحقق المستقل لكل مرحلة عبر p_response->>'check_stage' (لا يسجل محاولة ولا يكشف مفتاح الإجابة)
--    - التحقق النهائي لجميع المراحل مع إرجاع details لتوضيح مكان كل خطأ
do $fn$
declare
  d text;
  anchor_early text := $tok$if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then$tok$;
  anchor_case text := $tok$when 'hotspots' then$tok$;
  anchor_ret text := $tok$return _record(uid, t, false)$tok$;
  new_early text := $new$-- workshop_safety: per-stage instant feedback (records nothing, never exposes answer key)
  if t.lab_type = 'workshop_safety' and jsonb_exists(p_response, 'check_stage') then
    declare
      ws_st text := p_response->>'check_stage';
      ws_ev jsonb := _ws_eval(k, p_response);
    begin
      if ws_st not in ('inspect', 'ppe', 'emergency') then
        raise exception 'invalid stage';
      end if;
      return jsonb_build_object(
        'stage', ws_st,
        'stage_ok', coalesce((ws_ev->'stage_ok'->>ws_st)::boolean, false),
        'items', coalesce(ws_ev->ws_st, '{}'::jsonb)
      );
    end;
  end if;
  if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then$new$;
  new_case text := $new$when 'workshop_safety' then
      ok := coalesce((_ws_eval(k, p_response)->>'all_ok')::boolean, false);
    when 'hotspots' then$new$;
  new_ret text := $new$return _record(uid, t, false)
    || jsonb_build_object('explanation', null)
    || case when t.lab_type = 'workshop_safety'
         then jsonb_build_object('details', _ws_eval(k, p_response))
         else '{}'::jsonb end;$new$;
  old_ret_block text;
begin
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);

  -- أزل نسخة قديمة من فرع workshop_safety إن وُجدت ليكون الملف آمنًا للإعادة والتحديث
  if position($tok$check_stage$tok$ in d) = 0 then
    if position(anchor_early in d) = 0 then
      raise exception '072: مرساة watercards غير موجودة داخل submit_lab';
    end if;
    d := replace(d, anchor_early, new_early);
  end if;

  if position($tok$when 'workshop_safety' then$tok$ in d) > 0 then
    d := regexp_replace(d, $re$when 'workshop_safety' then.*?when 'hotspots' then$re$, new_case, 's');
  else
    if position(anchor_case in d) = 0 then
      raise exception '072: فرع hotspots غير موجود داخل submit_lab';
    end if;
    d := replace(d, anchor_case, new_case);
  end if;

  if position($tok$'details'$tok$ in d) = 0 then
    old_ret_block := $tok$return _record(uid, t, false)
    || jsonb_build_object('explanation', null);$tok$;
    if position(old_ret_block in d) > 0 then
      d := replace(d, old_ret_block, new_ret);
    elsif position(anchor_ret in d) > 0 then
      d := regexp_replace(d, $re$return _record\(uid, t, false\)[\s\S]*?;$re$, new_ret);
    else
      raise exception '072: مرساة return _record(false) غير موجودة داخل submit_lab';
    end if;
  end if;

  execute d;
end $fn$;

-- 4) تحديث المهمة الخامسة فقط داخل غرفة السلامة والتعرف على الورشة
do $mig$
declare
  r uuid;
  t uuid;
  cfg jsonb := $cfg${
    "flag": true,
    "hero_url": "/labs/workshop-safety/hero.webp",
    "ppe_banner_url": "/labs/workshop-safety/scene-ppe.webp",
    "emergency_banner_url": "/labs/workshop-safety/scene-emergency.webp",
    "scenes": [
      {
        "id": "mechanical",
        "title": "منطقة الصيانة الميكانيكية",
        "short": "الصيانة الميكانيكية",
        "zone": "الجرار والمحرك",
        "image_url": "/labs/workshop-safety/scene-mechanical.webp",
        "alt": "جرار زراعي داخل الورشة مع كشف البكرة والسير وغطاء الحماية ملقى على الأرض"
      },
      {
        "id": "electrical",
        "title": "منطقة الكهرباء والقياس",
        "short": "الكهرباء والقياس",
        "zone": "طاولة التوصيلات",
        "image_url": "/labs/workshop-safety/scene-electrical.webp",
        "alt": "كابل كهربائي تالف ومكشوف النحاس على طاولة عمل معدنية بجانب جهاز قياس ومفكات"
      },
      {
        "id": "sparks",
        "title": "منطقة اللحام والجلخ",
        "short": "الجلخ والشرر",
        "zone": "حجر الجلخ",
        "image_url": "/labs/workshop-safety/scene-sparks.webp",
        "alt": "شرر متطاير من حجر جلخ ثابت نحو عبوة وقود حمراء وخرق ملوثة بالزيت"
      },
      {
        "id": "ppe",
        "title": "طاولة معدات الوقاية الشخصية",
        "short": "معدات الوقاية",
        "zone": "تجهيز PPE",
        "image_url": "/labs/workshop-safety/scene-ppe.webp",
        "alt": "خوذة رأس صفراء ونظارات حماية شفافة وقفازات جلدية وواقيات سمع مرتبة على طاولة خشبية"
      }
    ],
    "prompts": [
      {
        "id": "moving",
        "text": "حدد البكرة والسير المكشوفين (الأجزاء الدوارة) في محرك الجرار"
      },
      {
        "id": "wires",
        "text": "حدد الأسلاك الكهربائية التالفة والمكشوفة على طاولة العمل"
      },
      {
        "id": "sparks",
        "text": "حدد منطقة الشرر المتطاير المتجه نحو عبوة الوقود"
      },
      {
        "id": "eyes",
        "text": "من طاولة معدات الوقاية، اختر نظارات حماية العين المناسبة للرايش والشظايا"
      }
    ],
    "ppe": [
      {
        "id": "eye_metal",
        "tag": "حماية العين",
        "prompt": "ما معدة الوقاية المناسبة لحماية العين من الشظايا والرايش المعدني؟",
        "options": [
          { "id": "safety_glasses", "text": "نظارات السلامة المخصصة للعمل" },
          { "id": "reading_glasses", "text": "النظارة الطبية العادية" },
          { "id": "ear_muffs", "text": "واقيات السمع" },
          { "id": "gloves", "text": "القفازات الجلدية فقط" }
        ]
      },
      {
        "id": "rotating_gloves",
        "tag": "الأجزاء الدوارة",
        "prompt": "لماذا يُحذر من ارتداء القفازات الفضفاضة بالقرب من الأجزاء الدوارة؟",
        "options": [
          { "id": "pull_in", "text": "لأنها تزيد خطر الانجذاب والانسحاب داخل الماكينة" },
          { "id": "color", "text": "لأن لونها يشتت انتباه المشرف" },
          { "id": "noise", "text": "لأنها ترفع مستوى الضوضاء داخل الورشة" },
          { "id": "rust", "text": "لأنها تسبب صدأ البكرات المعدنية" }
        ]
      },
      {
        "id": "noise_ppe",
        "tag": "مخاطر الضوضاء",
        "prompt": "ما وسيلة الحماية المناسبة عند العمل في منطقة مرتفعة الضوضاء؟",
        "options": [
          { "id": "boots", "text": "حذاء الأمان" },
          { "id": "ear_prot", "text": "واقيات السمع" },
          { "id": "helmet", "text": "الخوذة فقط" },
          { "id": "glasses", "text": "نظارات الحماية" }
        ]
      },
      {
        "id": "head_ppe",
        "tag": "حماية الرأس",
        "prompt": "ما المعدة الأساسية لحماية الرأس من خطر سقوط الأجسام أو العوائق العلوية؟",
        "options": [
          { "id": "helmet", "text": "خوذة الرأس (Hard Hat)" },
          { "id": "gloves", "text": "القفازات الواقية" },
          { "id": "ear_prot", "text": "واقيات السمع" },
          { "id": "apron", "text": "مئزر قماشي عادي" }
        ]
      },
      {
        "id": "hot_surfaces",
        "tag": "المخاطر الحرارية",
        "prompt": "ما الخطر الأساسي من لمس أجزاء المحرك أو العادم أو المعادن الساخنة حتى بعد التوقف؟",
        "options": [
          { "id": "burns", "text": "خطر الحروق الحرارية" },
          { "id": "shock", "text": "الصعق الكهربائي المباشر" },
          { "id": "slip", "text": "الانزلاق على الأرضية" },
          { "id": "none", "text": "لا يوجد خطر بعد توقف المحرك" }
        ]
      }
    ],
    "emergency": [
      {
        "id": "shock",
        "tag": "صعق كهربائي",
        "prompt": "تعرض أحد الموجودين لصعق كهربائي قرب معدة موصلة بالتيار. ما التصرف الصحيح أولًا؟",
        "options": [
          { "id": "touch_pull", "text": "اسحبه بيدك فورًا لإبعاده عن السلك" },
          { "id": "cut_power", "text": "لا تلمس المصاب، وافصل الكهرباء من مكان آمن ثم اطلب المساعدة" },
          { "id": "pour_water", "text": "رش ماءً باردًا لتبريد المنطقة" },
          { "id": "ignore", "text": "أكمل العمل حتى تنتهي المهمة" }
        ]
      },
      {
        "id": "spark_flammable",
        "tag": "شرر ومواد قابلة للاشتعال",
        "prompt": "لاحظت تطاير شرر من حجر جلخ بالقرب من عبوة وقود وخرق ملوثة بالزيت. ماذا تفعل؟",
        "options": [
          { "id": "stop_report", "text": "أوقف العمل وفق إجراءات الورشة وحذّر الموجودين وأبلغ المشرف" },
          { "id": "remove_while_on", "text": "حاول إزالة العبوة بيدك أثناء استمرار تشغيل الحجر" },
          { "id": "speed_up", "text": "أسرع في إنهاء الجلخ قبل حدوث أي مشكلة" },
          { "id": "cover_rag", "text": "غطِّ الشرر بقطعة القماش الملوثة بالزيت" }
        ]
      },
      {
        "id": "elec_fire",
        "tag": "حريق كهربائي",
        "prompt": "نشب حريق كهربائي قرب لوحة التوزيع بالورشة. أي تصرف ممنوع تمامًا؟",
        "options": [
          { "id": "use_water", "text": "استخدام الماء لإطفاء الحريق الكهربائي" },
          { "id": "warn_others", "text": "تحذير الموجودين في الورشة" },
          { "id": "evacuate", "text": "اتباع مسار الإخلاء المعتمد" },
          { "id": "call_help", "text": "إبلاغ المشرف وطلب الدفاع المدني" }
        ]
      },
      {
        "id": "resume_work",
        "tag": "بعد معالجة الخطر",
        "prompt": "متى يُسمح باستئناف العمل داخل الورشة بعد الإبلاغ عن خطر أو عطل؟",
        "options": [
          { "id": "verify_safe", "text": "بعد تحقق المسؤول المختص من معالجة الخطر وعودة وسائل الحماية وتسجيل الملاحظة" },
          { "id": "immediately", "text": "فورًا بمجرد ابتعاد المتدرب عن المكان" },
          { "id": "no_report", "text": "دون إبلاغ المشرف ما دامت الماكينة تعمل" },
          { "id": "remove_guard", "text": "بعد إزالة حواجز الحماية لتسهيل العمل" }
        ]
      }
    ]
  }$cfg$::jsonb;
  ans_key jsonb := $key${
    "inspect": {
      "moving": { "scene": "mechanical", "x": 30, "y": 31, "w": 25, "h": 33 },
      "wires":  { "scene": "electrical", "x": 49, "y": 39, "w": 33, "h": 41 },
      "sparks": { "scene": "sparks",     "x": 36, "y": 28, "w": 46, "h": 35 },
      "eyes":   { "scene": "ppe",        "x": 56, "y": 15, "w": 31, "h": 30 }
    },
    "ppe": {
      "eye_metal": "safety_glasses",
      "rotating_gloves": "pull_in",
      "noise_ppe": "ear_prot",
      "head_ppe": "helmet",
      "hot_surfaces": "burns"
    },
    "emergency": {
      "shock": "cut_power",
      "spark_flammable": "stop_report",
      "elec_fire": "use_water",
      "resume_work": "verify_safe"
    },
    "explanation": "ممتاز! اكتشفت جميع المخاطر الأساسية (الأجزاء الدوارة المكشوفة، والأسلاك التالفة، والشرر قرب المواد القابلة للاشتعال)، واخترت معدات الوقاية المناسبة، وتصرفت وفق تسلسل الاستجابة الآمنة في حالات الطوارئ."
  }$key$::jsonb;
begin
  select id into r from rooms where slug = 'agri-eng-workshop-safety';
  if r is null then
    raise exception '072: الغرفة agri-eng-workshop-safety غير موجودة';
  end if;

  select id into t from tasks where room_id = r and position = 5 order by id limit 1;
  if t is null then
    raise exception '072: المهمة الخامسة غير موجودة في غرفة السلامة';
  end if;

  if not exists (select 1 from tasks where id = t and title = 'اكتشف مخاطر الورشة') then
    raise exception '072: المهمة الخامسة لا تطابق «اكتشف مخاطر الورشة»';
  end if;

  update tasks
  set
    body = $body$## جولة مفتش السلامة (3 مراحل عملية)
طبّق ما تعلّمته في المهام الأربع داخل مختبر عملي واقعي مكوّن من ثلاث مراحل، مع **تحقق مستقل لكل مرحلة** لمعرفة مكان أي خطأ وتصحيحه، ثم **تحقق نهائي** لإصدار العلم:

1. **جولة التفتيش:** افحص صور الورشة الحقيقية الأربع وحدد مواضع المخاطر ومعدة حماية العين المناسبة.
2. **الوقاية والمخاطر:** اختر معدة الوقاية أو التوصيف الصحيح لكل موقف داخل الورشة.
3. **الاستجابة للطوارئ:** اتخذ القرار الآمن عند وقوع صعق كهربائي أو تطاير شرر أو حريق كهربائي أو عند استئناف العمل.

بعد إكمال المراحل الثلاث واجتياز **التحقق النهائي** بنجاح، سيظهر لك العلم لإدخاله في خانة الإجابة.$body$,
    hint = 'استخدم زر «تحقق من هذه المرحلة» داخل كل مرحلة لمعرفة إن كان لديك أي خطأ قبل الضغط على زر «التحقق النهائي وإصدار العلم».',
    lab_type = 'workshop_safety',
    lab_config = cfg
  where id = t;

  insert into task_answers(task_id, answer, lab_key)
  values (t, 'AQ{WORKSHOP_SAFETY_INSPECTOR}', ans_key)
  on conflict (task_id) do update
  set answer = excluded.answer, lab_key = excluded.lab_key;
end $mig$;
