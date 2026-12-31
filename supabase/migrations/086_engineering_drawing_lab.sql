-- 086: مختبر «جهّز لوحتك الهندسية (Engineering Drawing Challenge)» في غرفة «أدوات ومبادئ الرسم الهندسي».
-- 4 مراحل لكل منها تحقق مستقل: اختيار الأدوات، رسم الخطوط، إنشاء الأشكال، تنظيم اللوحة.
-- النوع الجديد: engineering_drawing. يُنشئ المهمة الرابعة (lab) بعلم AQ{DRAWING_BOARD_READY} عبر submit_answer.
-- آمن للإعادة (idempotent)، ولا يعدّل المهام 1–3. إن لم تكن الغرفة موجودة (بيئات الاختبار) يخرج بهدوء.

-- 1) السماح بنوع المختبر الجديد engineering_drawing
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (
  lab_type is null or lab_type in (
    'image_match','drag_drop','multiple_choice','calc','diagnosis','simulation',
    'hotspots','tractor','engine','receiving','factory','watercards','pathfinder',
    'pcbuild','workshop_safety','explore_network','tractor_workshop','engineering_drawing'
  )
);

-- 2) دالة تقييم مختبر الرسم الهندسي: ترجع تفاصيل صحة كل عنصر بدون تسريب مفتاح الإجابة.
--    المفتاح k يحتوي: tools (عملية -> أداة)، lines (خط -> {tool, orientation})،
--    shapes (شكل -> {tool, kind})، board (عنصر -> منطقة).
--    إحداثيات الرسم: ورقة 640x400 (viewBox).
create or replace function _ed_eval(p_key jsonb, p_response jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  k jsonb := coalesce(p_key, '{}'::jsonb);
  r jsonb := coalesce(p_response, '{}'::jsonb);
  e record;
  v text;
  x1 numeric; y1 numeric; x2 numeric; y2 numeric;
  dx numeric; dy numeric; len numeric; mn numeric; mx numeric;
  geom_ok boolean; tool_ok boolean;
  items_tools jsonb := '{}'::jsonb;
  items_lines jsonb := '{}'::jsonb;
  items_shapes jsonb := '{}'::jsonb;
  items_board jsonb := '{}'::jsonb;
  ok_tools boolean := true;
  ok_lines boolean := true;
  ok_shapes boolean := true;
  ok_board boolean := true;
  has_tools boolean := false;
  has_lines boolean := false;
  has_shapes boolean := false;
  has_board boolean := false;
begin
  -- المرحلة 1: اختيار الأدوات
  if jsonb_typeof(k->'tools') = 'object' then
    for e in select key, value from jsonb_each_text(k->'tools') loop
      has_tools := true;
      v := case when jsonb_typeof(r->'tools') = 'object' then nullif(r->'tools'->>e.key, '') else null end;
      if v is null then
        items_tools := items_tools || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_tools := false;
      elsif v = e.value then
        items_tools := items_tools || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_tools := items_tools || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_tools := false;
      end if;
    end loop;
  else
    ok_tools := false;
  end if;
  ok_tools := ok_tools and has_tools;

  -- المرحلة 2: رسم الخطوط (أفقي / رأسي / مائل) مع التحقق من الأداة والهندسة
  if jsonb_typeof(k->'lines') = 'object' then
    for e in select key, value from jsonb_each(k->'lines') loop
      has_lines := true;
      x1 := case when jsonb_typeof(r->'lines'->e.key->'x1') = 'number' then (r->'lines'->e.key->>'x1')::numeric else null end;
      y1 := case when jsonb_typeof(r->'lines'->e.key->'y1') = 'number' then (r->'lines'->e.key->>'y1')::numeric else null end;
      x2 := case when jsonb_typeof(r->'lines'->e.key->'x2') = 'number' then (r->'lines'->e.key->>'x2')::numeric else null end;
      y2 := case when jsonb_typeof(r->'lines'->e.key->'y2') = 'number' then (r->'lines'->e.key->>'y2')::numeric else null end;
      if x1 is null or y1 is null or x2 is null or y2 is null then
        items_lines := items_lines || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_lines := false;
      else
        v := case when jsonb_typeof(r->'lines'->e.key) = 'object' then nullif(r->'lines'->e.key->>'tool', '') else null end;
        tool_ok := v is not null and v = (e.value->>'tool');
        dx := abs(x2 - x1);
        dy := abs(y2 - y1);
        len := sqrt(dx * dx + dy * dy);
        geom_ok := x1 between 0 and 640 and y1 between 0 and 400
               and x2 between 0 and 640 and y2 between 0 and 400;
        if (e.value->>'orientation') = 'horizontal' then
          geom_ok := geom_ok and len >= 40 and dx >= 30 and dy <= greatest(6::numeric, 0.12 * len);
        elsif (e.value->>'orientation') = 'vertical' then
          geom_ok := geom_ok and len >= 40 and dy >= 30 and dx <= greatest(6::numeric, 0.12 * len);
        elsif (e.value->>'orientation') = 'inclined' then
          geom_ok := geom_ok and len >= 40 and dx >= 24 and dy >= 24 and dy >= 0.45 * dx and dy <= 2.2 * dx;
        else
          geom_ok := false;
        end if;
        if geom_ok and tool_ok then
          items_lines := items_lines || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok', 'geometry', true, 'tool', true));
        else
          ok_lines := false;
          items_lines := items_lines || jsonb_build_object(e.key, jsonb_build_object(
            'ok', false,
            'reason', case when not geom_ok and not tool_ok then 'bad_geometry_and_tool' when not tool_ok then 'bad_tool' else 'bad_geometry' end,
            'geometry', geom_ok,
            'tool', tool_ok
          ));
        end if;
      end if;
    end loop;
  else
    ok_lines := false;
  end if;
  ok_lines := ok_lines and has_lines;

  -- المرحلة 3: إنشاء الأشكال (مربع / مستطيل / دائرة) مع التحقق من الأداة والهندسة
  if jsonb_typeof(k->'shapes') = 'object' then
    for e in select key, value from jsonb_each(k->'shapes') loop
      has_shapes := true;
      x1 := case when jsonb_typeof(r->'shapes'->e.key->'x1') = 'number' then (r->'shapes'->e.key->>'x1')::numeric else null end;
      y1 := case when jsonb_typeof(r->'shapes'->e.key->'y1') = 'number' then (r->'shapes'->e.key->>'y1')::numeric else null end;
      x2 := case when jsonb_typeof(r->'shapes'->e.key->'x2') = 'number' then (r->'shapes'->e.key->>'x2')::numeric else null end;
      y2 := case when jsonb_typeof(r->'shapes'->e.key->'y2') = 'number' then (r->'shapes'->e.key->>'y2')::numeric else null end;
      if x1 is null or y1 is null or x2 is null or y2 is null then
        items_shapes := items_shapes || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_shapes := false;
      else
        v := case when jsonb_typeof(r->'shapes'->e.key) = 'object' then nullif(r->'shapes'->e.key->>'tool', '') else null end;
        tool_ok := v is not null and v = (e.value->>'tool');
        dx := abs(x2 - x1);
        dy := abs(y2 - y1);
        mn := least(dx, dy);
        mx := greatest(dx, dy);
        geom_ok := x1 between 0 and 640 and y1 between 0 and 400
               and x2 between 0 and 640 and y2 between 0 and 400;
        if (e.value->>'kind') = 'square' then
          -- مربع: ضلعان متساويان (تفاوت مسموح 8% أو 5 وحدات) وطول كافٍ
          geom_ok := geom_ok and mn >= 36 and mx <= 320 and (mx - mn) <= greatest(5::numeric, 0.08 * mx);
        elsif (e.value->>'kind') = 'rectangle' then
          -- مستطيل: طول وعرض مختلفان بوضوح (النسبة 1.3 على الأقل)
          geom_ok := geom_ok and mn >= 30 and mx <= 320 and mx >= 1.3 * mn;
        elsif (e.value->>'kind') = 'circle' then
          -- دائرة: (x1,y1) المركز و(x2,y2) نقطة على المحيط
          len := sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
          geom_ok := geom_ok and len >= 20 and len <= 160;
        else
          geom_ok := false;
        end if;
        if geom_ok and tool_ok then
          items_shapes := items_shapes || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok', 'geometry', true, 'tool', true));
        else
          ok_shapes := false;
          items_shapes := items_shapes || jsonb_build_object(e.key, jsonb_build_object(
            'ok', false,
            'reason', case when not geom_ok and not tool_ok then 'bad_geometry_and_tool' when not tool_ok then 'bad_tool' else 'bad_geometry' end,
            'geometry', geom_ok,
            'tool', tool_ok
          ));
        end if;
      end if;
    end loop;
  else
    ok_shapes := false;
  end if;
  ok_shapes := ok_shapes and has_shapes;

  -- المرحلة 4: تنظيم اللوحة (عنصر -> منطقة صحيحة)
  if jsonb_typeof(k->'board') = 'object' then
    for e in select key, value from jsonb_each_text(k->'board') loop
      has_board := true;
      v := case when jsonb_typeof(r->'board') = 'object' then nullif(r->'board'->>e.key, '') else null end;
      if v is null then
        items_board := items_board || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'missing'));
        ok_board := false;
      elsif v = e.value then
        items_board := items_board || jsonb_build_object(e.key, jsonb_build_object('ok', true, 'reason', 'ok'));
      else
        items_board := items_board || jsonb_build_object(e.key, jsonb_build_object('ok', false, 'reason', 'wrong'));
        ok_board := false;
      end if;
    end loop;
  else
    ok_board := false;
  end if;
  ok_board := ok_board and has_board;

  return jsonb_build_object(
    'all_ok', ok_tools and ok_lines and ok_shapes and ok_board,
    'stage_ok', jsonb_build_object(
      'tools', ok_tools,
      'lines', ok_lines,
      'shapes', ok_shapes,
      'board', ok_board
    ),
    'tools', items_tools,
    'lines', items_lines,
    'shapes', items_shapes,
    'board', items_board
  );
