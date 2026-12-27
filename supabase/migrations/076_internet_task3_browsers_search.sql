-- 076: إضافة المهمة الثالثة «المتصفحات ومحركات البحث» في غرفة الإنترنت والبحث.
-- مناسبة لمستوى أساسيات ليفل 1: شرح مبسط ومنظم + صورتان مخصصتان + رسم متحرك SVG/CSS + 3 أسئلة.
-- آمنة للإعادة (idempotent) ولا تعدّل المهمتين 1 أو 2.

do $migration$
declare
  r uuid;
  t uuid;
  q uuid;
  task_body text;
  anim_json text;
begin
  select id into r from rooms where slug = 'cf-internet-search';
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
    raise exception '076: غرفة الإنترنت (cf-internet-search) غير موجودة';
  end if;

  anim_json := $anim${"html":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 760 220\" role=\"img\" aria-label=\"كيف يعمل محرك البحث\"><defs><linearGradient id=\"bg3\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0%\" stop-color=\"#0f1726\"/><stop offset=\"100%\" stop-color=\"#16243a\"/></linearGradient></defs><rect width=\"760\" height=\"220\" rx=\"16\" fill=\"url(#bg3)\" stroke=\"#2b3e59\" stroke-width=\"2\"/><text x=\"380\" y=\"34\" text-anchor=\"middle\" fill=\"#a3ea2a\" font-size=\"16\" font-weight=\"700\">مراحل عمل محرك البحث في 3 خطوات بسيطة</text><g><rect x=\"38\" y=\"72\" width=\"172\" height=\"92\" rx=\"12\" fill=\"#1b2a41\" stroke=\"#38bdf8\" stroke-width=\"2\"/><text x=\"124\" y=\"106\" text-anchor=\"middle\" fill=\"#f1f5f9\" font-size=\"14.5\" font-weight=\"700\">1) الزحف</text><text x=\"124\" y=\"128\" text-anchor=\"middle\" fill=\"#7dd3fc\" font-size=\"11\">Crawling</text><text x=\"124\" y=\"148\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"10.5\">اكتشاف الصفحات الجديدة</text></g><g><rect x=\"294\" y=\"72\" width=\"172\" height=\"92\" rx=\"12\" fill=\"#1b2a41\" stroke=\"#f59e0b\" stroke-width=\"2\"/><text x=\"380\" y=\"106\" text-anchor=\"middle\" fill=\"#f1f5f9\" font-size=\"14.5\" font-weight=\"700\">2) الفهرسة</text><text x=\"380\" y=\"128\" text-anchor=\"middle\" fill=\"#fcd34d\" font-size=\"11\">Indexing</text><text x=\"380\" y=\"148\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"10.5\">ترتيب وتخزين الصفحات</text></g><g><rect x=\"550\" y=\"72\" width=\"172\" height=\"92\" rx=\"12\" fill=\"#1b2a41\" stroke=\"#a3ea2a\" stroke-width=\"2\"/><text x=\"636\" y=\"106\" text-anchor=\"middle\" fill=\"#f1f5f9\" font-size=\"14.5\" font-weight=\"700\">3) عرض النتائج</text><text x=\"636\" y=\"128\" text-anchor=\"middle\" fill=\"#bef264\" font-size=\"11\">Ranking</text><text x=\"636\" y=\"148\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"10.5\">إظهار الأنسب لبحثك أولًا</text></g><line x1=\"212\" y1=\"118\" x2=\"292\" y2=\"118\" stroke=\"#38bdf8\" stroke-width=\"2.5\" stroke-dasharray=\"6 5\"/><line x1=\"468\" y1=\"118\" x2=\"548\" y2=\"118\" stroke=\"#f59e0b\" stroke-width=\"2.5\" stroke-dasharray=\"6 5\"/><circle class=\"p1\" cx=\"216\" cy=\"118\" r=\"6.5\" fill=\"#38bdf8\"/><circle class=\"p2\" cx=\"472\" cy=\"118\" r=\"6.5\" fill=\"#f59e0b\"/><rect class=\"glow\" x=\"550\" y=\"72\" width=\"172\" height=\"92\" rx=\"12\" fill=\"none\" stroke=\"#a3ea2a\" stroke-width=\"3\" opacity=\"0\"/><text x=\"380\" y=\"196\" text-anchor=\"middle\" fill=\"#cbd5e1\" font-size=\"11\">كل هذا يتم تلقائيًا قبل أن تكتب كلمة البحث بوقت طويل — لتظهر لك النتائج خلال جزء من الثانية</text></svg>","css":".p1{animation:f1 3.6s linear infinite}.p2{animation:f2 3.6s linear infinite}.glow{animation:g3 3.6s ease-in-out infinite}@keyframes f1{0%{transform:translateX(0);opacity:1}35%{transform:translateX(70px);opacity:1}40%,100%{transform:translateX(70px);opacity:0}}@keyframes f2{0%,34%{transform:translateX(0);opacity:0}38%{transform:translateX(0);opacity:1}70%{transform:translateX(70px);opacity:1}75%,100%{transform:translateX(70px);opacity:0}}@keyframes g3{0%,68%{opacity:0}78%,92%{opacity:.95}100%{opacity:0}}","js":"","loop":true}$anim$;

  task_body := $body$## 1. مقدمة: هل المتصفح هو نفسه محرك البحث؟
