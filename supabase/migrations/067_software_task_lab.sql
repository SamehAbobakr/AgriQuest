-- 067: المهمة 4 (البرمجيات) في غرفة الكمبيوتر، ونقل مختبر الهاردوير إليها مع Flag. يُشغّل بعد 066، وآمن للإعادة.
alter table tasks drop constraint if exists tasks_lab_type_check;
alter table tasks add constraint tasks_lab_type_check check (lab_type is null or lab_type in ('image_match','drag_drop','multiple_choice','calc','diagnosis','simulation','hotspots','tractor','engine','receiving','factory','watercards','pathfinder','pcbuild'));

do $mig$
declare d text; r uuid; t uuid; n int;
  branch text := $new$when 'pcbuild' then
      ok := jsonb_typeof(k->'matches') = 'object' and coalesce(p_response->'matches' = k->'matches', false);
    when 'engine' then$new$;
  v_title text := 'البرمجيات وأنظمة التشغيل (Software)';
  v_body text := $body$:::animation
{"html": "<div class=\"flow\"><h2>HARDWARE × SOFTWARE</h2><p>How a computer works</p><div class=\"track\"><div class=\"node\" style=\"animation-delay:0s\"><svg viewBox=\"0 0 64 64\"><circle cx=\"32\" cy=\"20\" r=\"11\"/><path d=\"M12 56c0-26 40-26 40 0\"/></svg><strong>المستخدم</strong><span>INPUT</span></div><i class=\"c\"></i><div class=\"node\" style=\"animation-delay:2s\"><svg viewBox=\"0 0 64 64\"><circle cx=\"32\" cy=\"32\" r=\"11\"/><path d=\"M32 6v11M32 47v11M6 32h11M47 32h11M14 14l8 8M42 42l8 8M50 14l-8 8M22 42l-8 8\"/></svg><strong>نظام التشغيل</strong><span>OPERATING SYSTEM</span></div><i class=\"c\"></i><div class=\"node\" style=\"animation-delay:4s\"><svg viewBox=\"0 0 64 64\"><rect x=\"12\" y=\"12\" width=\"40\" height=\"40\" rx=\"5\"/><rect x=\"23\" y=\"23\" width=\"18\" height=\"18\" rx=\"3\"/><path d=\"M20 4v8M32 4v8M44 4v8M20 52v8M32 52v8M44 52v8\"/></svg><strong>CPU + RAM</strong><span>PROCESSING</span></div><i class=\"c\"></i><div class=\"node\" style=\"animation-delay:6s\"><svg viewBox=\"0 0 64 64\"><rect x=\"8\" y=\"9\" width=\"48\" height=\"46\" rx=\"5\"/><path d=\"M8 20h48M18 31h28M18 39h20M18 47h24\"/></svg><strong>التطبيق</strong><span>APPLICATION</span></div><i class=\"c\"></i><div class=\"node\" style=\"animation-delay:8s\"><svg viewBox=\"0 0 64 64\"><rect x=\"5\" y=\"8\" width=\"54\" height=\"38\" rx=\"4\"/><path d=\"M23 57h18M32 46v11M20 28l8 8 16-17\"/></svg><strong>النتيجة</strong><span>OUTPUT</span></div></div><div class=\"foot\">✓ HARDWARE + SOFTWARE = COMPUTER</div></div>", "css": ".flow{width:100%;text-align:center;font-family:Arial,sans-serif}\n.flow h2{color:#7DD3FC;margin:0;font-size:clamp(14px,3.6vw,28px)}.flow p{color:#94A3B8;margin:4px 0 0;font-size:clamp(9px,1.8vw,13px)}\n.track{display:flex;align-items:center;direction:rtl;margin:4vh 0}\n.node{flex:1;min-width:0;height:clamp(80px,42vh,175px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:2px;border:1px solid #3B5068;border-radius:12px;background:linear-gradient(145deg,#263449,#1E293B);opacity:.55;animation:on 10s infinite}\n.node svg{width:clamp(22px,8vw,58px);height:clamp(22px,8vw,58px);stroke:#7DD3FC;stroke-width:2.2;fill:none;stroke-linecap:round;stroke-linejoin:round}\n.node strong{color:#E2E8F0;font-size:clamp(8px,2vw,15px)}.node span{color:#94A3B8;font-size:clamp(6px,1.2vw,10px)}\n.c{flex:0 0 clamp(8px,3vw,30px);height:2px;background:#475569;position:relative}\n.c::after{content:\"\";position:absolute;width:6px;height:6px;border-radius:50%;background:#7DD3FC;top:-2px;animation:go 2s linear infinite}\n@keyframes on{0%,18%{opacity:1;border-color:#7DD3FC;box-shadow:0 0 16px #38BDF855;transform:translateY(-4px)}22%,100%{opacity:.55}}\n@keyframes go{from{right:-3px}to{right:100%}}\n.foot{display:inline-block;padding:8px 18px;border:1px solid #475569;border-radius:12px;background:#1E293B;color:#BAE6FD;font-weight:bold;font-size:clamp(9px,2vw,15px);direction:ltr}\n@media(max-width:480px){.node span,.flow p{display:none}}\n@media(prefers-reduced-motion:reduce){.node,.c::after{animation:none!important;opacity:1}}", "js": "", "loop": true}
:::

