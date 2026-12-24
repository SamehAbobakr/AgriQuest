-- @production-content
-- 065: إضافة المهمة الخامسة (الأخيرة) في غرفة «هندسة المنشآت الزراعية والتحكم البيئي»
-- بمهمة «ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي وأين يعمل؟» على شكل بطاقات أيقونات فقط
-- (بدون صور أو لاب أو أسئلة مصححة)، وإكمالها بزر قراءة عبر آلية ack (placeholder = content_done)
-- بنفس شكل مهمة الري (051) والمهمة الأخيرة في غرفة القوى والآلات (064).
-- لا تعدّل المهام الأربع الموجودة، وتضيف المهمة الجديدة في نهاية الغرفة (الترتيب 5).
-- آمن للتنفيذ أكثر من مرة.

do $$
declare
  r uuid;
  t uuid;
  q uuid;
  n int;
  v_pos int;
  v_title text := 'ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي وأين يعمل؟';
  v_ack_prompt text := 'راجعت بطاقات المواد والمسارات المهنية، وأصبحت جاهزًا للخطوة التالية.';
  v_body text;
begin
  -- 1) التعرف على غرفة المنشآت: بالـ slug إن وُجد، ثم بنفس منطق 023-025 (الغرفة الوحيدة التي
  --    يحتوي عنوانها على «منش»)، ثم بالعنوان/المسار.
  select id into r from rooms
   where slug in ('agri-eng-structures', 'agri-eng-agri-structures', 'agri-eng-agricultural-structures',
                  'agri-eng-farm-structures', 'agri-eng-structures-environmental-control')
   order by (slug = 'agri-eng-structures') desc, position, id limit 1;

  if r is null then
    select count(*) into n from rooms where title like '%منش%';
    if n = 1 then select id into r from rooms where title like '%منش%'; end if;
  end if;

  if r is null then
    select rm.id into r from rooms rm join paths p on p.id = rm.path_id
     where rm.title like '%المنشآت الزراعية%' or rm.title like '%منشآت زراعية%'
        or rm.title like '%التحكم البيئي%'
        or p.name_ar like '%المنشآت الزراعية%' or p.name_ar like '%التحكم البيئي%'
     order by rm.position, rm.id limit 1;
  end if;

  if r is null then
    raise exception '065: غرفة هندسة المنشآت الزراعية والتحكم البيئي غير موجودة: نفّذ 065 بعد 023-025';
  end if;

  v_body := $body$## ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي؟

مهندس المنشآت الزراعية والتحكم البيئي (Agricultural Structures & Environmental Control Engineer) يصمم المنشآت الزراعية ويشرف على إنشائها، ويتابع التحكم في الظروف البيئية داخلها، ويعالج المخلفات ويستفيد منها في إنتاج الطاقة.

## أولًا: المواد التي يدرسها (ماذا يدرس؟)

:::cards
- 🏗️ | نظريات الإنشاءات (Structural Theories) | مكونات المنشآت والتكوين العمراني. **واقعيًا:** فهم مكونات المنشأة هو الأساس الذي يُبنى عليه تصميم أي مبنى زراعي.
- 🏢 | هندسة المنشآت الزراعية (Agricultural Structures Engineering) | تصميم المباني والمنشآت الزراعية. **واقعيًا:** هذا هو جوهر التخصص: تحويل احتياجات المزرعة إلى منشآت مناسبة للاستخدام الزراعي.
- 🧱 | البناء والتخطيط العمراني (Construction & Urban Planning) | أساليب البناء وتخطيط المنشآت. **واقعيًا:** يربط التصميم بأساليب التنفيذ وتوزيع المنشآت في الموقع.
- ♻️ | المفاعلات الحيوية (Bioreactors) | الاستفادة من المخلفات لإنتاج الطاقة. **واقعيًا:** تحويل المخلفات إلى طاقة بدلًا من التخلص منها.
- 🗑️ | المخلفات الزراعية (Agricultural Waste) | دراسة المخلفات الصلبة والسائلة وطرق معالجتها. **واقعيًا:** معالجة المخلفات تحمي البيئة وتُهيّئها للاستفادة منها.
- 🌱 | الصوب الزراعية (Greenhouses) | تصميم وتشغيل الصوب والتحكم في بيئتها. **واقعيًا:** الصوبة توفر بيئة يمكن التحكم فيها لتلائم نمو النبات.
- ☀️ | الطاقة الشمسية (Solar Energy) | استخدام الطاقة الشمسية في التطبيقات الزراعية. **واقعيًا:** الطاقة الشمسية أحد مصادر الطاقة المتجددة المستخدمة في الزراعة.
- 💰 | الاقتصاد (Economics) | الجوانب الاقتصادية للمشروعات والمنشآت الزراعية. **واقعيًا:** لا يكفي أن يكون التصميم سليمًا؛ يجب أن يكون المشروع مجديًا اقتصاديًا.
:::

