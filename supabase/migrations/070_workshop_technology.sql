-- A single workshop safety room in agricultural engineering. Safe to rerun.
do $migration$
declare
  p uuid; m uuid; r uuid; t uuid; q uuid; i int;
  titles text[] := array['أول يوم في الورشة','معدات الوقاية الشخصية','مخاطر العمل داخل الورشة','كيف تتصرف في حالة الخطر؟'];
  bodies text[] := array[
$body$## جولة البداية
ورشة الهندسة الزراعية تجمع بين فحص الآلات وصيانتها وقياس أجزائها. قبل أي عمل، تعرّف على مسارات الحركة ومواقع التجمع ووسائل الإبلاغ، واسأل المشرف عن حدود المناطق المسموح بدخولها.

![مشهد حقيقي لفحص جرار داخل ورشة ريفية](/labs/workshop-zones.webp)

## أقسام الورشة ووظائفها
- منطقة الاستلام والفحص الأولي لتسجيل حالة الجرار أو المعدة وملاحظة التلف الظاهر قبل العمل.
- منطقة الصيانة الميكانيكية لفحص الأجزاء ونقل الحركة تحت إشراف المختص.
- منطقة الكهرباء والقياس لفحص المكونات بواسطة أشخاص مؤهلين.
- منطقة اللحام والجلخ للأعمال التي تنتج حرارة وشررًا، مع فصلها عن المواد القابلة للاشتعال.
- مخزن الأدوات وقطع الغيار لحفظ الأدوات في أماكنها وفصل القطع الصالحة عن التالفة.

## موقف تطبيقي
وصل جرار بعد موسم الحصاد. يبدأ الفحص بتسجيل حالته وملاحظات المشغل في منطقة الاستلام. لا تدخل منطقة التشغيل قبل توجيه المشرف. حافظ على الممرات ومخارج الطوارئ خالية.$body$,
$body$## الوقاية تبدأ بتقييم المهمة
تُختار معدات الوقاية بحسب الخطر وتقييم المشرف. افحص سلامتها وملاءمتها قبل الاستخدام، واستبدل التالف منها. لا تعوض معدات الوقاية عن الحواجز أو عزل مصادر الخطر.

![خوذة ونظارات وقفازات وقاية](/labs/workshop-ppe.webp)

## معدات شائعة
- نظارات السلامة تحمي العين من الجسيمات المتطايرة. قد تلزم حماية إضافية للوجه حسب المهمة.
- الخوذة تحمي الرأس عند وجود خطر سقوط أجسام أو الاصطدام بعوائق علوية.
- حذاء الأمان يساعد في حماية القدم من الأجسام الثقيلة والمخاطر الأرضية المناسبة لتصنيفه.
- القفازات تُختار حسب الحرارة أو الحواف أو المواد المستخدمة. قد تزيد القفازات خطر الانجذاب قرب الأجزاء الدوارة، فاتبع تقييم المخاطر وتعليمات المشرف.
- واقيات السمع تُستخدم عند مستويات الضوضاء التي يحددها تقييم الورشة.

## مثال
عند وجود جسيمات معدنية متطايرة، يلزم تقييم حماية العين والوجه المناسبة قبل الاقتراب من منطقة العمل. لا تعتمد على النظارة الطبية العادية كبديل لنظارات السلامة.$body$,
$body$## تعرّف على مصدر الخطر
قد تكون المعدة الزراعية ثقيلة، وقد تحتفظ بأجزاء مرفوعة أو طاقة مخزنة حتى بعد توقف المحرك. لا تقف أسفل جزء مرفوع أو قرب منطقة حركة غير مؤمنة.

![أسلاك ظاهرة في منطقة عمل](/labs/workshop-electrical.webp)

- الكهرباء: تلف العزل أو وجود موصلات ظاهرة يستدعي الابتعاد والإبلاغ. لا تلمس الأسلاك للتحقق منها.
- الأجزاء المتحركة: السيور والبكرات والأعمدة قد تجذب الملابس أو الشعر. التزم بالحواجز والمسافات الآمنة.
- الحرارة: أجزاء المحرك والعادم والمعادن الساخنة قد تسبب الحروق حتى بعد توقف العمل.
- الشرر: الجلخ واللحام قد ينتجان جسيمات ساخنة تهدد العين وتزيد خطر الحريق قرب المواد القابلة للاشتعال.

![شرر ظاهر قرب قرص جلخ](/labs/workshop-sparks.webp)

## مثال من الورشة
وجود شرر قرب مواد قابلة للاشتعال يستدعي إيقاف العمل وفق إجراءات الورشة وإبلاغ المشرف. لا تحاول إزالة الخطر أثناء استمرار العمل.$body$,
$body$## تسلسل الاستجابة للخطر
![مخطط الاستجابة للخطر من الابتعاد إلى الإبلاغ واتباع الخطة](/labs/workshop-response.svg)

## عند ملاحظة خطر
1. ابتعد عن منطقة الخطر وحذّر الموجودين دون تعريض نفسك للخطر.
2. أبلغ المشرف وحدد مكان الخطر وما لاحظته بوضوح.
3. اتبع خطة الطوارئ ومسار الإخلاء المعتمد عند الحاجة.
4. اترك عزل الطاقة وإصلاح المعدات والتعامل مع الطوارئ للأشخاص المؤهلين.

## عند وقوع إصابة
اطلب المساعدة واتصل بجهة الطوارئ وفق خطة الموقع. لا تلمس شخصًا متصلًا بمصدر كهربائي محتمل ولا تدخل منطقة غير آمنة. يقدم الإسعاف شخص مؤهل عندما يصبح المكان آمنًا.

## قبل استئناف العمل
يتحقق المسؤول المختص من معالجة الخطر وعودة وسائل الحماية. سجّل الملاحظة وفق نظام الورشة لتقليل تكرارها.$body$
  ];
