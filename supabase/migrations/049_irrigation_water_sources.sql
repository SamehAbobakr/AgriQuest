-- >>> BEGIN 049_irrigation_water_sources.sql >>>
-- 049: The irrigation/water room (agri-eng-water-irrigation) as a two-task intro.
--   1) Image hotspot: tap the groundwater source (bore well/pump) -> flag AQ{water_source_01}.
--   2) Multiple choice: farm next to a canal -> surface water -> flag AQ{water_source_02}.
--   The four water sources (surface, groundwater, rainwater, stored) are explained in task 1
--   with real photos. Safe to run more than once; run after 048.

do $$
declare
  r uuid;
  t1 uuid;
  t2 uuid;
  v_path uuid;
  v_flag1 text := 'AQ{water_source_01}';
  v_flag2 text := 'AQ{water_source_02}';
  v_cfg1 jsonb;
  v_key1 jsonb;
  v_cfg2 jsonb;
  v_key2 jsonb;
  v_body1 text;
  v_body2 text;
  v_hint1 text;
  v_hint2 text;
  v_title1 text := 'التحدي الأول: صورة البئر';
  v_title2 text := 'التحدي الثاني: المزرعة القريبة من الترعة';
  v_old_title text := 'التحدي الأول: اكتشف مصادر المياه';
  room_slug text := 'agri-eng-water-irrigation';
  path_slug text := 'agri-eng-level-1';
  v_desc text := 'وصلت إلى مزرعة جديدة، وطُلب منك تجهيز مصدر مياه مناسب لري المحاصيل. قبل تشغيل أي نظام ري، استكشف مصادر المياه: السطحية، الجوفية، أمطار، ومخزنة، ثم حلّ التحدي الأول (صورة البئر) والتاني (المزرعة القريبة من الترعة).';
begin
  select id into v_path from paths where slug = path_slug;
  if v_path is null then
    raise exception 'لم يتم العثور على المسار %: نفّذ 049 بعد التأكد من وجود المسار', path_slug;
  end if;

  select id into r from rooms where slug = room_slug;
  if r is null then
    insert into rooms(path_id, slug, title, description, difficulty, est_minutes, completion_points, position, published)
    values (v_path, room_slug, 'هندسة نظم المياه والري', v_desc,
      'easy', 30, 20,
      (select coalesce(max(position), 0) + 1 from rooms where path_id = v_path),
      true)
    returning id into r;
  elsif not exists(select 1 from rooms where id = r and published) then
    raise exception 'الغرفة % موجودة لكنها غير منشورة، فلا تُضاف لها مهام', room_slug;
  end if;

  update rooms
     set description = v_desc,
         updated_at = now()
   where id = r;

  v_cfg1 := $cfg${
    "image_url": "/labs/water-bore-well-pump.jpg",
    "prompts": [
      { "id": "groundwater", "text": "المصدر الجوفي (البئر/الطلمبة)" }
    ]
  }$cfg$::jsonb;

  v_key1 := $key${
    "prompts": {
      "groundwater": { "x": 25, "y": 25, "w": 50, "h": 50 }
    },
    "explanation": "الصورة تُظهر طلمبة بئر عميق؛ الماء الجوفي موجود في الطبقات المسامية تحت الأرض ويُرفع بالطلمبة. الترعة والمياه السطحية والأمطار والمخازن مصادر أخرى، لكن المطلوب هنا هو المصدر الجوفي."
  }$key$::jsonb;

  v_cfg2 := $cfg${
    "multiple": false,
    "options": [
      { "id": "a", "text": "المياه الجوفية" },
      { "id": "b", "text": "المياه السطحية" },
      { "id": "c", "text": "مياه الأمطار" }
    ]
  }$cfg$::jsonb;

  v_key2 := $key${
    "options": {
      "a": { "correct": false },
      "b": { "correct": true },
      "c": { "correct": false }
    },
    "explanation": "الترعة مصدر مياه سطحي: الماء يأتي من نهر أو بحيرة أو خزان ويُوزّع عبر القناة إلى الحقل. المياه الجوفية تحتاج بئر وطلمبة، ومياه الأمطار تحتاج جمعًا وتخزينًا؛ هنا القناة قريبة والماء متوفر في مكانها، فالمصدر السطحي هو المستخدم."
  }$key$::jsonb;

  v_hint1 := 'المصدر الجوفي هو المياه تحت الأرض في الآبار، وتُرفع بطلمبة. اضغط على البئر/الطلمبة في الصورة.';
  v_hint2 := 'الترعة قناة مياه سطحية: الماء يأتي من نهر أو بحيرة أو خزان ويُوزّع عبر القناة، لا من بئر ولا من جمع أمطار.';

  v_body1 := $body$## من أين تأتي المياه؟ 💧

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

