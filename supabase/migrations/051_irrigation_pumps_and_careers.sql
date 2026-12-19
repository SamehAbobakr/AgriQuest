-- >>> BEGIN 051_irrigation_pumps_and_careers.sql >>>
-- 051: Add two exploratory tasks to the irrigation/water room (agri-eng-water-irrigation):
--   * Task 2 «كيف تصل المياه إلى المزرعة؟» — pumps, centrifugal vs submersible, pumping station
--     components, electric vs internal-combustion drive; kind 'question', no Lab, 2 text questions
--     with one-word answers, secret accepted answers and a letter-count condition
--     (task_questions.letter_count + submit_question).
--   * Task 3 «ماذا يدرس مهندس نظم المياه والري وأين يعمل؟» — 8 study subjects + career paths as
--     illustrated icon cards (no photos), no Lab, no graded questions. Completion reuses the ack
--     mechanism (kind 'ack', placeholder 'content_done') and the room renders it as a single
--     reading-completion button, not a question form.
--   * Task 1 (the watercards challenge from 050) is left untouched.
-- Run after 050. Safe to run more than once.

-- Letter-count condition for short-answer questions: null = no condition (all existing questions).
alter table task_questions add column if not exists letter_count int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_questions_letter_count_check') then
    alter table task_questions add constraint task_questions_letter_count_check
      check (letter_count is null or letter_count between 1 and 60);
  end if;
end $$;

-- submit_question: same as 032 (ack branch) plus an optional exact letter-count gate for text answers.
-- Letter counting strips spaces/tashkeel/tatweel and applies the same Arabic letter normalization as
-- answer matching, so an answer whose letter count differs is rejected before comparing answers.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; letters int; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  if q.kind = 'ack' then
    ok := true;
  else
    select * into a from task_question_answers where question_id = q.id;
    if not found then raise exception 'question has no answer'; end if;
    if q.letter_count is not null then
      letters := char_length(_norm_ar(p_answer));
      if letters <> q.letter_count then
        return jsonb_build_object('correct', false, 'length_mismatch', true, 'expected_length', q.letter_count);
      end if;
    end if;
    if a.tolerance is not null then
      begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
      exception when others then ok := false; end;
    elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
    else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
    end if;
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, case when q.kind = 'ack' then '' else trim(p_answer) end) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;

do $$
declare
  r uuid;
  t1 uuid;
  t2 uuid;
  t3 uuid;
  q1 uuid;
  q2 uuid;
  qack uuid;
  room_slug text := 'agri-eng-water-irrigation';
  v_t2_title text := 'كيف تصل المياه إلى المزرعة؟';
  v_t3_title text := 'ماذا يدرس مهندس نظم المياه والري وأين يعمل؟';
  v_q1 text := 'ما الوظيفة الأساسية لطلمبة المياه في نظام الري؟';
  v_q2 text := 'ما اسم الطلمبة التي تُغمر داخل الماء في البئر أو الخزان؟';
  v_q1_hint text := 'كلمة واحدة من 4 حروف تبدأ بـ «الـ»: هي إعطاء الماء طاقة ليتحرك من المصدر إلى الحقل. اكتب الكلمة بدون علامات ترقيم.';
  v_q2_hint text := 'كلمة واحدة من 7 حروف تبدأ بـ «الـ»: النوع الآخر من الطلمبات يُركّب على سطح الأرض خارج الماء. اكتب الكلمة بدون علامات ترقيم.';
  v_q1_answer text := 'الضخ|الضّخ';
  v_q2_answer text := 'الغاطسة|الغاطسه';
  v_ack_prompt text := 'راجعت بطاقات المواد والمسارات المهنية، وأصبحت جاهزًا للخطوة التالية.';
  v_body2 text;
  v_body3 text;
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'غرفة الري (agri-eng-water-irrigation) غير موجودة أو غير منشورة: نفّذ 051 بعد 049 و050';
  end if;

  select id into t1 from tasks
   where room_id = r and lab_type = 'watercards'
   order by position, id limit 1;
  if t1 is null then
    raise exception 'المهمة الأولى (watercards) غير موجودة: نفّذ 050 قبل 051';
  end if;

  v_body2 := $body$## كيف تصل المياه إلى المزرعة؟

تخيل أن عندك بئرًا عميقًا أو ترعة بعيدة عن الحقل. الماء لا يصعد من نفسه إلى الحقل، ولا يمتلك الضغط الكافي ليصل إلى كل نبات. هنا تظهر **الطلمبة (Pump)**: هي التي تعطي الماء الطاقة اللازمة ليتحرك من المصدر إلى الحقل أو شبكة الري.