## مقدمة
تعرفنا في المهمة السابقة على المكونات المادية (Hardware). لكن هل يستطيع الكمبيوتر العمل بها فقط؟ لا، فهو يحتاج أيضًا إلى البرمجيات (Software)، وهي البرامج والتعليمات التي تخبره بما يجب عليه فعله.

## 1. ما هي البرمجيات (Software)؟
مجموعة من البرامج والتعليمات التي تجعل الكمبيوتر قادرًا على تنفيذ المهام المختلفة. لا يمكن لمسها، لكن يمكن استخدامها وتشغيلها. من أمثلتها:
- نظام التشغيل Windows.
- برنامج Microsoft Word.
- متصفح Google Chrome.
- برنامج تشغيل الصور والفيديو.

## 2. أنواع البرمجيات

### أولًا: برمجيات النظام (System Software)
تدير مكونات الكمبيوتر وتوفر البيئة اللازمة لتشغيل البرامج الأخرى، ومن أهم أمثلتها أنظمة التشغيل.

### ثانيًا: البرمجيات التطبيقية (Application Software)
يستخدمها الشخص لتنفيذ مهام محددة مثل الكتابة والحساب وتصفح الإنترنت وتعديل الصور:
- Microsoft Word: لكتابة المستندات.
- Microsoft Excel: لتنظيم البيانات وإجراء الحسابات.
- Google Chrome: لتصفح الإنترنت.
- VLC: لتشغيل ملفات الفيديو والصوت.

## 3. ما هو نظام التشغيل (Operating System)؟
هو البرنامج الأساسي الذي يدير عمل الكمبيوتر، وينظم التواصل بين المستخدم والمكونات المادية والبرامج الأخرى. عندما تشغل الكمبيوتر يبدأ في العمل ويتيح لك فتح البرامج وإدارة الملفات. من أشهرها:
- Windows: في أجهزة الكمبيوتر المكتبية والمحمولة.
- Linux: في أجهزة الكمبيوتر والخوادم.
- macOS: لأجهزة كمبيوتر Apple.
- Android: في الهواتف والأجهزة اللوحية.
- iOS: لهواتف iPhone.

## 4. وظائف نظام التشغيل
1. إدارة الملفات والمجلدات: تنظيم البيانات وتسهيل الوصول إليها.
2. إدارة الذاكرة: تنظيم استخدام RAM بين البرامج.
3. إدارة المعالج: تنظيم تنفيذ المهام والعمليات.
4. تشغيل البرامج: توفير البيئة اللازمة للتطبيقات.
5. إدارة الأجهزة: لوحة المفاتيح والفأرة والطابعة وغيرها.
6. واجهة المستخدم: النوافذ والأيقونات والقوائم.

## 5. الفرق بين نظام التشغيل والبرامج التطبيقية
نظام التشغيل يدير الكمبيوتر ويشغله، أما البرامج التطبيقية فهي الأدوات التي تنجز بها مهامك. مثال: عند كتابة تقرير في Word يدير نظام التشغيل موارد الجهاز ويشغل البرنامج، بينما يساعدك Word على كتابة التقرير وتنسيقه.