## ثانيًا: الكورسات المطلوبة

:::cards
- 📐 | AutoCAD 2D | رسم المخططات الهندسية.
- 🧊 | التصميم ثلاثي الأبعاد 3D | تصميم وعرض المنشآت كمجسمات باستخدام Revit وSketchUp و3D Max.
- 🌱 | الصوب الزراعية | كورس متخصص في الصوب الزراعية.
- ☀️ | Solar Energy (الطاقة الشمسية) | كورس في الطاقة الشمسية.
:::

## ثالثًا: أين يعمل الخريج؟ (المسارات المهنية)

:::cards
- 📝 | مهندس مكتب فني للمنشآت الزراعية (Agricultural Structures Technical Office Engineer) | مسار أساسي | يعمل في المكتب الفني لمشروعات المنشآت الزراعية. **المهارات:** الرسم الهندسي والدقة في المخططات.
- 🏗️ | مهندس موقع للمنشآت الزراعية (Agricultural Structures Site Engineer) | مسار أساسي | يعمل في موقع تنفيذ المنشآت الزراعية. **المهارات:** متابعة التنفيذ والإشراف الميداني.
- 🌱 | مهندس تصميم وتنفيذ الصوب الزراعية (Greenhouse Design & Implementation Engineer) | مسار أساسي | يتخصص في تصميم الصوب الزراعية وتنفيذها. **المهارات:** فهم بيئة الصوبة والتحكم فيها.
- ☀️ | مهندس في مجال الطاقة الشمسية (Solar Energy Engineer) | مسار أساسي | يعمل في مجال الطاقة الشمسية وتطبيقاتها. **المهارات:** فهم أنظمة الطاقة الشمسية.
- 🎓 | مدرب في المجالات المتخصصة (Trainer in Specialized Fields) | بعد الخبرة | يعمل مدربًا في المجالات المتخصصة بعد اكتساب الخبرة والتأهيل. **المهارات:** الخبرة العملية والتأهيل.
:::

## رابعًا: الدول المهتمة بالمجال

| المنطقة | الدول |
| --- | --- |
| **عربيًا** | السعودية، السودان، المغرب، الجزائر، مصر، الإمارات |
| **عالميًا** | جنوب أفريقيا، الصين، الهند، فرنسا، تركيا، البرازيل، كوريا الجنوبية، إندونيسيا، اليابان، روسيا، ألمانيا، أمريكا |

> **ملاحظة:** هذه المسارات تعتمد على اكتساب الخبرة والتأهيل، وتختلف فرص العمل من دولة لأخرى.

## الخلاصة

هندسة المنشآت الزراعية والتحكم البيئي تخصص يهتم بتصميم وإنشاء المنشآت الزراعية مثل المخازن ومزارع الدواجن والمواشي والصوب، والتحكم في الظروف البيئية داخلها، ومعالجة المخلفات والاستفادة منها في إنتاج الطاقة. ويجمع التخصص بين الهندسة الإنشائية والتصميم والطاقة المتجددة والتحكم البيئي.

بعد الانتهاء من القراءة اضغط زر **«أنهيت قراءة المهمة»** بالأسفل لإكمال المهمة.$body$;

  -- 2) هل المهمة موجودة بالفعل (إعادة تنفيذ 065)؟
  select id into t from tasks
   where room_id = r
     and (title = v_title
          or body like '%## ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي؟%')
   order by position desc, id limit 1;

  if t is null then
    -- مهمة جديدة في آخر الغرفة (بعد المهام الأربع الموجودة = الترتيب 5)
    select coalesce(max(position), 0) + 1 into v_pos from tasks where room_id = r;
    insert into tasks(room_id, position, title, body, kind, points, hint, main_answer, lab_type, lab_config, image_url)
    values (r, v_pos, v_title, v_body, 'question', 10, null, false, null, null, null)
    returning id into t;
  else
    update tasks set
      title = v_title,
      body = v_body,
      kind = 'question',
      points = 10,
      hint = null,
      main_answer = false,
      lab_type = null,
      lab_config = null,
      image_url = null
    where id = t;
  end if;

  -- 3) سؤال ack واحد فقط لزر القراءة (content_done)
  select id into q from task_questions where task_id = t and kind = 'ack' order by position, id limit 1;
  if q is null then
    select id into q from task_questions where task_id = t order by position, id limit 1;
  end if;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, v_ack_prompt, 'content_done', 'ack')
    returning id into q;
  else
    update task_questions set
      position = 1,
      prompt = v_ack_prompt,
      placeholder = 'content_done',
      kind = 'ack',
      letter_count = null
    where id = q;
  end if;

  insert into task_question_answers(question_id, answer, tolerance)
  values (q, 'ack', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  -- المهمة قراءة فقط: لا تبقى أي أسئلة مصححة أخرى بداخلها.
  delete from task_questions where task_id = t and id <> q;
end $$;