### لماذا نحتاج إلى الطلمبات؟

- **رفع المياه** من مصدر منخفض (بئر، ترعة، خزان) إلى الحقل أو خزان أعلى.
- **زيادة الضغط** لتشغيل الرشاشات والنقاطات.
- **نقل كميات كبيرة** من الماء بسرعة مناسبة وفي وقت قصير.

### ما هي طلمبة المياه؟

**طلمبة المياه (Water Pump)** آلة تحول **الطاقة الميكانيكية** (حركة) القادمة من محرك كهربائي أو محرك احتراق داخلي إلى **طاقة هيدروليكية** في الماء (ضغط وحركة)، فتدفعه من مكان إلى آخر.

> **بعبارة واحدة:** الوظيفة الأساسية للطلمبة هي **الضخ (Pumping)**: إعطاء الماء طاقة وضغطًا ليتحرك من المصدر إلى الحقل أو شبكة الري.

### نوعان أساسيان من الطلمبات

#### 1) الطلمبة الطاردة المركزية (Centrifugal Pump)

![طلمبة طاردة مركزية أحادية الكتلة — صورة: KishanMalaviyaatCHETAK ELECTRICALS، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-pump-centrifugal.jpg)

تعمل بواسطة **الدوّار/الريشة (Impeller)** الذي يدور داخل جسم الطلمبة، فيقذف الماء إلى الخارج ويولّد ضغطًا يدفعه في ماسورة الطرد. تُركّب عادةً **على سطح الأرض** بجانب المصدر أو داخل غرفة الطلمبات، ويسحبها الماء عبر **ماسورة السحب (Suction Pipe)**.

- **مكان التركيب الشائع:** على سطح الأرض خارج الماء (محطة رفع أو بجوار خزان/ترعة).
- **طريقة الاستخدام:** مناسبة للمياه النظيفة نسبيًا، ولضخ كميات كبيرة في محطات الرفع وشبكات الري بالرش والتنقيط.

#### 2) الطلمبة الغاطسة (Submersible Pump)

![طلمبة غاطسة داخل أنبوب بئر — صورة: Mar11، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-pump-submersible.jpg)

الطلمبة والمحرك الكهربائي معًا في جسم مغلق محكم ضد الماء، ويُغمر الجسم **داخل الماء** في البئر أو الخزان. تدفع الماء من العمق مباشرة إلى أعلى عبر ماسورة الطرد، فلا تحتاج إلى ماسورة سحب طويلة من السطح.

> **بعبارة أخرى:** الطلمبة التي تُغمر داخل الماء في البئر أو الخزان هي **الطلمبة الغاطسة (Submersible Pump)**.

- **مكان التركيب الشائع:** مغمورة داخل الماء في البئر أو الخزان.
- **طريقة الاستخدام:** مناسبة للآبار العميقة والخزانات، وتعمل بهدوء نسبيًا؛ تحتاج اختيارًا مناسبًا للعمق والتصريف وتأمينًا للكهرباء.

### مقارنة سريعة

| وجه المقارنة | الطلمبة الطاردة المركزية (Centrifugal) | الطلمبة الغاطسة (Submersible) |
| --- | --- | --- |
| مكان التركيب | على سطح الأرض خارج الماء (غرفة الطلمبات أو بجوار المصدر) | مغمورة داخل الماء في البئر أو الخزان |
| طريقة الاستخدام | تسحب الماء عبر ماسورة السحب ثم تدفعه إلى شبكة الري | تدفع الماء من داخل الماء إلى أعلى عبر ماسورة الطرد |
| الأنسب لـ | المصادر السطحية والخزانات ومحطات الرفع | الآبار العميقة والخزانات |

> **الفرق الأساسي:** الطلمبة الطاردة المركزية تُركّب على سطح الأرض خارج الماء، بينما الطلمبة الغاطسة تُغمر داخل الماء في البئر أو الخزان.

### محطة الرفع (Pumping Station): كيف ينتقل الماء؟

![مخطط مبسط لمحطة رفع مياه زراعية](/labs/water-pump-station-diagram.svg)

مكونات محطة الرفع الأساسية بالترتيب:

1. **مصدر المياه (Water Source):** بئر، ترعة، خزان، أو بحيرة.
2. **ماسورة السحب (Suction Pipe):** تنقل الماء من المصدر إلى الطلمبة (لا توجد في الطلمبة الغاطسة؛ لأن الطلمبة نفسها داخل الماء).
3. **الطلمبة (Pump):** ترفع الماء وتعطيه الضغط اللازم.
4. **المحرك (Motor / Engine):** يدير الطلمبة ويوفر الطاقة الميكانيكية.
5. **ماسورة الطرد (Discharge Pipe):** تنقل الماء إلى الحقل أو شبكة الري (رش/تنقيط) أو الخزان.

