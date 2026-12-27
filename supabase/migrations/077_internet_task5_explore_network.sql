-- 077: إضافة المهمة الخامسة «اكتشف الشبكة (Explore the Network)» في غرفة الإنترنت والشبكات.
-- مختبر تفاعلي للمبتدئين: 4 تحديات (100 نقطة) لكل تحدٍ تحقق مستقل + اختبار نهائي لإصدار العلم.
-- يحافظ على المهام 1–4 كما هي، وآمن للإعادة (idempotent).

-- 1) السماح بنوع المختبر الجديد explore_network
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (
  lab_type is null or lab_type in (
    'image_match','drag_drop','multiple_choice','calc','diagnosis','simulation',
    'hotspots','tractor','engine','receiving','factory','watercards','pathfinder',
    'pcbuild','workshop_safety','explore_network'
  )
);

-- 2) دالة تقييم مختبر «اكتشف الشبكة»: ترجع تفاصيل صحة كل عنصر بدون تسريب مفتاح الإجابة
create or replace function _en_eval(p_key jsonb, p_response jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  k jsonb := coalesce(p_key, '{}'::jsonb);
  r jsonb := coalesce(p_response, '{}'::jsonb);
  e record;
  v text;
  arr jsonb;
  items_devices jsonb := '{}'::jsonb;
  items_ip jsonb := '{}'::jsonb;
  items_route jsonb := '{}'::jsonb;
  items_problem jsonb := '{}'::jsonb;
  items_final jsonb := '{}'::jsonb;
  ok_devices boolean := true;
  ok_ip boolean := true;
  ok_route boolean := true;
  ok_problem boolean := true;
  ok_final boolean := true;
  has_devices boolean := false;
  has_ip boolean := false;
  has_route boolean := false;
  has_problem boolean := false;
  has_final boolean := false;
begin
  -- التحدي 1: مكونات الشبكة (سحب أسماء الأجهزة إلى الصور + مطابقة الوظائف)
  if jsonb_typeof(k->'devices'->'slots') = 'object' then
    for e in select key, value from jsonb_each_text(k->'devices'->'slots') loop
      has_devices := true;
      v := case when jsonb_typeof(r->'devices'->'slots') = 'object'
                then nullif(r->'devices'->'slots'->>e.key, '') else null end;
      if v is null then
        items_devices := items_devices || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_devices := false;
      elsif v = e.value then
        items_devices := items_devices || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_devices := items_devices || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_devices := false;
      end if;
    end loop;
  else
    ok_devices := false;
  end if;
  if jsonb_typeof(k->'devices'->'functions') = 'object' then
    for e in select key, value from jsonb_each_text(k->'devices'->'functions') loop
      has_devices := true;
      v := case when jsonb_typeof(r->'devices'->'functions') = 'object'
                then nullif(r->'devices'->'functions'->>e.key, '') else null end;
      if v is null then
        items_devices := items_devices || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_devices := false;
      elsif v = e.value then
        items_devices := items_devices || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_devices := items_devices || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_devices := false;
      end if;
    end loop;
  else
    ok_devices := false;
  end if;
  ok_devices := ok_devices and has_devices;

  -- التحدي 2: عناوين IP
  if jsonb_typeof(k->'ip') = 'object' then
    for e in select key, value from jsonb_each_text(k->'ip') loop
      has_ip := true;
      v := case when jsonb_typeof(r->'ip') = 'object' then nullif(r->'ip'->>e.key, '') else null end;
      if v is null then
        items_ip := items_ip || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_ip := false;
      elsif v = e.value then
        items_ip := items_ip || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_ip := items_ip || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_ip := false;
      end if;
    end loop;
  else
    ok_ip := false;
  end if;
  ok_ip := ok_ip and has_ip;

  -- التحدي 3: رحلة البيانات (ترتيب المراحل + سؤال الحزم)
  if jsonb_typeof(k->'route') = 'object' and jsonb_typeof(k->'route'->'order') = 'array' then
    has_route := true;
    arr := case when jsonb_typeof(r->'route'->'order') = 'array' then r->'route'->'order' else null end;
    if arr is null then
      items_route := items_route || jsonb_build_object('order', jsonb_build_object('ok', false, 'reason', 'missing'));
      ok_route := false;
    elsif arr = k->'route'->'order' then
      items_route := items_route || jsonb_build_object('order', jsonb_build_object('ok', true, 'reason', 'ok'));
    else
      items_route := items_route || jsonb_build_object('order', jsonb_build_object('ok', false, 'reason', 'wrong_order'));
      ok_route := false;
    end if;
  else
    ok_route := false;
  end if;
  if jsonb_typeof(k->'route'->'packets') = 'string' then
    has_route := true;
    v := case when jsonb_typeof(r->'route') = 'object' then nullif(r->'route'->>'packets', '') else null end;
    if v is null then
      items_route := items_route || jsonb_build_object('packets', jsonb_build_object('ok', false, 'reason', 'missing'));
      ok_route := false;
    elsif v = k->'route'->>'packets' then
      items_route := items_route || jsonb_build_object('packets', jsonb_build_object('ok', true, 'reason', 'ok'));
    else
      items_route := items_route || jsonb_build_object('packets', jsonb_build_object('ok', false, 'reason', 'wrong'));
      ok_route := false;
    end if;
  else
    ok_route := false;
  end if;
  ok_route := ok_route and has_route;

  -- التحدي 4: اكتشف المشكلة
  if jsonb_typeof(k->'problem') = 'object' then
    for e in select key, value from jsonb_each_text(k->'problem') loop
      has_problem := true;
      v := case when jsonb_typeof(r->'problem') = 'object' then nullif(r->'problem'->>e.key, '') else null end;
      if v is null then
        items_problem := items_problem || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_problem := false;
      elsif v = e.value then
        items_problem := items_problem || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_problem := items_problem || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_problem := false;
      end if;
    end loop;
  else
    ok_problem := false;
  end if;
  ok_problem := ok_problem and has_problem;

  -- الاختبار النهائي
  if jsonb_typeof(k->'final') = 'object' then
    for e in select key, value from jsonb_each_text(k->'final') loop
      has_final := true;
      v := case when jsonb_typeof(r->'final') = 'object' then nullif(r->'final'->>e.key, '') else null end;
      if v is null then
        items_final := items_final || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_final := false;
      elsif v = e.value then
        items_final := items_final || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_final := items_final || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_final := false;
      end if;
    end loop;
  else
    ok_final := false;
  end if;
  ok_final := ok_final and has_final;

  return jsonb_build_object(
    'all_ok', ok_devices and ok_ip and ok_route and ok_problem and ok_final,
    'stage_ok', jsonb_build_object(
      'devices', ok_devices,
      'ip', ok_ip,
      'route', ok_route,
      'problem', ok_problem,
      'final', ok_final
    ),
    'devices', items_devices,
    'ip', items_ip,
    'route', items_route,
    'problem', items_problem,
    'final', items_final
  );
end $$;

-- 3) تحديث submit_lab لدعم:
--    - التحقق المستقل لكل تحدٍ عبر p_response->>'check_stage' (لا يسجل محاولة ولا يكشف مفتاح الإجابة)
--    - التحقق النهائي لجميع التحديات والاختبار النهائي مع إرجاع details لتحديد الأخطاء
do $fn$
declare
  d text;
  anchor_early text := $tok$if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then$tok$;
  new_early text := $new$-- explore_network: per-challenge instant feedback (records nothing, never exposes answer key)
  if t.lab_type = 'explore_network' and jsonb_exists(p_response, 'check_stage') then
    declare
      en_st text := p_response->>'check_stage';
      en_ev jsonb := _en_eval(k, p_response);
    begin
      if en_st not in ('devices', 'ip', 'route', 'problem') then
        raise exception 'invalid stage';
      end if;
      return jsonb_build_object(
        'stage', en_st,
        'stage_ok', coalesce((en_ev->'stage_ok'->>en_st)::boolean, false),
        'items', coalesce(en_ev->en_st, '{}'::jsonb)
      );
    end;
  end if;