> **معلومة سريعة:** وفقًا لـFAO، نحو 86% من المساحة الزراعية المشوبة عالميًا تُروى بالمياه السطحية، ونحو 19% بالمياه الجوفية. مع انتشار الطلمبات (خاصة الشمسية) أصبح الاعتماد على المياه الجوفية أكبر، مما يرفع خطر الاستخدام المفرط.

## التحدي الأول: صورة البئر (مبتدئ)

في هذه الصورة، شاهد كيف يُرفع الماء الجوفي من بئر عميق. اضغط على المصدر **الجوفي**: الماء الموجود في الطبقات تحت الأرض والذي يُرفع من البئر بالطلمبة.

- اختر «المصدر الجوفي (البئر/الطلمبة)» ثم اضغط على البئر/الطلمبة في الصورة (أو استخدم الأسهم للتحريك).
- إذا ضغطت في مكان البئر/الطلمبة ستظهر لك نتيجة وشرح؛ وإذا ضغطت خارجه فحاول مرة أخرى.$body$;

  v_body2 := $body$## التحدي الثاني: المزرعة القريبة من الترعة

مزرعة تقع بالقرب من ترعة، وتحتاج إلى توفير المياه لري المحاصيل. ما مصدر المياه المستخدم في هذه الحالة؟

- المياه الجوفية.
- المياه السطحية.
- مياه الأمطار.

انتقل إلى المختبر واختر الإجابة الصحيحة. إن كانت صحيحة ستظهر لك نتيجة وشرح؛ وإذا كانت خاطئة فحاول مرة أخرى.$body$;

  select id into t1 from tasks where room_id = r and title = v_title1 order by position, id limit 1;
  if t1 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 1, v_title1, v_body1, 'lab', 10, v_hint1, 'hotspots', v_cfg1)
    returning id into t1;
  else
    update tasks set
      position = 1,
      title = v_title1,
      body = v_body1,
      kind = 'lab',
      points = 10,
      hint = v_hint1,
      lab_type = 'hotspots',
      lab_config = v_cfg1
    where id = t1;
  end if;

  insert into task_answers(task_id, answer, lab_key) values (t1, v_flag1, v_key1)
  on conflict (task_id) do update
    set answer = excluded.answer,
        lab_key = excluded.lab_key;

  select id into t2 from tasks where room_id = r and title = v_title2 order by position, id limit 1;
  if t2 is null then
    select id into t2 from tasks where room_id = r and title = v_old_title order by position, id limit 1;
    if t2 is null then
      insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
      values (r, 2, v_title2, v_body2, 'lab', 10, v_hint2, 'multiple_choice', v_cfg2)
      returning id into t2;
    else
      update tasks set
        position = 2,
        title = v_title2,
        body = v_body2,
        kind = 'lab',
        points = 10,
        hint = v_hint2,
        lab_type = 'multiple_choice',
        lab_config = v_cfg2
      where id = t2;
    end if;
  else
    update tasks set
      position = 2,
      title = v_title2,
      body = v_body2,
      kind = 'lab',
      points = 10,
      hint = v_hint2,
      lab_type = 'multiple_choice',
      lab_config = v_cfg2
    where id = t2;
  end if;

  insert into task_answers(task_id, answer, lab_key) values (t2, v_flag2, v_key2)
  on conflict (task_id) do update
    set answer = excluded.answer,
        lab_key = excluded.lab_key;
end $$;

-- <<< END 049_irrigation_water_sources.sql <<<