end $$;

-- 3) تحديث submit_lab لدعم:
--    - التحقق المستقل لكل مرحلة عبر p_response->>'check_stage' (لا يسجل محاولة ولا يكشف مفتاح الإجابة)
--    - التحقق النهائي لكل المراحل مع إرجاع details لتحديد الأخطاء
do $fn$
declare
  d text;
  anchor_early text := $tok$if t.lab_type = 'watercards' and jsonb_exists(p_response, 'check') then$tok$;
  new_early text := $new$-- engineering_drawing: per-stage instant feedback (records nothing, never exposes answer key)
  if t.lab_type = 'engineering_drawing' and jsonb_exists(p_response, 'check_stage') then
    declare
      ed_st text := p_response->>'check_stage';
      ed_ev jsonb := _ed_eval(k, p_response);
    begin
      if ed_st not in ('tools', 'lines', 'shapes', 'board') then
        raise exception 'invalid stage';
      end if;
      return jsonb_build_object(
        'stage', ed_st,
        'stage_ok', coalesce((ed_ev->'stage_ok'->>ed_st)::boolean, false),
        'items', coalesce(ed_ev->ed_st, '{}'::jsonb)
      );
    end;
  end if;
$new$;
  anchor_case text := $tok$when 'tractor_workshop' then$tok$;
  new_case text := $new$when 'engineering_drawing' then
      ok := coalesce((_ed_eval(k, p_response)->>'all_ok')::boolean, false);
    when 'tractor_workshop' then$new$;
  anchor_details text := $tok$'details', _tw_eval(k, p_response)$tok$;
