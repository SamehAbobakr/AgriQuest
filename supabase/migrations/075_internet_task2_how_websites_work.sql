-- 075: إضافة المهمة الثانية «كيف تعمل مواقع الويب؟» في غرفة الإنترنت والبحث.
-- تتضمن: شرحًا تفاعليًا مفصلًا بأسلوب منظم + صورتين مخصصتين + رسم متحرك SVG/CSS + 3 أسئلة.
-- آمنة للإعادة (idempotent) ولا تعدّل المهمة الأولى أو أي مهمة أخرى.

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
    raise exception '075: غرفة الإنترنت (cf-internet-search) غير موجودة';
  end if;

  anim_json := $anim${"html":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 760 220\" role=\"img\" aria-label=\"رحلة تحميل موقع ويب\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0%\" stop-color=\"#0f1726\"/><stop offset=\"100%\" stop-color=\"#16243a\"/></linearGradient></defs><rect width=\"760\" height=\"220\" rx=\"16\" fill=\"url(#bg)\" stroke=\"#2b3e59\" stroke-width=\"2\"/><text x=\"380\" y=\"34\" text-anchor=\"middle\" fill=\"#a3ea2a\" font-size=\"16\" font-weight=\"700\">رحلة فتح موقع إلكتروني من المتصفح إلى الخادم</text><g class=\"node\"><rect x=\"40\" y=\"72\" width=\"140\" height=\"86\" rx=\"12\" fill=\"#1b2a41\" stroke=\"#38bdf8\" stroke-width=\"2\"/><text x=\"110\" y=\"108\" text-anchor=\"middle\" fill=\"#f1f5f9\" font-size=\"14\" font-weight=\"700\">المتصفح</text><text x=\"110\" y=\"132\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"11\">Browser (Client)</text></g><g class=\"node\"><rect x=\"310\" y=\"72\" width=\"140\" height=\"86\" rx=\"12\" fill=\"#1b2a41\" stroke=\"#f59e0b\" stroke-width=\"2\"/><text x=\"380\" y=\"108\" text-anchor=\"middle\" fill=\"#f1f5f9\" font-size=\"14\" font-weight=\"700\">خادم DNS</text><text x=\"380\" y=\"132\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"11\">الاسم ← IP</text></g><g class=\"node\"><rect x=\"580\" y=\"72\" width=\"140\" height=\"86\" rx=\"12\" fill=\"#1b2a41\" stroke=\"#a3ea2a\" stroke-width=\"2\"/><text x=\"650\" y=\"108\" text-anchor=\"middle\" fill=\"#f1f5f9\" font-size=\"14\" font-weight=\"700\">خادم الويب</text><text x=\"650\" y=\"132\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"11\">Web Server</text></g><line x1=\"182\" y1=\"100\" x2=\"308\" y2=\"100\" stroke=\"#f59e0b\" stroke-width=\"2.5\" stroke-dasharray=\"6 5\"/><line x1=\"308\" y1=\"132\" x2=\"182\" y2=\"132\" stroke=\"#38bdf8\" stroke-width=\"2.5\" stroke-dasharray=\"6 5\"/><line x1=\"182\" y1=\"182\" x2=\"578\" y2=\"182\" stroke=\"#a3ea2a\" stroke-width=\"2.5\" opacity=\"0.45\"/><path d=\"M110 160 L110 182 L650 182 L650 160\" fill=\"none\" stroke=\"#a3ea2a\" stroke-width=\"2.5\" stroke-dasharray=\"8 6\"/><circle class=\"pkt1\" cx=\"190\" cy=\"100\" r=\"6\" fill=\"#f59e0b\"/><circle class=\"pkt2\" cx=\"300\" cy=\"132\" r=\"6\" fill=\"#38bdf8\"/><circle class=\"pkt3\" cx=\"110\" cy=\"182\" r=\"7\" fill=\"#a3ea2a\"/><text x=\"245\" y=\"90\" text-anchor=\"middle\" fill=\"#fcd34d\" font-size=\"10.5\">1) ما الـ IP؟</text><text x=\"245\" y=\"149\" text-anchor=\"middle\" fill=\"#7dd3fc\" font-size=\"10.5\">2) العنوان الرقمي</text><text x=\"380\" y=\"203\" text-anchor=\"middle\" fill=\"#bef264\" font-size=\"11\">3) طلب HTTP GET ←  |  4) استجابة 200 OK (HTML + CSS + JS) →</text></svg>","css":".pkt1{animation:move1 4.2s linear infinite}.pkt2{animation:move2 4.2s linear infinite}.pkt3{animation:move3 4.2s ease-in-out infinite}@keyframes move1{0%{transform:translateX(0);opacity:1}28%{transform:translateX(112px);opacity:1}32%,100%{transform:translateX(112px);opacity:0}}@keyframes move2{0%,28%{transform:translateX(0);opacity:0}32%{transform:translateX(0);opacity:1}58%{transform:translateX(-112px);opacity:1}62%,100%{transform:translateX(-112px);opacity:0}}@keyframes move3{0%,56%{transform:translateX(0);opacity:0}60%{transform:translateX(0);opacity:1}80%{transform:translateX(540px);opacity:1}96%{transform:translateX(0);opacity:1}100%{transform:translateX(0);opacity:0}}","js":"","loop":true}$anim$;

  task_body := $body$## 1. مقدمة: ماذا يحدث عندما تكتب رابط موقع؟