$new$;
  anchor_case text := $tok$when 'hotspots' then$tok$;
  new_case text := $new$when 'explore_network' then
      ok := coalesce((_en_eval(k, p_response)->>'all_ok')::boolean, false);
    when 'hotspots' then$new$;
  anchor_details text := $tok$'details', _ws_eval(k, p_response)$tok$;
begin
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);

  if position($tok$'explore_network: per-challenge instant feedback'$tok$ in d) = 0 then
    if position(anchor_early in d) = 0 then
      raise exception '077: مرساة watercards غير موجودة داخل submit_lab';
    end if;
    d := replace(d, anchor_early, new_early || anchor_early);
  end if;

  if position($tok$when 'explore_network' then$tok$ in d) = 0 then
    if position(anchor_case in d) = 0 then
      raise exception '077: فرع hotspots غير موجود داخل submit_lab';
    end if;
    d := replace(d, anchor_case, new_case);
  end if;

  if position($tok$'details', _en_eval(k, p_response)$tok$ in d) = 0 then
    if position(anchor_details in d) = 0 then
      raise exception '077: تفاصيل workshop_safety غير موجودة داخل submit_lab';
    end if;
    d := regexp_replace(
      d,
      $re$when\s+t\.lab_type\s*=\s*'workshop_safety'\s+then\s+jsonb_build_object\('details',\s*_ws_eval\(k,\s*p_response\)\)(\s*else)$re$,
      $rep$when t.lab_type = 'workshop_safety' then jsonb_build_object('details', _ws_eval(k, p_response))
         when t.lab_type = 'explore_network' then jsonb_build_object('details', _en_eval(k, p_response))\1$rep$,
      'g'
    );
    if position($tok$'details', _en_eval(k, p_response)$tok$ in d) = 0 then
      raise exception '077: تعذر تحديث تفاصيل الأخطاء داخل submit_lab';
    end if;
  end if;

  execute d;
