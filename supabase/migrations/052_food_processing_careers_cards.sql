-- @production-content
-- 052: Food-processing room (agri-eng-food-processing).
--   1) Replace the existing Task 3 «الخاتمة: هذه بداية فقط» IN PLACE with
--      «هتدرس إيه وهتشتغل إيه؟» (same task id, room and position; no new task):
--      study subjects, career paths and useful courses as icon cards only (no photos, no images),
--      no Lab, no graded questions. Completion reuses the existing ack mechanism
--      (kind 'ack', placeholder 'finish_task') rendered by Room.jsx as a single
--      «إنهاء المهمة» button after the content.
--   2) Remove the old hero image `/labs/factory-hero.jpg` from the factory-tour task body
--      (the image that showed a woman in production); no other part of Task 1 or Task 2 changes.
-- Task 1 and Task 2 keep their ids, positions, labs and questions.
-- Run after 051. Safe to run more than once.
do $$
declare
  r uuid;
  t uuid;
  qack uuid;
  v_task record;
  v_clean text;
  room_slug text := 'agri-eng-food-processing';
  v_t3_title text := 'هتدرس إيه وهتشتغل إيه؟';
  v_ack_prompt text := 'راجعت بطاقات المواد والمسارات المهنية والكورسات، وأصبحت جاهزًا للخطوة التالية.';
  v_body3 text;
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة هندسة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 052 بعد التأكد من وجود الغرفة';
  end if;

  -- Remove the old hero image (and any leftover source line) from Task 2's body.
  for v_task in
    select id, body from tasks
     where room_id = r
       and (body like '%/labs/factory-hero.jpg%' or body like '%USAID in Africa%')
  loop
    v_clean := regexp_replace(v_task.body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg(?:\s+"[^"]*")?\)', '', 'g');
    v_clean := regexp_replace(v_clean, '^>\s*\*\*مصدر الصورة:\*\*.*$', '', 'gm');
    v_clean := regexp_replace(v_clean, E'\n{3,}', E'\n\n', 'g');
    v_clean := btrim(v_clean);
    update tasks set body = v_clean where id = v_task.id;
  end loop;

  v_body3 := $body$## هتدرس إيه وهتشتغل إيه؟

بعد ما تعرفنا على مفهوم التصنيع الزراعي ومراحل تحويل المنتجات الزراعية إلى منتجات صالحة للاستخدام والتداول، تعالَ نتعرف على طبيعة الدراسة في القسم، وإيه المجالات اللي ممكن تشتغل فيها بعد التخرج.

## أولًا: هتدرس إيه في القسم؟

:::cards
- 🍎 | هندسة الصناعات الغذائية (Food Industries Engineering) | دراسة المنتجات الغذائية وخصائصها وطرق التعامل معها أثناء التصنيع.
- 🔥 | عمليات التصنيع الغذائي (Food Processing Operations) | عمليات التشكيل والمعالجة والعمليات الحرارية والحفظ والتجفيف والتبخير.
- ⚙️ | هندسة وحدات التشغيل (Unit Operations) | المعدات والوحدات المستخدمة داخل المصانع وطريقة عملها.
- 📐 | تصميم خطوط الإنتاج (Production Line Design) | تخطيط خطوط الإنتاج وتوزيع المعدات لتحقيق كفاءة التشغيل.
- 💧 | المضخات والمعدات (Pumps & Equipment) | أنواع المضخات واستخدامها في نقل السوائل داخل المنشآت الصناعية.
- ♻️ | معالجة المخلفات وإعادة التدوير (Waste Treatment & Recycling) | معالجة المخلفات الناتجة عن التصنيع والاستفادة منها.
- 📊 | دراسة الجدوى الاقتصادية (Feasibility Study) | تقييم المشروعات الصناعية والتكاليف والجدوى الاقتصادية.
- 📏 | التصميم الهندسي (Engineering Design) | استخدام AutoCAD في الرسم والتخطيط الهندسي.
:::

## ثانيًا: هتشتغل إيه بعد التخرج؟

:::cards
- ✅ | مهندس جودة (Quality Engineer) | متابعة جودة المنتجات ومطابقتها للمواصفات.
- 🏭 | مهندس إنتاج (Production Engineer) | متابعة خطوط الإنتاج وتنظيم التشغيل ومراقبة كفاءة المعدات.
- 🔄 | مهندس عمليات تصنيع (Process Engineer) | متابعة وتطوير عمليات المعالجة والتشكيل والتصنيع.
- 🥫 | مهندس حفظ وتصنيع غذائي (Food Preservation Engineer) | العمل في عمليات حفظ المنتجات مثل التجفيف والتبخير.
- 📦 | مهندس تعبئة وتغليف (Packaging Engineer) | متابعة عمليات التعبئة والتغليف والحفاظ على المنتج أثناء التخزين والنقل.
:::

> **ملاحظة مهمة:** المسارات الوظيفية تختلف حسب المصنع، وبعض الوظائف تحتاج إلى تدريب عملي وخبرة إضافية.

## ثالثًا: كورسات تساعدك في التخصص

:::cards
- 🛡️ | HACCP | نظام تحليل المخاطر ونقاط التحكم الحرجة لضمان سلامة الغذاء.
- 📋 | ISO 22000 | المواصفة الدولية لإدارة سلامة الغذاء في المنشآت الغذائية.
- 🧼 | GMP | ممارسات التصنيع الجيدة لضمان النظافة والجودة داخل المصنع.
- 🍽️ | Food Safety | أساسيات سلامة الغذاء والتعامل الصحي مع المنتجات الغذائية.
- 🔍 | FSSC 22000 | نظام إدارة سلامة الغذاء المعتمد للمصنعين وتجار التجزئة.
- 📐 | AutoCAD | الرسم والتخطيط الهندسي للمعدات وخطوط الإنتاج.
- 🦺 | Occupational Health and Safety | أساسيات الصحة والسلامة المهنية في بيئة العمل الصناعية.
:::

> **اختيار الكورسات** يعتمد على المسار المهني الذي يريد الطالب التخصص فيه؛ ابدأ بالأساسيات ثم اختر الكورسات التي تناسب الوظيفة التي تستهدفها.

## الخاتمة

قسم هندسة تصنيع المنتجات الزراعية يجمع بين الهندسة والتصنيع والتشغيل والجودة، بهدف تحويل المواد الخام الزراعية إلى منتجات ذات قيمة يمكن حفظها وتداولها واستهلاكها.

دلوقتي بقيت عارف طبيعة القسم، والمواد اللي هتدرسها، والمجالات اللي ممكن تبدأ فيها مستقبلك المهني.

بعد الانتهاء من القراءة اضغط زر **«إنهاء المهمة»** بالأسفل لإكمال المهمة.$body$;

  -- Replace the existing conclusion task in place: same id, room and position.
  select id into t from tasks
   where room_id = r and kind = 'question' and main_answer = false
     and (title like '%الخاتمة%' or title = v_t3_title or body like '%هذه بداية فقط%' or body like '%## الخاتمة%')
   order by position, id limit 1;
  if t is null then
    raise exception 'المهمة الثالثة (الخاتمة) غير موجودة في غرفة هندسة تصنيع المنتجات الزراعية: نفّذ 052 بعد 046';
  end if;

  update tasks set
    title = v_t3_title,
    body = v_body3,
    kind = 'question',
    points = 5,
    hint = null,
    main_answer = false,
    lab_type = null,
    lab_config = null,
    image_url = null
  where id = t;

  select id into qack from task_questions
   where task_id = t and kind = 'ack'
   order by position, id limit 1;
  if qack is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, v_ack_prompt, 'finish_task', 'ack')
    returning id into qack;
  else
    update task_questions set
      position = 1,
      prompt = v_ack_prompt,
      placeholder = 'finish_task',
      kind = 'ack'
    where id = qack;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (qack, 'ack', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  delete from task_questions where task_id = t and id <> qack;
end $$;