begin
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);

  if position($tok$'engineering_drawing: per-stage instant feedback'$tok$ in d) = 0 then
    if position(anchor_early in d) = 0 then
      raise exception '086: مرساة watercards غير موجودة داخل submit_lab';
    end if;
    d := replace(d, anchor_early, new_early || anchor_early);
  end if;

  if position($tok$when 'engineering_drawing' then$tok$ in d) = 0 then
    if position(anchor_case in d) = 0 then
      raise exception '086: فرع tractor_workshop غير موجود داخل submit_lab';
    end if;
    d := replace(d, anchor_case, new_case);
  end if;

  if position($tok$'details', _ed_eval(k, p_response)$tok$ in d) = 0 then
    if position(anchor_details in d) = 0 then
      raise exception '086: تفاصيل tractor_workshop غير موجودة داخل submit_lab';
    end if;
    d := regexp_replace(
      d,
      $re$when\s+t\.lab_type\s*=\s*'tractor_workshop'\s+then\s+jsonb_build_object\('details',\s*_tw_eval\(k,\s*p_response\)\)(\s*else)$re$,
      $rep$when t.lab_type = 'tractor_workshop' then jsonb_build_object('details', _tw_eval(k, p_response))
         when t.lab_type = 'engineering_drawing' then jsonb_build_object('details', _ed_eval(k, p_response))\1$rep$,
      'g'
    );
    if position($tok$'details', _ed_eval(k, p_response)$tok$ in d) = 0 then
      raise exception '086: تعذر تحديث تفاصيل الأخطاء داخل submit_lab';
    end if;
  end if;

  execute d;