## الخلاصة
الكمبيوتر يحتاج إلى Hardware وSoftware معًا. وتنقسم البرمجيات إلى برمجيات النظام والبرمجيات التطبيقية، ونظام التشغيل من أهم برمجيات النظام.

افتح المختبر، حل التحديين، ثم اكتب **العلم (Flag)** في خانة الإجابة.$body$;
begin
  -- تصحيح المختبر: يعدّل فرع pcbuild فقط ويترك بقية المختبرات
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);
  if d ~ $re$when 'pcbuild' then$re$ then
    d := regexp_replace(d, $re$when 'pcbuild' then.*?when 'engine' then$re$, branch);
  else
    d := regexp_replace(d, $re$when 'engine' then$re$, branch);
  end if;
  if position($m$k->'matches'$m$ in d) = 0 then raise exception '067: تعذر تعديل submit_lab'; end if;
  execute d;

  select id into r from rooms where slug = 'cf-computer-components';
  if r is null then raise exception '067: الغرفة cf-computer-components غير موجودة'; end if;

  -- المهمة 2 ترجع مهمة قراءة وأسئلة بدون مختبر
  update tasks tk set kind = 'question', lab_type = null, lab_config = null, hint = null,
    main_answer = exists(select 1 from task_answers a where a.task_id = tk.id and a.answer <> '')
  where tk.room_id = r and tk.lab_type = 'pcbuild' and tk.title <> v_title;

  select id into t from tasks where room_id = r and title = v_title;
  if t is null then
    select count(*) into n from tasks where room_id = r and position < 4;
    if n <> 3 then raise exception '067: المتوقع 3 مهام قبل المهمة الرابعة، الموجود %', n; end if;
    update tasks set position = position + 1 where room_id = r and position >= 4;
    insert into tasks(room_id, position, title, kind, points) values (r, 4, v_title, 'lab', 50) returning id into t;
  end if;

  update tasks set body = v_body, kind = 'lab', lab_type = 'pcbuild', main_answer = true,
    lab_config = $cfg${"flag": true, "questions": [{"id": "q1", "text": "تربط المكونات ببعضها وتسمح بتبادل البيانات"}, {"id": "q2", "text": "ينفذ التعليمات والعمليات الحسابية والمنطقية"}, {"id": "q3", "text": "ذاكرة مؤقتة تفقد محتوياتها عند انقطاع الكهرباء"}, {"id": "q4", "text": "يدير موارد الكمبيوتر وينظم التواصل بين المستخدم والمكونات"}, {"id": "q5", "text": "تحفظ نظام التشغيل والملفات بصورة دائمة"}, {"id": "q6", "text": "برامج ينفذ بها المستخدم مهامًا محددة مثل الكتابة والتصفح"}, {"id": "c1", "text": "لوحة المفاتيح", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c2", "text": "Microsoft Word", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c3", "text": "بطاقة الرسوميات", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c4", "text": "Linux", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c5", "text": "قرص SSD", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c6", "text": "Google Chrome", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}], "options": [{"id": "app", "name": "برمجيات تطبيقية"}, {"id": "ram", "name": "ذاكرة RAM"}, {"id": "os", "name": "نظام التشغيل"}, {"id": "mb", "name": "اللوحة الأم"}, {"id": "storage", "name": "وحدات التخزين"}, {"id": "cpu", "name": "المعالج"}]}$cfg$::jsonb,
    hint = 'راجع وظيفة كل مكوّن وبرنامج في مستكشف المختبر.'
  where id = t;

  insert into task_answers(task_id, answer, lab_key) values (t, 'AQ{hardware_meets_software}', $key${"matches": {"q1": "mb", "q2": "cpu", "q3": "ram", "q4": "os", "q5": "storage", "q6": "app", "c1": "hw", "c2": "sw", "c3": "hw", "c4": "sw", "c5": "hw", "c6": "sw"}, "explanation": "الكمبيوتر يعمل بتعاون المكونات المادية مع البرمجيات."}$key$::jsonb)
  on conflict (task_id) do update set answer = excluded.answer, lab_key = excluded.lab_key;
end $mig$;