end $fn$;

-- 4) إضافة/تحديث المهمة الخامسة في غرفة الإنترنت والشبكات
do $mig$
declare
  r uuid;
  t uuid;
  existing_title text;
  task_body text;
  task_hint text;
  cfg jsonb := $cfg${
    "flag": true,
    "challenges": [
      {
        "id": "devices",
        "title": "تعرّف على مكونات الشبكة",
        "short": "مكونات الشبكة",
        "points": 25,
        "intro": "في شبكة المعمل أجهزة مختلفة لكل منها وظيفة. اسحب اسم الجهاز إلى الصورة المناسبة، ثم اختر وظيفته الصحيحة."
      },
      {
        "id": "ip",
        "title": "عناوين IP",
        "short": "عناوين IP",
        "points": 25,
        "intro": "كل جهاز على الشبكة له عنوان IP خاص به، مثل رقم المنزل الذي يميزه عن غيره. اقرأ العناوين في الصورة ثم أجب عن السؤالين."
      },
      {
        "id": "route",
        "title": "رحلة البيانات",
        "short": "رحلة البيانات",
        "points": 30,
        "intro": "عندما ترسل ملفًا، لا ينتقل كقطعة واحدة؛ بل يُقسَّم إلى أجزاء صغيرة تسمى الحزم (Packets) وتنتقل عبر الشبكة ثم يُعاد تجميعها في الجهاز الآخر."
      },
      {
        "id": "problem",
        "title": "اكتشف المشكلة",
        "short": "اكتشف المشكلة",
        "points": 20,
        "intro": "عند تعطل الاتصال، ابدأ دائمًا بأبسط احتمال وأقربه إلى الجهاز: هل الجهاز متصل بالشبكة أصلًا قبل فحص الطابعة نفسها؟"
      }
    ],
    "devices": [
      { "id": "computer", "name": "الكمبيوتر", "en": "Computer", "art": "computer" },
      { "id": "router", "name": "الراوتر", "en": "Router", "art": "router" },
      { "id": "switch", "name": "السويتش", "en": "Switch", "art": "switch" },
      { "id": "printer", "name": "الطابعة الشبكية", "en": "Network Printer", "art": "printer" }
    ],
    "device_slots": [
      { "id": "slot1", "art": "router", "alt": "جهاز صغير بهوائيان يستقبل إشارة الإنترنت" },
      { "id": "slot2", "art": "computer", "alt": "جهاز كمبيوتر بشاشة ولوحة مفاتيح" },
      { "id": "slot3", "art": "switch", "alt": "جهاز مستطيل به منافذ متعددة لتوصيل أجهزة الشبكة" },
      { "id": "slot4", "art": "printer", "alt": "طابعة مكتبية مشتركة على الشبكة" }
    ],
    "device_functions": [
      { "id": "fn_computer", "text": "جهاز يستخدمه المستخدم لفتح الملفات وإرسال البيانات واستقبالها." },
      { "id": "fn_router", "text": "يربط الشبكة الداخلية بشبكات أخرى (مثل الإنترنت) ويوجّه البيانات بينها." },
      { "id": "fn_switch", "text": "يربط أجهزة الشبكة المحلية (LAN) معًا وينقل البيانات بينها." },
      { "id": "fn_printer", "text": "جهاز مشترك على الشبكة لطباعة المستندات من أي كمبيوتر." }
    ],
    "ip": {
      "computers": [
        { "id": "a", "name": "الكمبيوتر A", "ip": "192.168.1.10" },
        { "id": "b", "name": "الكمبيوتر B", "ip": "192.168.1.11" },
        { "id": "c", "name": "الكمبيوتر C", "ip": "192.168.1.12" }
      ],
      "questions": [
        {
          "id": "b_ip",
          "prompt": "ما عنوان IP الخاص بالكمبيوتر B؟",
          "options": [
            { "id": "ip10", "text": "192.168.1.10" },
            { "id": "ip11", "text": "192.168.1.11" },
            { "id": "ip12", "text": "192.168.1.12" },
            { "id": "ip1", "text": "192.168.1.1" }
          ]
        },
        {
          "id": "c_device",
          "prompt": "أي جهاز يحمل العنوان 192.168.1.12؟",
          "options": [
            { "id": "a", "text": "الكمبيوتر A" },
            { "id": "b", "text": "الكمبيوتر B" },
            { "id": "c", "text": "الكمبيوتر C" }
          ]
        }
      ]
    },
    "route": {
      "steps": [
        { "id": "receive", "text": "استقبال البيانات وإعادة تجميع الملف" },
        { "id": "send", "text": "إرسال البيانات عبر الشبكة مقسّمة إلى حزم (Packets)" },
        { "id": "file", "text": "اختيار الملف المراد إرساله" }
      ],
      "packets_question": {
        "id": "packets",
        "prompt": "كيف تنتقل البيانات الكبيرة عبر الشبكة؟",
        "options": [
          { "id": "whole", "text": "تُرسل دفعة واحدة كما هي" },
          { "id": "parts", "text": "تُقسَّم إلى أجزاء صغيرة تسمى الحزم (Packets)" },
          { "id": "images", "text": "تتحول إلى صور" }
        ]
      }
    },
    "problem": {
      "scenario": "الكمبيوتر في المعمل متصل بالكهرباء ويعمل بشكل طبيعي، لكنه لا يستطيع الوصول إلى الطابعة الشبكية. ما أول شيء يجب أن تتحقق منه؟",
      "options": [
        { "id": "connection", "text": "اتصال الجهاز بالشبكة" },
        { "id": "ink", "text": "مستوى الحبر في الطابعة" },
        { "id": "disk", "text": "المساحة الفارغة على القرص" }
      ]
    },
    "final_questions": [
      {
        "id": "f1",
        "prompt": "ما الجهاز الذي يربط الأجهزة داخل الشبكة المحلية (LAN)؟",
        "options": [
          { "id": "switch", "text": "السويتش (Switch)" },
          { "id": "printer", "text": "الطابعة" },
          { "id": "monitor", "text": "الشاشة" }
        ]
      },
      {
        "id": "f2",
        "prompt": "ماذا يسمى العنوان الذي يحدد هوية الجهاز داخل شبكة IP؟",
        "options": [
          { "id": "ip", "text": "عنوان IP" },
          { "id": "filename", "text": "اسم الملف" },
          { "id": "foldername", "text": "اسم المجلد" }
        ]
      },
      {
        "id": "f3",
        "prompt": "ماذا نسمي الأجزاء الصغيرة التي تُقسَّم إليها البيانات أثناء نقلها؟",
        "options": [
          { "id": "packets", "text": "الحزم (Packets)" },
          { "id": "folders", "text": "المجلدات" },
          { "id": "browsers", "text": "المتصفحات" }
        ]
      },
      {
        "id": "f4",
        "prompt": "ما وظيفة الراوتر (Router)؟",
        "options": [
          { "id": "routing", "text": "ربط الشبكات وتوجيه البيانات بينها" },
          { "id": "storage", "text": "تخزين الملفات فقط" },
          { "id": "printing", "text": "طباعة المستندات" }
        ]
      }
    ]
  }$cfg$::jsonb;
  ans_key jsonb := $key${
    "devices": {
      "slots": { "slot1": "router", "slot2": "computer", "slot3": "switch", "slot4": "printer" },
      "functions": { "computer": "fn_computer", "router": "fn_router", "switch": "fn_switch", "printer": "fn_printer" }
    },
    "ip": { "b_ip": "ip11", "c_device": "c" },
    "route": { "order": ["file", "send", "receive"], "packets": "parts" },
    "problem": { "first_check": "connection" },
    "final": { "f1": "switch", "f2": "ip", "f3": "packets", "f4": "routing" },
    "explanation": "ممتاز! تعرّفت على مكونات الشبكة، وقرأت عناوين IP، وفهمت كيف تنتقل البيانات في صورة حزم (Packets)، وعرفت أن أول خطوة عند تعطل الاتصال هي التأكد من اتصال الجهاز بالشبكة."
  }$key$::jsonb;