end $fn$;

-- 4) إضافة/تحديث المهمة الرابعة في غرفة «أدوات ومبادئ الرسم الهندسي»
do $mig$
declare
  r uuid;
  t uuid;
  existing_title text;
  task_body text;
  task_hint text;
  cfg jsonb := $cfg${
    "flag": true,
    "stages": [
      {
        "id": "tools",
        "title": "اختيار الأدوات",
        "short": "اختيار الأدوات",
        "points": 20,
        "intro": "لكل عملية رسم أداة تناسبها. اسحب بطاقة الأداة وأفلتها فوق العملية الصحيحة، أو اضغط الأداة ثم اضغط العملية. لإزالة أداة من عملية اضغط عليها."
      },
      {
        "id": "lines",
        "title": "رسم الخطوط",
        "short": "رسم الخطوط",
        "points": 30,
        "intro": "اختر الأداة المناسبة من شريط الأدوات، ثم اضغط واسحب على ورقة الرسم لرسم الخط المطلوب. يمكنك اختيار أي خط وإعادة رسمه."
      },
      {
        "id": "shapes",
        "title": "إنشاء الأشكال",
        "short": "إنشاء الأشكال",
        "points": 30,
        "intro": "اختر الأداة المناسبة والشكل المطلوب، ثم اضغط واسحب على الورقة: للمربع والمستطيل اسحب من زاوية إلى الزاوية المقابلة، وللدائرة اسحب من المركز إلى المحيط."
      },
      {
        "id": "board",
        "title": "تنظيم اللوحة",
        "short": "تنظيم اللوحة",
        "points": 20,
        "intro": "رتّب عناصر اللوحة كما يفعل المهندس: اسحب كل بطاقة إلى مكانها المناسب في ورقة الرسم، أو اضغط البطاقة ثم اضغط المكان. لإزالة عنصر اضغط عليه داخل اللوحة."
      }
    ],
    "tools": [
      { "id": "ruler", "name": "المسطرة الهندسية", "en": "Ruler", "desc": "لرسم الخطوط المستقيمة وقياس الأطوال" },
      { "id": "set_square", "name": "المثلث الهندسي", "en": "Set Square", "desc": "لرسم الخطوط المتعامدة والمائلة بزوايا محددة" },
      { "id": "compass", "name": "الفرجار", "en": "Compass", "desc": "لرسم الدوائر والأقواس" },
      { "id": "protractor", "name": "المنقلة", "en": "Protractor", "desc": "لقياس الزوايا ورسمها" },
      { "id": "drawing_board", "name": "لوحة الرسم", "en": "Drawing Board", "desc": "لتثبيت ورقة الرسم على سطح مستوٍ" }
    ],
    "tool_tasks": [
      { "id": "u_line", "short": "رسم خط أفقي", "text": "رسم خط أفقي مستقيم بطول 8 سم" },
      { "id": "u_vertical", "short": "إقامة خط عمودي", "text": "إقامة خط عمودي على خط أفقي" },
      { "id": "u_circle", "short": "رسم دائرة", "text": "رسم دائرة نصف قطرها 3 سم" },
      { "id": "u_angle", "short": "قياس زاوية", "text": "قياس زاوية مقدارها 60 درجة" },
      { "id": "u_fix", "short": "تثبيت الورقة", "text": "تثبيت ورقة الرسم على سطح مستوٍ" }
    ],
    "line_tasks": [
      { "id": "horizontal", "label": "الخط الأفقي", "prompt": "ارسم خطًا أفقيًا مستقيمًا", "hint": "اختر الأداة التي ترسم الخطوط المستقيمة وتقيس الأطوال، ثم اسحب أفقيًا على الورقة." },
      { "id": "vertical", "label": "الخط الرأسي", "prompt": "ارسم خطًا رأسيًا عموديًا", "hint": "اختر الأداة التي تساعد على إقامة خط عمودي على خط أفقي." },
      { "id": "inclined", "label": "الخط المائل 45°", "prompt": "ارسم خطًا مائلًا بزاوية 45°", "hint": "استعن بالمثلث الهندسي (45°) ثم اسحب على الورقة بزاوية تقارب 45 درجة." }
    ],
    "shape_tasks": [
      { "id": "square", "label": "المربع", "prompt": "ارسم مربعًا", "hint": "اختر المسطرة، ثم اسحب من زاوية إلى الزاوية المقابلة بحيث تتساوى الأضلاع." },
      { "id": "rectangle", "label": "المستطيل", "prompt": "ارسم مستطيلًا", "hint": "اختر المسطرة، ثم اسحب من زاوية إلى الزاوية المقابلة بحيث يختلف الطول عن العرض بوضوح." },
      { "id": "circle", "label": "الدائرة", "prompt": "ارسم دائرة", "hint": "اختر الفرجار، ثم اسحب من مركز الدائرة إلى المحيط." }
    ],
    "board": {
      "zones": [
        { "id": "title_zone", "label": "أعلى اللوحة", "hint": "عنوان الرسم ومقياسه" },
        { "id": "lines_zone", "label": "أعلى اليسار", "hint": "الخطوط الأساسية: أفقي ورأسي ومائل" },
        { "id": "shapes_zone", "label": "وسط اللوحة", "hint": "الأشكال الهندسية: مربع ومستطيل ودائرة" },
        { "id": "data_zone", "label": "أسفل اليمين", "hint": "جدول البيانات: الاسم والتاريخ والمقياس" }
      ],
      "items": [
        { "id": "title", "label": "العنوان" },
        { "id": "lines", "label": "الخطوط الأساسية" },
        { "id": "shapes", "label": "الأشكال الهندسية" },
        { "id": "data", "label": "مربع البيانات" }
      ]
    }
  }$cfg$::jsonb;
  ans_key jsonb := $key${
    "tools": {
      "u_line": "ruler",
      "u_vertical": "set_square",
      "u_circle": "compass",
      "u_angle": "protractor",
      "u_fix": "drawing_board"
    },
    "lines": {
      "horizontal": { "tool": "ruler", "orientation": "horizontal" },
      "vertical": { "tool": "set_square", "orientation": "vertical" },
      "inclined": { "tool": "set_square", "orientation": "inclined" }
    },
    "shapes": {
      "square": { "tool": "ruler", "kind": "square" },
      "rectangle": { "tool": "ruler", "kind": "rectangle" },
      "circle": { "tool": "compass", "kind": "circle" }
    },
    "board": {
      "title": "title_zone",
      "lines": "lines_zone",
      "shapes": "shapes_zone",
      "data": "data_zone"
    },
    "explanation": "أحسنت! اخترت الأدوات المناسبة لكل عملية، ورسمت الخطوط الأساسية والأشكال الهندسية بدقة، ونظّمت اللوحة كما يفعل المهندس المحترف. أنت جاهز لإعداد لوحات هندسية واضحة ومنظمة."
  }$key$::jsonb;