![محطة رفع مياه زراعية بمواسير الطرد — صورة: Le plombier du désert، CC BY-SA 4.0، ويكيميديا كومنز](/labs/water-pump-station.jpg)

### تشغيل الطلمبة: كهرباء أم محرك احتراق داخلي؟

- **محرك كهربائي (Electric Motor):** هادئ ونظيف وأسهل في التشغيل الآلي والصيانة، لكنه يحتاج مصدر كهرباء مناسبًا (شبكة أو طاقة شمسية).
- **محرك احتراق داخلي (Internal Combustion Engine):** يعمل بالديزل أو البنزين، ومفيد حيث لا تتوفر الكهرباء، لكنه يحتاج وقودًا وصيانة أكثر، ويصدر ضوضاء وعوادم.

> **اختيار الطلمبة والمحرك** يعتمد على: كمية المياه المطلوبة، ارتفاع الرفع، نوع المصدر (بئر عميق أم ترعة)، وتوفر الكهرباء أو الوقود.

## اختبر فهمك

بعد قراءة الشرح، أجب عن السؤالين التاليين. إجابة كل سؤال **كلمة واحدة**، وعدد حروفها موضح بعدد الشرطات السفلية في خانة الإجابة، ولا تُقبل إجابة يختلف عدد حروفها. يمكنك الرجوع إلى الفقرات أعلاه، والإجابة الصحيحة لا تظهر قبل المحاولة.$body$;

  v_body3 := $body$## ماذا يدرس مهندس نظم المياه والري؟

مهندس نظم المياه والري (Water Systems & Irrigation Engineer) لا يقتصر عمله على تركيب المواسير. هو يخطط ويحسب ويصمم وينفذ أنظمة تنقل الماء من المصدر إلى النبات ثم تصرف الزائد، بحيث يصل الماء المناسب في الوقت المناسب وبأقل هدر ممكن.

## أولًا: المواد التي يدرسها (ماذا يدرس؟)

:::cards
- 💧 | الري السطحي (Surface Irrigation) | توصيل الماء إلى سطح الحقل بالجاذبية عبر قنوات أو خطوط. يدرس المهندس ميل الأرض وطول الخطوط وزمن دخول الماء حتى يروي كل جزء بدون إغراق النبات أو هدر الماء. **واقعيًا:** يُستخدم كثيرًا في الأراضي المستوية ومحاصيل مثل الحبوب والأرز.
- 🌧️ | الري بالرش (Sprinkler Irrigation) | شبكة مواسير ورشاشات توزع الماء مثل المطر. يدرس المهندس الضغط المناسب والمسافات بين الرشاشات وتصريف كل رشاش. **واقعيًا:** مناسب للأراضي غير المستوية والخضر والأعلاف والمحاصيل التي تحتاج تغطية منتظمة.
- 💦 | الري بالتنقيط (Drip Irrigation) | إيصال الماء ببطء إلى جذر النبات عبر النقاطات (Emitters) والخراطيم. يدرس المهندس عدد النقاطات وتصريفها لكل نبات وزمن التشغيل. **واقعيًا:** يوفّر الماء ويقلل الأعشاب والأمراض الورقية لأنه يبلل منطقة الجذور فقط.
- 🌊 | الصرف الزراعي (Agricultural Drainage) | التخلص من الماء الزائد فوق سطح الأرض أو تحت سطحها عبر مصارف مفتوحة أو مواسير صرف مطمورة. **واقعيًا:** يحمي الجذور من الاختناق ويمنع ارتفاع منسوب الماء وتملّح التربة، خاصة بعد الأمطار الغزيرة أو الري الزائد.
- ⚙️ | الطلمبات (Pumps) | اختيار الطلمبة المناسبة (طاردة مركزية أو غاطسة) وحساب كمية المياه المطلوبة (التصريف) وارتفاع الرفع والطاقة اللازمة. **واقعيًا:** الطلمبة هي قلب محطة الرفع التي تنقل الماء من المصدر إلى الحقل أو الخزان.
- 🔥 | محركات الاحتراق الداخلي (Internal Combustion Engines) | كيف يحوّل المحرك الوقود (ديزل/بنزين) إلى حركة ميكانيكية تدير الطلمبة، وما يلزمه للعمل من وقود وزيت وتبريد وهواء. **واقعيًا:** يُستخدم لتشغيل مضخات الري في الحقول البعيدة التي لا يصل إليها كهرباء.
- 📐 | استصلاح الأراضي والمساحة (Land Reclamation & Surveying) | قراءة الخريطة ورفع المناسيب والحدود وحساب الميول وحجوم الحفر والردم قبل الزراعة وتصميم الشبكات. **واقعيًا:** بدون مساحة دقيقة قد يسير الماء في الاتجاه الخطأ أو يغرق جزء من الأرض، وتساعد المساحة أيضًا في استصلاح الأراضي غير الصالحة للزراعة.
- 💻 | التصميم باستخدام AutoCAD | رسم مخططات شبكات الري والصرف والخزانات ومحطات الرفع والمقاطع التنفيذية بدقة على الحاسوب. **واقعيًا:** المخططات هي «خريطة العمل» التي يقرؤها المهندس في المكتب والفني في الموقع ليعرف أين تمر المواسير وأقطارها ومناسيبها.
:::