كثير من المبتدئين يخلطون بين **المتصفح (Browser)** و**محرك البحث (Search Engine)** ويظنون أنهما شيء واحد.
في الحقيقة، هما **أداتان مختلفتان تعملان معًا** لتساعدك على الوصول للمعلومات بسهولة!

- **المتصفح (Browser):** هو **البرنامج** المثبّت على جهازك لفتح صفحات الويب وعرضها (مثل `Chrome` و`Edge` و`Firefox` و`Safari`).
- **محرك البحث (Search Engine):** هو **موقع إلكتروني** يساعدك على العثور على الصفحات التي لا تعرف رابطها (مثل `Google` و`Bing` و`DuckDuckGo`).

> **تشبيه بسيط:** تخيّل أن الإنترنت مكتبة ضخمة. **المتصفح** هو السيارة التي توصلك إلى المكتبة، و**محرك البحث** هو الفهرس الذي يخبرك أين يوجد الكتاب الذي تريده بالضبط!

## 2. ما هو المتصفح وأهم أجزائه؟
المتصفح هو نافذتك اليومية على الويب. عند فتح أي متصفح ستجد هذه العناصر الأساسية التي تسهل عليك العمل:

![واجهة المتصفح: شريط العنوان والتبويبات وأيقونة القفل والمفضلة](/labs/web-basics/browser-ui.webp "الأجزاء الأساسية للمتصفح: التبويبات، شريط العنوان، علامة القفل الآمن، والمفضلة والسجل")

:::cards
- globe | شريط العنوان (Address Bar) | أساسي | تكتب فيه رابط الموقع مباشرة (مثل `agriquest.eg`) أو تكتب كلمة البحث.
- layers | التبويبات (Tabs) | أساسي | تسمح لك بفتح أكثر من موقع في نافذة واحدة والتنقل بينها بسرعة.
- lock | علامة القفل (HTTPS) | أمان | تدل على أن الاتصال بين جهازك والموقع مشفّر وآمن لحماية بياناتك.
- bookmark | المفضلة والسجل | تنظيم | تساعدك المفضلة على حفظ المواقع المهمة، ويعرض السجل الصفحات التي زرتها سابقًا.
:::

## 3. الفرق بين المتصفح ومحرك البحث في لمحة
| وجه المقارنة | المتصفح (Browser) | محرك البحث (Search Engine) |
| --- | --- | --- |
| **ما هو؟** | برنامج يُثبّت على الكمبيوتر أو الهاتف | موقع إلكتروني يُفتح داخل المتصفح |
| **وظيفته الأساسية** | فتح الصفحات وعرض النصوص والصور والفيديو | البحث عن المواقع وإظهار النتائج الأنسب لك |
| **أمثلة مشهورة** | `Chrome`، `Edge`، `Firefox`، `Safari` | `Google`، `Bing`، `DuckDuckGo` |
| **هل يحتاج إنترنت لفتحه؟** | لا، يفتح البرنامج نفسه لكنه يحتاج إنترنت لفتح المواقع | نعم، لأنه موقع يعمل عبر الإنترنت |

## 4. كيف يعمل محرك البحث؟
محرك البحث لا يبدأ بالبحث في الإنترنت كله في اللحظة التي تضغط فيها على زر **بحث**؛ بل يجهّز عمله مسبقًا عبر **3 خطوات بسيطة**:

![رسم توضيحي لمراحل عمل محرك البحث: الزحف ثم الفهرسة ثم عرض النتائج](/labs/web-basics/search-engine.webp "مراحل عمل محرك البحث: اكتشاف الصفحات، تنظيمها في فهرس ضخم، ثم ترتيب النتائج")

:::animation
$body$ || anim_json || $body$
:::

*يوضح الرسم المتحرك انتقال الصفحة من مرحلة الزحف إلى الفهرسة ثم عرضها في أعلى النتائج.*