عندما تكتب اسم موقع مثل `agriquest.eg` في متصفحك وتضغط **Enter**، تظهر لك الصفحة خلال أجزاء من الثانية!
لكن خلف هذه اللحظة البسيطة تدور سلسلة سريعة ومنظمة من الخطوات بين جهازك وخوادم موزعة حول العالم.

في المهمة السابقة عرفت ما هو **الإنترنت** والفرق بينه وبين **الويب**. الآن سنغوص خطوة أعمق لنفهم **كيف تعمل مواقع الويب فعلًا** خطوة بخطوة.

![رسم توضيحي لاتصال المتصفح بالخادم وقاعدة البيانات](/labs/web-basics/client-server.webp "نموذج العميل والخادم (Client-Server): المتصفح يرسل الطلب والخادم يعيد ملفات الموقع")

## 2. نموذج العميل والخادم (Client–Server)
معظم مواقع الويب تعتمد على فكرة أساسية تُسمّى **العميل والخادم (Client–Server Model)**:

- **العميل (Client):** هو جهازك ومتصفح الويب (مثل Chrome أو Edge أو Firefox). مهمته إرسال الطلبات وعرض الصفحات لك بشكل مرئي.
- **الخادم (Server):** هو جهاز كمبيوتر قوي يعمل على مدار الساعة ويخزّن ملفات الموقع (الصفحات، الصور، البيانات).
- **قاعدة البيانات (Database):** مكان منظم على الخادم يُحفظ فيه المحتوى المتغيّر مثل حسابات المستخدمين، الدروس، الدرجات، أو قراءات حساسات المزرعة.

> **ملاحظة:** الخادم لا «يتوقع» ماذا تريد؛ بل ينتظر حتى يصل إليه **طلب (Request)** واضح من المتصفح، ثم يرد عليه بـ **استجابة (Response)**.

## 3. رحلة فتح الموقع في 4 خطوات
:::animation
$body$ || anim_json || $body$
:::

*يوضح الرسم المتحرك دور خادم DNS ثم تبادل طلب HTTP واستجابة 200 OK بين المتصفح وخادم الويب.*

1. **البحث عن العنوان عبر DNS:**
   الأجهزة على الإنترنت لا تتعامل بأسماء الكلمات، بل بعناوين رقمية تُسمى **IP Address** (مثل `93.184.216.34`).
   يقوم نظام **DNS (Domain Name System)** — وهو أشبه بدليل هاتف للإنترنت — بتحويل اسم الموقع السهل إلى عنوانه الرقمي.
2. **إرسال طلب HTTP / HTTPS:**
   بعد معرفة الـ `IP`، يرسل متصفحك رسالة منظمة تسمى **طلب (Request)** إلى خادم الويب يطلب فيها الصفحة المطلوبة.
   استخدام **`HTTPS`** يعني أن الاتصال **مشفّر وآمن** لحماية كلمات المرور والبيانات أثناء انتقالها.
3. **معالجة الطلب في الخادم:**
   يستلم الخادم الطلب، يبحث عن الملفات أو يقرأ البيانات من قاعدة البيانات، ثم يجهّز الرد المناسب.
4. **إرسال الاستجابة وعرض الصفحة:**
   يرسل الخادم **استجابة (Response)** تحتوي على رمز حالة (Status Code) ومحتوى الصفحة، ليقوم المتصفح بترجمتها وعرضها أمامك.

## 4. كيف يبدو الطلب والاستجابة خلف الكواليس؟
عندما تطلب صفحة البداية من موقع ويب، يرسل المتصفح رسالة نصية شبيهة بهذا الشكل:

```text
GET /index.html HTTP/1.1
Host: agriquest.eg
User-Agent: Chrome/126.0
```

ويرد خادم الويب برسالة تحتوي على **رمز الحالة (Status Code)** ثم محتوى الصفحة:

```text
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8

<!doctype html>
<html>...محتوى الصفحة...</html>
```

## 5. أشهر رموز الحالة (HTTP Status Codes)
هذه الرموز يرسلها الخادم مع كل رد لتخبر المتصفح بنتيجة الطلب:

| الرمز | المعنى | مثال شائع |
| --- | --- | --- |
| `200` | `OK` — نجح الطلب | تم فتح الصفحة بنجاح |
| `301` | تحويل دائم (Redirect) | انتقال الموقع إلى رابط جديد |
| `403` | ممنوع (Forbidden) | لا تملك صلاحية فتح هذا المجلد |
| `404` | غير موجود (Not Found) | كتبت رابطًا خاطئًا أو صفحة محذوفة |
| `500` | خطأ داخلي في الخادم | عطل أو خطأ برمجي على الخادم |