begin
  select id into r from rooms where slug = 'internet-and-networks';
  if r is null then
    select id into r from rooms where slug = 'cf-internet-search';
  end if;
  if r is null then
    select r2.id into r
    from rooms r2
    join modules m on m.id = r2.module_id
    where m.slug = 'computer-fundamentals'
      and translate(lower(r2.title), 'أإآٱىة', 'اااايه') ~ '(انترنت|internet)'
    order by r2.slug
    limit 1;
  end if;
  if r is null then
    raise exception '077: غرفة الإنترنت والشبكات غير موجودة';
  end if;

  task_body := $body$## 1. ما هي الشبكة؟
**الشبكة (Network)** هي مجموعة من الأجهزة المتصلة معًا لتبادل البيانات. داخل معمل الكمبيوتر مثلًا، قد تكون أجهزة الكمبيوتر والطابعة متصلة معًا في **شبكة محلية (LAN)**، ويمكنها أيضًا الاتصال بالإنترنت عبر الراوتر.

## 2. مكونات الشبكة الأساسية
| الجهاز | وظيفته |
| --- | --- |
| **الكمبيوتر (Computer)** | جهاز يستخدمه المستخدم لفتح الملفات وإرسال البيانات واستقبالها. |
| **السويتش (Switch)** | يربط أجهزة الشبكة المحلية (LAN) معًا وينقل البيانات بينها. |
| **الراوتر (Router)** | يربط الشبكة الداخلية بشبكات أخرى (مثل الإنترنت) ويوجّه البيانات بينها. |
| **الطابعة الشبكية (Network Printer)** | جهاز مشترك على الشبكة لطباعة المستندات من أي كمبيوتر. |