1. **الزحف (Crawling):** برامج آلية سريعة تتنقل بين الروابط لاكتشاف صفحات الويب الجديدة أو المحدّثة.
2. **الفهرسة (Indexing):** يقرأ محرك البحث محتوى كل صفحة ويحفظها منظّمةً في قاعدة بيانات ضخمة تشبه مكتبة مرتّبة.
3. **عرض النتائج والترتيب (Ranking):** عندما تكتب سؤالك، يختار المحرك أفضل الصفحات المطابقة لطلبك ويرتّبها لك لتظهر الأنسب في المقدمة.

## 5. كيف تبحث بذكاء وتوفر وقتك؟
كطالب في **أساسيات الزراعة أو الهندسة الزراعية**، طريقة كتابة البحث تغيّر جودة النتائج كثيرًا:

- **اكتب كلمات مفتاحية واضحة:** بدل كتابة جملة طويلة مثل *«أريد أن أعرف لماذا تصفر أوراق القمح»*، اكتب: `أسباب اصفرار أوراق القمح`.
- **استخدم علامتي التنصيص (`" "`):** للبحث عن نفس العبارة بالضبط، مثل: `"الري بالتنقيط"`.
- **ابحث عن ملفات PDF للكتب والأبحاث:** أضف `filetype:pdf` مثل: `أساسيات المساحة الزراعية filetype:pdf`.
- **ابحث داخل موقع معين:** استخدم `site:` مثل: `site:edu نظم الري`.

> **نصيحة أمان لمستوى الأساسيات:** لا تضغط على أي نتيجة بحث غريبة تطلب بياناتك الشخصية أو تحميل برامج غير معروفة. تأكد دائمًا من **اسم الموقع** في شريط العنوان ووجود **HTTPS**.

## 6. مثال عملي لطالب الهندسة الزراعية
تخيّل أنك تكتب تقريرًا سريعًا عن **مضخات المياه الشمسية**:
1. تفتح **المتصفح** (مثل Chrome أو Edge).
2. تدخل إلى **محرك البحث** (مثل Google).
3. تكتب عبارة واضحة مثل: `"مضخات الطاقة الشمسية" الزراعة`.
4. تحفظ الصفحات المفيدة في **المفضلة (Bookmarks)** لترجع إليها أثناء إعداد التقرير.

> **خلاصة المهمة:** **المتصفح** هو البرنامج الذي يعرض الصفحات، و**محرك البحث** هو الخدمة التي تجد لك الصفحات عبر ثلاث مراحل: **الزحف ← الفهرسة ← عرض النتائج**. واستخدام كلمات بحث واضحة يوفّر وقتك ويوصلك لمصادر موثوقة بسرعة.$body$;

  select id into t from tasks where room_id = r and position = 3 order by id limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, 3, 'المتصفحات ومحركات البحث', task_body, 'question', 15, false)
    returning id into t;
  else
    if not exists (select 1 from tasks where id = t and title = 'المتصفحات ومحركات البحث') then
      raise exception '076: المهمة 3 في غرفة الإنترنت مستخدمة بالفعل لعنوان مختلف';
    end if;
    update tasks
    set body = task_body, kind = 'question', main_answer = false, points = 15
    where id = t;
  end if;

  -- السؤال 1: المتصفح
  select id into q from task_questions where task_id = t and position = 1 order by id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, 'ما اسم البرنامج الذي نستخدمه لفتح صفحات الويب وعرضها مثل Chrome أو Edge؟', '_______', 'text')
    returning id into q;
  else
    update task_questions set prompt = 'ما اسم البرنامج الذي نستخدمه لفتح صفحات الويب وعرضها مثل Chrome أو Edge؟', placeholder = '_______', kind = 'text' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q, 'المتصفح|متصفح|متصفح الويب|browser', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = excluded.tolerance;

  -- السؤال 2: الزحف
  select id into q from task_questions where task_id = t and position = 2 order by id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 2, 'ما اسم المرحلة الأولى التي تكتشف بها برامج محرك البحث الصفحات الجديدة على الويب؟', '_____', 'text')
    returning id into q;
  else
    update task_questions set prompt = 'ما اسم المرحلة الأولى التي تكتشف بها برامج محرك البحث الصفحات الجديدة على الويب؟', placeholder = '_____', kind = 'text' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q, 'الزحف|زحف|crawling', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = excluded.tolerance;

  -- السؤال 3: الفهرسة
  select id into q from task_questions where task_id = t and position = 3 order by id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 3, 'ما اسم المرحلة التي ينظم فيها محرك البحث الصفحات ويخزنها في قاعدة بيانات ضخمة؟', '_______', 'text')
    returning id into q;
  else
    update task_questions set prompt = 'ما اسم المرحلة التي ينظم فيها محرك البحث الصفحات ويخزنها في قاعدة بيانات ضخمة؟', placeholder = '_______', kind = 'text' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q, 'الفهرسة|فهرسة|indexing', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = excluded.tolerance;
end
$migration$;