## ثانيًا: أين يعمل مهندس نظم المياه والري؟ (المسارات المهنية)

> **تخصصك الأساسي** هو هندسة نظم المياه والري: شبكات الري والصرف، الطلمبات، الخزانات، ومحطات الرفع. أما مسارات مثل اللاندسكيب والزراعة المائية والمساحة المتخصصة فهي **مجالات إضافية ممكنة** يمكن دخولها بمهارات ودورات مناسبة، وليست وظائف مضمونة بعد التخرج.

### المسارات الأساسية المرتبطة مباشرة بالتخصص

:::cards
- 🏗️ | مهندس ري الموقع (Site Irrigation Engineer) | مسار أساسي | يشرف على تنفيذ شبكات الري والصرف في الموقع: قراءة المخططات، ومتابعة الحفر والتركيب والاختبار، وحل المشكلات مع العمال والمقاول. **المهارات:** إشراف، تواصل، قراءة رسومات، ومتابعة جودة.
- 📝 | مهندس المكتب الفني (Technical Office Engineer) | مسار أساسي | يحوّل التصميم إلى رسومات تنفيذية وكميات وجداول وحسابات ومستندات للمشروع، وينسّق بين المكتب والموقع. **المهارات:** AutoCAD، حسابات الكميات، تنظيم ومراجعة.
:::

### مسارات إضافية ممكنة (تحتاج مهارات أو دورات خاصة)

:::cards
- 📍 | مهندس المساحة (Surveying Engineer) | مسار إضافي | المساحة مهارة أساسية في الاستصلاح وتصميم الشبكات، ويمكن التخصص فيها كمسار إضافي باستخدام أجهزة مثل الـTotal Station والـGPS. **ملاحظة:** يحتاج تدريبًا عمليًا على الأجهزة والبرامج.
- 🌿 | مهندس اللاندسكيب الناعم (Softscape Engineer) | مسار إضافي | يهتم بالنباتات والمسطحات الخضراء والتشجير وتوزيع النباتات وأنظمة ري الحدائق. **ملاحظة:** مسار إضافي يحتاج معرفة بالنباتات وتصميم الحدائق.
- 🧱 | مهندس اللاندسكيب الصلب (Hardscape Engineer) | مسار إضافي | يهتم بالأرصفة والممرات والبردورات والأسوار والبرك والنوافير والأعمال الخرسانية في المساحات الخارجية. **ملاحظة:** مسار إضافي يميل إلى التصميم الإنشائي والمعماري للمساحات الخارجية.
- 🌳 | مهندس اللاندسكيب (Landscape Engineer) | مسار إضافي | يجمع التخطيط المتكامل للمساحات الخارجية: النباتات والمسارات والإضاءة والصرف وأنظمة الري. **ملاحظة:** مسار إضافي يجمع بين الجانب الزراعي والتصميمي والهندسي.
- 🐟 | الزراعة المائية والأكوابونيك (Hydroponics & Aquaponics) | مسار إضافي | الزراعة المائية (Hydroponics) تعني زراعة النباتات بدون تربة في محلول مغذٍ، والأكوابونيك (Aquaponics) يدمج تربية الأسماك مع النباتات في دورة مياه واحدة. يدرس المهندس فيها كمية المياه والأكسجين والمغذيات والحموضة (pH) وتشغيل المضخات. **ملاحظة:** مسار إضافي متخصص يحتاج دورات وتدريبًا عمليًا.
:::

### خلاصة المسارات