begin
  select id into r from rooms where slug = 'engineering-drawing-tools';
  if r is null then
    raise notice '086: غرفة engineering-drawing-tools غير موجودة — تم تخطي إضافة المهمة';
    return;
  end if;

  task_body := $body$## جهّز لوحتك الهندسية (Engineering Drawing Challenge)
تخيّل أنك متدرب جديد في مكتب هندسي، وطُلب منك تجهيز لوحة رسم هندسي بسيطة باستخدام الأدوات المناسبة. الرسم الهندسي لغة المهندسين: خطوط وأشكال منظمة تنقل الفكرة بدقة.

## مراحل اللاب
1. **اختيار الأدوات:** حدّد أداة الرسم المناسبة لكل عملية.
2. **رسم الخطوط:** ارسم خطًا أفقيًا وخطًا رأسيًا وخطًا مائلًا باستخدام الأدوات الصحيحة.
3. **إنشاء الأشكال:** ارسم مربعًا ومستطيلًا ودائرة باستخدام المسطرة والفرجار.
4. **تنظيم اللوحة:** رتّب الرسومات والعنوان ومربع البيانات داخل مساحة العمل بشكل واضح ومنظم.

## كيف تنجز المهمة؟
- لكل مرحلة زر **«تحقق من هذا التحدي»** يعرض لك الأخطاء لتصححها.
- في الرسم: اختر الأداة أولًا، ثم اضغط واسحب على ورقة الرسم.
- بعد إكمال المراحل الأربع اضغط **«التحقق النهائي وإصدار العلم»** بالأسفل، ثم انسخ العلم واكتبه في خانة الإجابة.