begin
  select id into p from paths where slug = 'agri-eng-level-1';
  if p is null then raise exception 'مسار أساسيات الهندسة الزراعية agri-eng-level-1 غير موجود'; end if;
  select id into m from modules where slug = 'agri-eng-workshop-technology';
  if m is null then
    insert into modules(path_id,slug,title,description,cover_url,published,position)
    values(p,'agri-eng-workshop-technology','تقنية الورش الزراعية',
      'تعرّف على بيئة ورش الهندسة الزراعية ومخاطرها وطرق الوقاية قبل التدريب العملي.',
      '/modules/workshop-technology.webp',true,3) returning id into m;
    update module_paths set position = position + 1 where path_id = p and module_id <> m and position >= 3;
  else
    if not exists(select 1 from modules where id=m and path_id=p) then
      raise exception 'الموديول موجود في مسار مختلف؛ راجع الربط قبل التنفيذ';
    end if;
    update modules set title='تقنية الورش الزراعية',
      description='تعرّف على بيئة ورش الهندسة الزراعية ومخاطرها وطرق الوقاية قبل التدريب العملي.',
      cover_url='/modules/workshop-technology.webp', published=true where id=m;
  end if;
  insert into module_paths(module_id,path_id,position) values(m,p,3)
    on conflict(module_id,path_id) do update set position=excluded.position;
  select id into r from rooms where slug='agri-eng-workshop-safety';
  if r is null then
    insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,position,published)
    values(p,m,'agri-eng-workshop-safety','السلامة والتعرف على الورشة',
      'Workshop Safety & Introduction — تعرّف على أقسام الورشة ومعدات الوقاية وكيفية التصرف عند الخطر.',
      'easy',35,1,true) returning id into r;
  elsif not exists(select 1 from rooms where id=r and module_id=m) then
    raise exception 'اسم الغرفة مستخدم في موديول آخر';
  end if;
  for i in 1..4 loop
    select id into t from tasks where room_id=r and position=i order by id limit 1;
    if t is null then
      insert into tasks(room_id,position,title,body,kind,points,main_answer)
      values(r,i,titles[i],bodies[i],'question',10,false) returning id into t;
    else
      if not exists(select 1 from tasks where id=t and title=titles[i]) then
        raise exception 'المهمة % في الغرفة مستخدمة بالفعل', i;
      end if;
      update tasks set body=bodies[i],kind='question',main_answer=false where id=t;
    end if;
    select id into q from task_questions where task_id=t and kind='ack' order by position limit 1;
    if q is null then
      insert into task_questions(task_id,position,prompt,placeholder,kind)
      values(t,1,'أنهيت قراءة المهمة','content_done','ack') returning id into q;
    end if;
    insert into task_question_answers(question_id,answer,tolerance) values(q,'ack',null)
    on conflict(question_id) do update set answer='ack',tolerance=null;
  end loop;
  select id into t from tasks where room_id=r and position=5 order by id limit 1;
  if t is null then
    insert into tasks(room_id,position,title,body,kind,points,main_answer,lab_type,lab_config)
    values(r,5,'اكتشف مخاطر الورشة',
      '## جولة التفتيش المصوّرة
أمامك أربع صور حقيقية من مواقف عمل مختلفة. اختر المطلوب من القائمة واضغط على موضعه في لوحة الصور. حدد مصادر الخطر، ثم اختر نظارات الوقاية المناسبة لحالة تطاير الجسيمات. الصور للتعرف على المخاطر ولا تعني أن الممارسات الظاهرة آمنة.

بعد التحقق بنجاح سيظهر العلم لإدخاله في خانة الإجابة.',
      'lab',50,false,'hotspots',
      $cfg$ {"theme":"workshop","flag":true,"image_url":"/labs/workshop-inspection.webp","credit_url":"/labs/workshop-credits.html","prompts":[
      {"id":"raised","text":"حدد الذراع المرفوع للمعدة"},
      {"id":"wires","text":"حدد الأسلاك الظاهرة في منطقة العمل"},
      {"id":"sparks","text":"حدد موضع الشرر المتطاير"},
      {"id":"eyes","text":"في حالة تطاير الجسيمات، اختر نظارات حماية العين من صورة معدات الوقاية"}
      ]}$cfg$::jsonb) returning id into t;
  else
    if not exists(select 1 from tasks where id=t and title='اكتشف مخاطر الورشة' and lab_type='hotspots') then
      raise exception 'المهمة الخامسة مستخدمة بالفعل';
    end if;
    update tasks set lab_config=$cfg$ {"theme":"workshop","flag":true,"image_url":"/labs/workshop-inspection.webp","credit_url":"/labs/workshop-credits.html","prompts":[
      {"id":"raised","text":"حدد الذراع المرفوع للمعدة"},
      {"id":"wires","text":"حدد الأسلاك الظاهرة في منطقة العمل"},
      {"id":"sparks","text":"حدد موضع الشرر المتطاير"},
      {"id":"eyes","text":"في حالة تطاير الجسيمات، اختر نظارات حماية العين من صورة معدات الوقاية"}
      ]}$cfg$::jsonb where id=t;
  end if;
  insert into task_answers(task_id,answer,lab_key) values(t,'AQ{WORKSHOP_SAFETY_INSPECTOR}',
    $key$ {"prompts":{"raised":{"x":47,"y":1,"w":30,"h":28},"wires":{"x":68,"y":15,"w":13,"h":25},"sparks":{"x":31,"y":74,"w":18,"h":19},"eyes":{"x":65,"y":59,"w":12,"h":13}},
    "explanation":"الذراع المرفوع قد يهبط، والأسلاك الظاهرة تستدعي الإبلاغ، والشرر قد يصيب العين أو يشعل مواد قابلة للاشتعال. تُختار حماية العين وفق تقييم المهمة."}$key$::jsonb)
  on conflict(task_id) do update set answer=excluded.answer,lab_key=excluded.lab_key;
end
$migration$;