> **تنبيه أمني ومهني:** رموز الحالة ليست للمبرمجين فقط؛ بل تساعد أي مهندس أو مختبر أمان على فهم ما إذا كانت الصفحة موجودة (`200`) أو محمية (`403`) أو مفقودة (`404`).

## 6. من ماذا تتكوّن صفحة الويب؟
عندما يستقبل المتصفح ملفات الموقع، يجمع بين ثلاث تقنيات أساسية لتظهر الصفحة بشكلها الكامل والتفاعلي:

![الطبقات الثلاث لبناء صفحة الويب: الهيكل والتنسيق والتفاعل](/labs/web-basics/web-layers.webp "الطبقات الثلاث للويب: HTML للهيكل، وCSS للتنسيق والتصميم، وJavaScript للتفاعل")

:::cards
- layers | HTML | الهيكل | تبني العمود الفقري للصفحة: العناوين، الفقرات، القوائم، الجداول، والروابط.
- palette | CSS | التصميم | تتحكم في الألوان، الخطوط، المسافات، وترتيب العناصر لتناسب الهاتف والكمبيوتر.
- zap | JavaScript | التفاعل | تضيف الحياة والمنطق: الأزرار، الفلاتر، التحقق من الإجابات، وتحديث البيانات دون إعادة تحميل.
:::

## 7. المواقع الثابتة مقابل المواقع الديناميكية
ليس كل موقع ويب يعمل بنفس الطريقة داخل الخادم:

| النوع | كيف يعمل؟ | مثال |
| --- | --- | --- |
| **موقع ثابت (Static)** | يعرض نفس الملفات الجاهزة لكل زائر تقريبًا | صفحة تعريفية بسيطة أو كتيب إرشادي |
| **موقع ديناميكي (Dynamic)** | يولّد المحتوى حسب المستخدم وقاعدة البيانات | منصة **AgriQuest** ولوحة متابعة مزرعتك |

## 8. كيف ينعكس ذلك على أنظمة الزراعة الحديثة؟
تخيّل لوحة متابعة لنظام **ري ذكي** في مزرعة:
- المتصفح على هاتفك يطلب صفحة حالة الحقل عبر **`HTTPS`**.
- الخادم يقرأ آخر قياس رطوبة تربة من **قاعدة البيانات**.
- يرد الخادم برمز **`200 OK`** وبيانات القياس، فتقوم **`JavaScript`** بتحديث الرسم البياني أمامك فورًا.

> **خلاصة المهمة:** كل نقرة داخل أي موقع تمر عبر سلسلة واضحة: **DNS ← طلب HTTP/HTTPS ← معالجة الخادم ← استجابة برمز حالة ← عرض الصفحة بـ HTML وCSS وJavaScript**. فهم هذه الدورة يضعك على أول طريق التعامل مع الويب والأنظمة الرقمية باحترافية.$body$;

  select id into t from tasks where room_id = r and position = 2 order by id limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, 2, 'كيف تعمل مواقع الويب؟', task_body, 'question', 15, false)
    returning id into t;
  else
    if not exists (select 1 from tasks where id = t and title = 'كيف تعمل مواقع الويب؟') then
      raise exception '075: المهمة 2 في غرفة الإنترنت مستخدمة بالفعل لعنوان مختلف';
    end if;
    update tasks
    set body = task_body, kind = 'question', main_answer = false, points = 15
    where id = t;
  end if;

  -- السؤال 1: DNS
  select id into q from task_questions where task_id = t and position = 1 order by id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, 'ما النظام المسؤول عن تحويل اسم الموقع إلى عنوان رقمي (IP)؟', '___', 'text')
    returning id into q;
  else
    update task_questions set prompt = 'ما النظام المسؤول عن تحويل اسم الموقع إلى عنوان رقمي (IP)؟', placeholder = '___', kind = 'text' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q, 'DNS', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = excluded.tolerance;

  -- السؤال 2: رمز الحالة 200
  select id into q from task_questions where task_id = t and position = 2 order by id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 2, 'ما رمز الحالة (HTTP Status Code) الذي يدل على نجاح الطلب وفتح الصفحة؟', '___', 'number')
    returning id into q;
  else
    update task_questions set prompt = 'ما رمز الحالة (HTTP Status Code) الذي يدل على نجاح الطلب وفتح الصفحة؟', placeholder = '___', kind = 'number' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q, '200', 0)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = excluded.tolerance;

  -- السؤال 3: HTML
  select id into q from task_questions where task_id = t and position = 3 order by id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 3, 'ما اللغة المسؤولة عن بناء الهيكل الأساسي لصفحة الويب (العناوين والفقرات والجداول)؟', '____', 'text')
    returning id into q;
  else
    update task_questions set prompt = 'ما اللغة المسؤولة عن بناء الهيكل الأساسي لصفحة الويب (العناوين والفقرات والجداول)؟', placeholder = '____', kind = 'text' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q, 'HTML', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = excluded.tolerance;
end
$migration$;