> **تذكّر:** السويتش يربط الأجهزة **داخل** الشبكة المحلية، أما الراوتر فيربط شبكتنا **بشبكات أخرى** مثل الإنترنت.

## 3. عناوين IP
لكل جهاز على الشبكة عنوان يسمى **عنوان IP**، مثل: `192.168.1.10`. هذا العنوان يميّز الجهاز عن غيره ويحدد مكانه داخل الشبكة. في المعمل قد تجد:
- الكمبيوتر A: `192.168.1.10`
- الكمبيوتر B: `192.168.1.11`
- الكمبيوتر C: `192.168.1.12`

لاحظ أن الأجزاء الأولى `192.168.1` متشابهة لأن الأجهزة على نفس الشبكة، ويختلف الجزء الأخير ليميّز كل جهاز.

## 4. رحلة البيانات والحزم (Packets)
عند إرسال ملف عبر الشبكة لا ينتقل الملف كقطعة واحدة، بل يمر بثلاث خطوات:
1. **اختيار الملف** المراد إرساله.
2. **إرسال البيانات عبر الشبكة** بعد تقسيمها إلى أجزاء صغيرة تسمى **الحزم (Packets)**.
3. **استقبال البيانات** في الجهاز الآخر وإعادة تجميع الملف.

> **تخيّل:** الحزم مثل قطع بازل صغيرة تسافر عبر الشبكة، ثم يجمعها الجهاز المستقبِل ليعيد بناء الصورة الكاملة.