| المسار | موقعه من تخصص نظم المياه والري |
| --- | --- |
| مهندس ري الموقع / المكتب الفني | مسار أساسي مباشر |
| مهندس المساحة | مهارة أساسية في الاستصلاح، وتخصص إضافي ممكن |
| اللاندسكيب (ناعم / صلب / عام) | مسار إضافي يحتاج معرفة بالنباتات والتصميم |
| الزراعة المائية والأكوابونيك | مسار إضافي متخصص يحتاج دورات وتدريبًا |

> **تذكير مهم:** هذه مسارات ممكنة وليست ضمانًا لوظيفة. يختلف سوق العمل من بلد لآخر ومن سنة لأخرى، وبعض المسارات تحتاج دورات أو خبرة عملية. ابدأ بأساس قوي في تخصصك ثم طوّر مهاراتك حسب اهتمامك.

## الخلاصة

مهندس نظم المياه والري يفهم دورة الماء من المصدر إلى الجذر ثم إلى الصرف، ويترجم ذلك إلى تصميمات وحسابات وتنفيذ. ركّز على المواد الأساسية، وتعلّم **AutoCAD** والمساحة والحسابات، ثم استكشف المسارات الإضافية التي تناسبك.

بعد الانتهاء من القراءة اضغط زر **«أنهيت قراءة المهمة»** بالأسفل لإكمال المهمة.$body$;

  -- ---------------------------------------------------------------------------------------------
  -- Task 2: pumps and how water reaches the farm (2 short-answer questions, no Lab).
  -- ---------------------------------------------------------------------------------------------
  select id into t2 from tasks
   where room_id = r and title = v_t2_title
   order by position, id limit 1;
  if t2 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, main_answer)
    values (r, 2, v_t2_title, v_body2, 'question', 15, null, false)
    returning id into t2;
  else
    update tasks set
      position = 2,
      title = v_t2_title,
      body = v_body2,
      kind = 'question',
      points = 15,
      hint = null,
      main_answer = false,
      lab_type = null,
      lab_config = null
    where id = t2;
  end if;

  select id into q1 from task_questions
   where task_id = t2 and position = 1
   order by id limit 1;
  if q1 is null then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind, letter_count)
    values (t2, 1, v_q1, v_q1_hint, '____', 'text', 4)
    returning id into q1;
  else
    update task_questions set
      position = 1,
      prompt = v_q1,
      hint = v_q1_hint,
      placeholder = '____',
      kind = 'text',
      letter_count = 4
    where id = q1;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q1, v_q1_answer, null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  select id into q2 from task_questions
   where task_id = t2 and position = 2
   order by id limit 1;
  if q2 is null then
    insert into task_questions(task_id, position, prompt, hint, placeholder, kind, letter_count)
    values (t2, 2, v_q2, v_q2_hint, '_______', 'text', 7)
    returning id into q2;
  else
    update task_questions set
      position = 2,
      prompt = v_q2,
      hint = v_q2_hint,
      placeholder = '_______',
      kind = 'text',
      letter_count = 7
    where id = q2;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (q2, v_q2_answer, null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  delete from task_questions where task_id = t2 and id not in (q1, q2);

  -- ---------------------------------------------------------------------------------------------
  -- Task 3: what the water-systems engineer studies and where they work.
  -- Icon cards only, no photos, no Lab, no graded questions: completion is a reading ack rendered
  -- by Room.jsx as a single button (placeholder 'content_done').
  -- ---------------------------------------------------------------------------------------------
  select id into t3 from tasks
   where room_id = r and title = v_t3_title
   order by position, id limit 1;
  if t3 is null then
    insert into tasks(room_id, position, title, body, kind, points, hint, main_answer)
    values (r, 3, v_t3_title, v_body3, 'question', 10, null, false)
    returning id into t3;
  else
    update tasks set
      position = 3,
      title = v_t3_title,
      body = v_body3,
      kind = 'question',
      points = 10,
      hint = null,
      main_answer = false,
      lab_type = null,
      lab_config = null
    where id = t3;
  end if;

  select id into qack from task_questions
   where task_id = t3 and kind = 'ack'
   order by position, id limit 1;
  if qack is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind, letter_count)
    values (t3, 1, v_ack_prompt, 'content_done', 'ack', null)
    returning id into qack;
  else
    update task_questions set
      position = 1,
      prompt = v_ack_prompt,
      placeholder = 'content_done',
      kind = 'ack',
      letter_count = null
    where id = qack;
  end if;
  insert into task_question_answers(question_id, answer, tolerance)
  values (qack, 'ack', null)
  on conflict (question_id) do update set answer = excluded.answer, tolerance = null;

  delete from task_questions where task_id = t3 and id <> qack;
end $$;

-- <<< END 051_irrigation_pumps_and_careers.sql <<<