> **تذكّر:** لكل خط أو شكل أداة تناسبه؛ استخدم المسطرة للخطوط المستقيمة، والفرجار للدوائر، والمثلث للخطوط المتعامدة والمائلة، والمنقلة للزوايا.$body$;

  task_hint := 'اختر الأداة المناسبة لكل عملية، وارسم بثبات على اللوحة، ثم رتّب العناصر في أماكنها الصحيحة داخل اللوحة.';

  select id, title into t, existing_title
  from tasks
  where room_id = r and position = 4
  order by id
  limit 1;

  if t is null then
    insert into tasks(room_id, position, title, body, hint, kind, points, main_answer, lab_type, lab_config)
    values (r, 4, 'جهّز لوحتك الهندسية (Engineering Drawing Challenge)', task_body, task_hint, 'lab', 100, true, 'engineering_drawing', cfg)
    returning id into t;
  else
    if existing_title not in ('جهّز لوحتك الهندسية (Engineering Drawing Challenge)', 'جهّز لوحتك الهندسية', 'Engineering Drawing Challenge') then
      raise exception '086: المهمة الرابعة في غرفة الرسم الهندسي مستخدمة بالفعل بعنوان مختلف: %', existing_title;
    end if;
    update tasks
    set title = 'جهّز لوحتك الهندسية (Engineering Drawing Challenge)',
        body = task_body,
        hint = task_hint,
        kind = 'lab',
        points = 100,
        main_answer = true,
        lab_type = 'engineering_drawing',
        lab_config = cfg
    where id = t;
  end if;

  insert into task_answers(task_id, answer, lab_key)
  values (t, 'AQ{DRAWING_BOARD_READY}', ans_key)
  on conflict (task_id) do update
  set answer = excluded.answer, lab_key = excluded.lab_key;
end $mig$;