## 5. اكتشف المشكلة
إذا كان الكمبيوتر يعمل لكنه لا يستطيع الوصول إلى الطابعة الشبكية، فابدأ بأول خطوة بسيطة: **تحقق من اتصال الجهاز بالشبكة** (الكابل أو الواي فاي). بعد التأكد من الاتصال يمكنك فحص إعدادات الطابعة أو الحبر أو المساحة على القرص.

الآن انتقل إلى المختبر التفاعلي: 4 تحديات لكل منها تحقق خاص، ثم اختبار نهائي لإصدار العلم!$body$;

  task_hint := 'داخل كل تحدٍ اضغط زر «تحقق من هذا التحدي» لمعرفة الأخطاء وتصحيحها، ثم أجب عن الاختبار النهائي واضغط «التحقق النهائي وإصدار العلم».';

  select id, title into t, existing_title
  from tasks
  where room_id = r and position = 5
  order by id
  limit 1;

  if t is null then
    insert into tasks(room_id, position, title, body, hint, kind, points, main_answer, lab_type, lab_config)
    values (r, 5, 'اكتشف الشبكة (Explore the Network)', task_body, task_hint, 'lab', 100, true, 'explore_network', cfg)
    returning id into t;
  else
    if existing_title not in ('اكتشف الشبكة (Explore the Network)', 'اكتشف الشبكة') then
      raise exception '077: المهمة الخامسة في غرفة الإنترنت مستخدمة بالفعل بعنوان مختلف: %', existing_title;
    end if;
    update tasks
    set title = 'اكتشف الشبكة (Explore the Network)',
        body = task_body,
        hint = task_hint,
        kind = 'lab',
        points = 100,
        main_answer = true,
        lab_type = 'explore_network',
        lab_config = cfg
    where id = t;
  end if;

  insert into task_answers(task_id, answer, lab_key)
  values (t, 'AQ{NETWORK_EXPLORER}', ans_key)
  on conflict (task_id) do update
  set answer = excluded.answer, lab_key = excluded.lab_key;
end $mig$;
