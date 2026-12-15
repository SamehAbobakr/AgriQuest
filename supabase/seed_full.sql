-- AgriQuest: FULL demo data  (domains -> specializations -> paths -> modules -> rooms -> tasks -> answers -> prerequisites)
-- Run AFTER migrations 001..010. Safe to re-run: everything is matched by slug; existing rooms keep their text,
-- only their module/position is updated; tasks are inserted only for rooms that have none.
-- (answers live in task_answers; the Supabase SQL editor runs as postgres so RLS does not block this script)
do $$
declare d uuid; sp uuid; p uuid; m uuid; r uuid; t uuid;
begin

  -- ===== domains =====
  insert into domains(slug,name_ar,position) values ($j$agriculture$j$,$j$الزراعة$j$,1) on conflict (slug) do update set name_ar=excluded.name_ar, position=excluded.position;
  insert into domains(slug,name_ar,position) values ($j$agricultural-engineering$j$,$j$الهندسة الزراعية$j$,2) on conflict (slug) do update set name_ar=excluded.name_ar, position=excluded.position;

  -- ===== specializations (is_foundation = shown directly under the domain on the map) =====
  select id into d from domains where slug=$j$agriculture$j$;
  insert into specializations(domain_id,slug,name_ar,is_foundation) values (d,$j$agri-basics$j$,$j$أساسيات الزراعة$j$,true) on conflict (slug) do update set domain_id=excluded.domain_id, name_ar=excluded.name_ar, is_foundation=excluded.is_foundation;
  select id into d from domains where slug=$j$agriculture$j$;
  insert into specializations(domain_id,slug,name_ar,is_foundation) values (d,$j$crops$j$,$j$محاصيل$j$,false) on conflict (slug) do update set domain_id=excluded.domain_id, name_ar=excluded.name_ar, is_foundation=excluded.is_foundation;
  select id into d from domains where slug=$j$agriculture$j$;
  insert into specializations(domain_id,slug,name_ar,is_foundation) values (d,$j$plant-protection$j$,$j$وقاية النبات$j$,false) on conflict (slug) do update set domain_id=excluded.domain_id, name_ar=excluded.name_ar, is_foundation=excluded.is_foundation;
  select id into d from domains where slug=$j$agricultural-engineering$j$;
  insert into specializations(domain_id,slug,name_ar,is_foundation) values (d,$j$agri-eng-basics$j$,$j$أساسيات الهندسة الزراعية$j$,true) on conflict (slug) do update set domain_id=excluded.domain_id, name_ar=excluded.name_ar, is_foundation=excluded.is_foundation;
  select id into d from domains where slug=$j$agricultural-engineering$j$;
  insert into specializations(domain_id,slug,name_ar,is_foundation) values (d,$j$farm-machinery$j$,$j$الميكنة الزراعية$j$,false) on conflict (slug) do update set domain_id=excluded.domain_id, name_ar=excluded.name_ar, is_foundation=excluded.is_foundation;
  select id into d from domains where slug=$j$agricultural-engineering$j$;
  insert into specializations(domain_id,slug,name_ar,is_foundation) values (d,$j$irrigation$j$,$j$الري والصرف$j$,false) on conflict (slug) do update set domain_id=excluded.domain_id, name_ar=excluded.name_ar, is_foundation=excluded.is_foundation;

  -- ===== path: أساسيات النبات =====
  select id into sp from specializations where slug=$j$agri-basics$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$plant-basics$j$,$j$أساسيات النبات$j$,$j$تعرّف على أجزاء النبات ووظائفها واحتياجاته الأساسية للنمو.$j$,$j$easy$j$,1,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$plant-basics$j$;

  -- module: أجزاء النبات
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$plant-parts$j$,$j$أجزاء النبات$j$,$j$الجذر والساق والورقة والزهرة: ماذا يفعل كل جزء؟$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$plant-parts$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-roots-stems$j$,$j$الجذر والساق$j$,$j$كيف يمتص الجذر الماء وكيف تنقله الساق؟$j$,$j$easy$j$,25,20,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-roots-stems$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$الجذر الوتدي$j$,$j$للنبات ذي الجذر الوتدي جذر رئيسي واحد يتعمق في التربة. كم عدد الجذور الرئيسية الوتدية للنبات الواحد؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$جذر وتدي واحد وتتفرع منه جذور جانبية$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$1$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$نقل الماء$j$,$j$ما اسم النسيج الذي ينقل الماء والأملاح من الجذر إلى الأوراق؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$يبدأ بالحرف X$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$xylem$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-leaves$j$,$j$الورقة والبناء الضوئي$j$,$j$المصنع الأخضر الذي يصنع غذاء النبات.$j$,$j$easy$j$,30,20,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-leaves$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$الصبغة الخضراء$j$,$j$ما اسم الصبغة التي تعطي الأوراق لونها الأخضر وتمتص الضوء؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بـ Chloro$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$chlorophyll$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$غاز البناء الضوئي$j$,$j$ما الغاز الذي تمتصه النباتات من الجو في عملية البناء الضوئي؟ (اكتب صيغته الكيميائية بالأحرف والأرقام العادية)$j$,$j$question$j$,10,$j$غاز ثاني أكسيد الكربون$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$co2$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-flower-fruit$j$,$j$الزهرة والثمرة$j$,$j$أجزاء الزهرة ورحلة التلقيح حتى تتكوّن الثمرة.$j$,$j$easy$j$,30,20,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-flower-fruit$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$أجزاء الزهرة$j$,$j$كم عدد الأجزاء الرئيسية للزهرة الكاملة: الكأس والتويج والأسدية والمدقة؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$4$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$التلقيح$j$,$j$انتقال حبوب اللقاح من المتك إلى ميسم الزهرة يسمى؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$Pollination$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$pollination$j$,null);
  end if;

  -- module: نمو النبات واحتياجاته
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$plant-growth$j$,$j$نمو النبات واحتياجاته$j$,$j$من البذرة إلى النبات الكامل: الإنبات والغذاء والتربة.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$plant-growth$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-germination$j$,$j$إنبات البذور$j$,$j$ماذا تحتاج البذرة لتنبت؟$j$,$j$easy$j$,25,20,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-germination$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$عوامل الإنبات$j$,$j$كم عدد العوامل الأساسية لإنبات البذور: الماء والأكسجين ودرجة الحرارة المناسبة؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$3$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الجذير$j$,$j$ما اسم الجذر الأول الذي يخرج من البذرة عند الإنبات؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$يبدأ بالحرف R$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$radicle$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-nutrients$j$,$j$العناصر الغذائية$j$,$j$العناصر الكبرى وأسمدة NPK.$j$,$j$medium$j$,35,40,5,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-nutrients$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$العنصر N$j$,$j$ما العنصر الذي يرمز له بالحرف N في سماد NPK؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$عنصر يزيد النمو الخضري$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$nitrogen$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$العنصر P$j$,$j$ما العنصر الذي يرمز له بالحرف P في سماد NPK؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$يدعم الجذور والإزهار$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$phosphorus$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,3,$j$حساب السماد$j$,$j$كيس سماد وزنه 50 كجم ويحتوي 20٪ نيتروجين. كم كجم نيتروجين في الكيس؟ (اكتب رقمًا)$j$,$j$question$j$,20,$j$الوزن × النسبة$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$10$j$,0.01);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-soil-water$j$,$j$التربة والماء$j$,$j$قوام التربة ودرجة حموضتها.$j$,$j$easy$j$,30,20,6,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-soil-water$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$أفضل تربة$j$,$j$ما اسم التربة المتوازنة من الرمل والطمي والطين وتُعد الأفضل للزراعة؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بالحرف L$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$loam$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الرقم الهيدروجيني$j$,$j$ما قيمة pH للمحلول المتعادل؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$7$j$,0);
  end if;

  -- ===== path: محاصيل الحقل =====
  select id into sp from specializations where slug=$j$crops$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$field-crops$j$,$j$محاصيل الحقل$j$,$j$المحاصيل الشتوية والصيفية والسكرية: الزراعة والعناية والحصاد.$j$,$j$medium$j$,2,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$field-crops$j$;

  -- module: المحاصيل الشتوية
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$winter-crops$j$,$j$المحاصيل الشتوية$j$,$j$القمح والبقوليات: الأساس الغذائي في موسم الشتاء.$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$winter-crops$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$wheat-production$j$,$j$إنتاج القمح$j$,$j$موعد الزراعة وتركيب الحبة.$j$,$j$medium$j$,40,40,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$wheat-production$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$موعد زراعة القمح$j$,$j$في أي شهر ميلادي تبدأ زراعة القمح عادةً في مصر؟ (اكتب رقم الشهر)$j$,$j$question$j$,10,$j$نوفمبر$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$11$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$أكبر جزء في الحبة$j$,$j$ما اسم الجزء الأكبر من حبة القمح الذي يُطحن إلى دقيق؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$مخزن النشا$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$endosperm$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$broad-bean-clover$j$,$j$الفول والبرسيم$j$,$j$البقوليات وتثبيت النيتروجين الجوي.$j$,$j$medium$j$,35,40,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$broad-bean-clover$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$العقد البكتيرية$j$,$j$تحتوي جذور البقوليات على عقد بكتيرية تثبّت أي عنصر من الهواء؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$العنصر N$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$nitrogen$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$نسبة الإنبات$j$,$j$زُرعت 500 بذرة ونسبة الإنبات 80٪. كم بذرة تنبت؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$400$j$,0);
  end if;

  -- module: المحاصيل الصيفية والسكرية
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$summer-crops$j$,$j$المحاصيل الصيفية والسكرية$j$,$j$الذرة والقطن والأرز والقصب.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$summer-crops$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$maize-cotton$j$,$j$الذرة والقطن$j$,$j$محصولان رئيسيان في الموسم الصيفي.$j$,$j$medium$j$,35,40,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$maize-cotton$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$عائلة الذرة$j$,$j$تتبع الذرة الشامية العائلة النجيلية. ما اسمها العلمي؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بـ Poa$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$poaceae$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الذهب الأبيض$j$,$j$ما المحصول الذي يُلقّب في مصر بالذهب الأبيض؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$محصول الألياف$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$cotton$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$rice-production$j$,$j$إنتاج الأرز$j$,$j$المشتل والشتل والري بالغمر.$j$,$j$medium$j$,35,40,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$rice-production$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$نقل الشتلات$j$,$j$ما اسم عملية نقل شتلات الأرز من المشتل إلى الحقل الدائم؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$Transplanting$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$transplanting$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$علم الأرز$j$,$j$أدخل العلم: AGRI{rice_nursery}$j$,$j$flag$j$,15,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$AGRI{rice_nursery}$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$sugar-crops$j$,$j$القصب والبنجر$j$,$j$محصولا إنتاج السكر الرئيسيان.$j$,$j$medium$j$,30,40,5,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$sugar-crops$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$قصب السكر$j$,$j$ما اسم المحصول السكري الذي يُزرع في صعيد مصر؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$كلمة واحدة$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$sugarcane$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$عدد المحاصيل السكرية$j$,$j$كم عدد المحاصيل السكرية الرئيسية في مصر (القصب والبنجر)؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$2$j$,0);
  end if;

  -- ===== path: محاصيل الخضر =====
  select id into sp from specializations where slug=$j$crops$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$vegetable-crops$j$,$j$محاصيل الخضر$j$,$j$الخضر الثمرية والورقية والدرنية وأساسيات إنتاجها.$j$,$j$medium$j$,3,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$vegetable-crops$j$;

  -- module: الخضر الثمرية
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$fruit-vegetables$j$,$j$الخضر الثمرية$j$,$j$الطماطم والخيار والفلفل.$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$fruit-vegetables$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$tomato-production$j$,$j$إنتاج الطماطم$j$,$j$العائلة النباتية وظروف عقد الثمار.$j$,$j$medium$j$,35,40,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$tomato-production$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$عائلة الطماطم$j$,$j$تتبع الطماطم العائلة الباذنجانية. ما اسمها العلمي؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بـ Solan$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$solanaceae$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الحرارة المثلى$j$,$j$المدى المثالي لعقد ثمار الطماطم من 18 إلى 24 درجة مئوية. ما متوسطه؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$(18 + 24) ÷ 2$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$21$j$,0);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$cucumber-pepper$j$,$j$الخيار والفلفل$j$,$j$الخضر في الأنفاق والصوب.$j$,$j$medium$j$,30,40,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$cucumber-pepper$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$عائلة الخيار$j$,$j$يتبع الخيار العائلة القرعية. ما اسمها العلمي؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بـ Cucurbit$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$cucurbitaceae$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$فيتامين الفلفل$j$,$j$اكتب اسم الفيتامين الغني به الفلفل الأخضر بالصيغة: vitamin + الحرف$j$,$j$question$j$,10,$j$vitamin c$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$vitamin c$j$,null);
  end if;

  -- module: الخضر الورقية والدرنية
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$leaf-root-vegetables$j$,$j$الخضر الورقية والدرنية$j$,$j$البطاطس والخس والكرنب والبصل.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$leaf-root-vegetables$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$potato-production$j$,$j$إنتاج البطاطس$j$,$j$الدرنة والتقاوي والمحصول.$j$,$j$medium$j$,35,40,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$potato-production$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$الجزء المأكول$j$,$j$ما اسم الجزء المأكول من البطاطس (ساق تحت أرضية منتفخة)؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بالحرف T$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$tuber$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$محصول الأفدنة$j$,$j$إذا كان محصول الفدان 12 طنًا، فكم طنًا يعطي 5 أفدنة؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$60$j$,0);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$lettuce-cabbage$j$,$j$الخس والكرنب$j$,$j$الخضر الورقية والصليبية.$j$,$j$medium$j$,25,40,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$lettuce-cabbage$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$عائلة الكرنب$j$,$j$يتبع الكرنب العائلة الصليبية. ما اسمها العلمي؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بـ Brassic$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$brassicaceae$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الإزهار المبكر$j$,$j$ما اسم ظاهرة اندفاع الخس للإزهار مبكرًا فيصير طعمه مرًّا؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$تبدأ بالحرف B$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$bolting$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$onion-garlic$j$,$j$البصل والثوم$j$,$j$خضر الأبصال والعلم الأخير.$j$,$j$medium$j$,25,40,5,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$onion-garlic$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$جنس البصل$j$,$j$ينتمي البصل والثوم إلى جنس واحد. اكتب اسم الجنس (بالإنجليزية)$j$,$j$question$j$,10,$j$يبدأ بـ Alli$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$allium$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$علم الخضر$j$,$j$أدخل العلم: AGRI{veg_master}$j$,$j$flag$j$,15,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$AGRI{veg_master}$j$,null);
  end if;

  -- ===== path: مكافحة الآفات =====
  select id into sp from specializations where slug=$j$plant-protection$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$pest-management$j$,$j$مكافحة الآفات$j$,$j$من التعرف على الآفات والأمراض إلى المكافحة المتكاملة وسلامة المبيدات.$j$,$j$hard$j$,4,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$pest-management$j$;

  -- module: أساسيات الآفات والأمراض
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$pest-basics$j$,$j$أساسيات الآفات والأمراض$j$,$j$كيف نتعرف على الحشرات وأمراض النبات؟$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$pest-basics$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$insect-basics$j$,$j$تشريح الحشرة$j$,$j$أجزاء جسم الحشرة وعدد أرجلها.$j$,$j$medium$j$,35,40,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$insect-basics$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$أرجل الحشرة$j$,$j$كم عدد أرجل الحشرة البالغة؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$6$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$أجزاء الجسم$j$,$j$ينقسم جسم الحشرة إلى رأس وصدر وبطن. كم عدد الأجزاء الرئيسية؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$3$j$,0);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$plant-diseases$j$,$j$أمراض النبات$j$,$j$مثلث المرض وعلم أمراض النبات.$j$,$j$medium$j$,35,40,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$plant-diseases$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$مثلث المرض$j$,$j$يتكوّن مثلث المرض من العائل والممرض والبيئة. كم عدد عناصره؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$3$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$علم الأمراض$j$,$j$ما اسم العلم الذي يدرس أمراض النبات؟ (بالإنجليزية: كلمة واحدة)$j$,$j$question$j$,10,$j$يبدأ بـ Phyto$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$phytopathology$j$,null);
  end if;

  -- module: المكافحة المتكاملة
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$ipm$j$,$j$المكافحة المتكاملة$j$,$j$الجمع بين الوسائل لحماية المحصول بأقل ضرر.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$ipm$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$ipm-intro$j$,$j$مبادئ المكافحة المتكاملة$j$,$j$IPM والعتبة الاقتصادية.$j$,$j$hard$j$,40,80,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$ipm-intro$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$IPM$j$,$j$الاختصار IPM يعني Integrated Pest ... ؟ اكتب الكلمة الأخيرة (بالإنجليزية)$j$,$j$question$j$,10,$j$إدارة$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$management$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$العتبة الاقتصادية$j$,$j$ما اسم الكثافة التي يبدأ عندها التدخل لمنع خسارة اقتصادية؟ (بالإنجليزية: كلمتان)$j$,$j$question$j$,10,$j$economic ...$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$economic threshold$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$biocontrol$j$,$j$المكافحة الحيوية$j$,$j$المفترسات والطفيليات والممرضات الحشرية.$j$,$j$hard$j$,40,80,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$biocontrol$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$أبو العيد$j$,$j$تتغذى خنفساء أبو العيد على أي حشرة صغيرة تمتص عصارة النبات؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$المنّ$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$aphids$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$أنواع الأعداء الحيوية$j$,$j$كم نوعًا من الأعداء الحيوية: مفترسات، طفيليات، مسببات أمراض؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$3$j$,0);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$pesticide-safety$j$,$j$سلامة المبيدات$j$,$j$الوقاية الشخصية قبل الرش وأثناءه.$j$,$j$hard$j$,30,80,5,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$pesticide-safety$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$معدات الوقاية$j$,$j$ما اختصار معدات الوقاية الشخصية بالإنجليزية؟ (ثلاثة أحرف)$j$,$j$question$j$,10,$j$Personal Protective Equipment$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$ppe$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$علم الرش الآمن$j$,$j$أدخل العلم: AGRI{safe_spraying}$j$,$j$flag$j$,15,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$AGRI{safe_spraying}$j$,null);
  end if;

  -- ===== path: الرسم الهندسي الزراعي =====
  select id into sp from specializations where slug=$j$agri-eng-basics$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$agri-drawing$j$,$j$الرسم الهندسي الزراعي$j$,$j$أدوات الرسم ومقاييسه والإسقاط والتفاصيل لرسم مشروعات المزرعة.$j$,$j$easy$j$,5,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$agri-drawing$j$;

  -- module: أساسيات الرسم
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$drawing-basics$j$,$j$أساسيات الرسم$j$,$j$الورق والأدوات ومقياس الرسم.$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$drawing-basics$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$drawing-tools$j$,$j$أوراق وأدوات الرسم$j$,$j$أحجام الورق القياسية.$j$,$j$easy$j$,30,20,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$drawing-tools$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$مساحة A4$j$,$j$أبعاد ورقة A4 هي 210 × 297 مم. ما مساحتها بالمليمتر المربع؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$210 × 297$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$62370$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$نصف A3$j$,$j$ما حجم الورقة القياسي الذي مساحته نصف مساحة A3؟ (اكتب الرمز بالإنجليزية)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$a4$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$drawing-scales$j$,$j$مقياس الرسم$j$,$j$التحويل بين الواقع والرسم.$j$,$j$easy$j$,30,20,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$drawing-scales$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$من الواقع للورق$j$,$j$بمقياس 1:50، كم سنتيمترًا على الورق يمثّل طول 5 أمتار في الواقع؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$5 م = 500 سم$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$10$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$من الورق للواقع$j$,$j$بمقياس 1:200، كم مترًا في الواقع يمثّل طول 3 سم على الرسم؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$3 × 200 = 600 سم$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$6$j$,0);
  end if;

  -- module: الإسقاط والتفاصيل
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$projection-details$j$,$j$الإسقاط والتفاصيل$j$,$j$من المساقط إلى مخطط المزرعة.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$projection-details$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$orthographic$j$,$j$الإسقاط المتعامد$j$,$j$المساقط الثلاثة الرئيسية.$j$,$j$easy$j$,35,20,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$orthographic$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$عدد المساقط$j$,$j$كم عدد المساقط الرئيسية في الإسقاط المتعامد: الأمامي والعلوي والجانبي؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$3$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$المسقط العلوي$j$,$j$ما اسم المسقط الذي يوضح الجسم من أعلى؟ (بالإنجليزية: كلمتان)$j$,$j$question$j$,10,$j$top ...$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$top view$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$drawing-dimensions$j$,$j$الأبعاد والمساحات$j$,$j$قراءة الأبعاد وحساب المساحة.$j$,$j$easy$j$,30,20,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$drawing-dimensions$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$مساحة الحظيرة$j$,$j$حظيرة طولها 12 م وعرضها 8 م. ما مساحتها بالمتر المربع؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$96$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$علم الرسم$j$,$j$أدخل العلم: AGRI{good_drawing}$j$,$j$flag$j$,15,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$AGRI{good_drawing}$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$farm-layout$j$,$j$مخطط المزرعة$j$,$j$تحويل الفدان إلى متر مربع.$j$,$j$easy$j$,35,20,5,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$farm-layout$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$مساحة الفدانين$j$,$j$الفدان = 4200 م². كم مترًا مربعًا في فدانين؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$8400$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$نصف فدان$j$,$j$كم مترًا مربعًا في نصف فدان؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$2100$j$,0);
  end if;

  -- ===== path: أساسيات الجرار =====
  select id into sp from specializations where slug=$j$farm-machinery$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$tractor-basics$j$,$j$أساسيات الجرار$j$,$j$مسار تمهيدي لفهم الجرار الزراعي$j$,$j$medium$j$,6,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$tractor-basics$j$;

  -- module: تعرّف على الجرار
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$tractor-intro$j$,$j$تعرّف على الجرار$j$,$j$أجزاء الجرار ومحركه.$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$tractor-intro$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$tractor-fundamentals$j$,$j$أساسيات الجرار$j$,$j$أجزاء الجرار وحساب القدرة$j$,$j$easy$j$,45,20,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$tractor-fundamentals$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$نقل الحركة$j$,$j$ما اسم المجموعة التي تنقل قدرة المحرك إلى العجلات؟ (Transmission)$j$,$j$question$j$,10,$j$تتكون من القابض وعلبة التروس$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$ناقل الحركة$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$حساب القدرة$j$,$j$عزم الدوران 400 N·m عند 2000 rpm. احسب القدرة بوحدة kW (قرّب لرقمين عشريين).$j$,$j$question$j$,20,$j$P = 2π·n·T / 60000$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$83.78$j$,0.05);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,3,$j$العلم$j$,$j$أدخل العلم: AGRI{first_flag}$j$,$j$flag$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$AGRI{first_flag}$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$tractor-engine$j$,$j$محرك الجرار$j$,$j$دورة عمل محرك الديزل ومكوناته$j$,$j$medium$j$,60,40,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$tractor-engine$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$أشواط المحرك$j$,$j$كم شوطًا في دورة محرك الديزل الرباعي الأشواط؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$سحب، ضغط، قدرة، عادم$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$4$j$,null);
  end if;

  -- module: الهيدروليك والصيانة
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$tractor-systems$j$,$j$الهيدروليك والصيانة$j$,$j$نظام الرفع والصيانة الوقائية.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$tractor-systems$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$tractor-hydraulics$j$,$j$هيدروليك الجرار$j$,$j$المضخة والصمامات والأسطوانات$j$,$j$medium$j$,45,40,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$tractor-hydraulics$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$قلب النظام$j$,$j$ما اسم المكوّن الذي يحوّل القدرة الميكانيكية إلى ضغط هيدروليكي؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$يبدأ بالحرف P$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$pump$j$,null);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$tractor-maintenance$j$,$j$صيانة الجرار$j$,$j$الصيانة الوقائية وتشخيص الأعطال$j$,$j$hard$j$,90,80,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$tractor-maintenance$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$حماية المحرك$j$,$j$ما اسم الفلتر الذي ينقّي الهواء الداخل إلى المحرك؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$كلمتان$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$air filter$j$,null);
  end if;

  -- module: تقنيات متقدمة ومعمل
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$tractor-advanced$j$,$j$تقنيات متقدمة ومعمل$j$,$j$الزراعة الدقيقة والمعمل التفاعلي (7 لابات).$j$,3,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$tractor-advanced$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$tractor-precision$j$,$j$الزراعة الدقيقة بالجرار$j$,$j$غرفة قيد التجهيز (مثال على «غير متاحة مؤقتًا»)$j$,$j$hard$j$,60,80,5,true,$j$unavailable$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$tractor-precision$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$تحديد المواقع$j$,$j$ما اختصار نظام التحديد العالمي للمواقع؟$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$gps$j$,null);
  end if;

  -- ===== path: أساسيات الري =====
  select id into sp from specializations where slug=$j$irrigation$j$;
  insert into paths(specialization_id,slug,name_ar,description,difficulty,position,published) values (sp,$j$irrigation-basics$j$,$j$أساسيات الري$j$,$j$الاحتياجات المائية وطرق الري وكفاءتها والصرف.$j$,$j$medium$j$,7,true)
    on conflict (slug) do update set specialization_id=excluded.specialization_id, name_ar=excluded.name_ar, description=excluded.description, difficulty=excluded.difficulty, position=excluded.position, published=true;
  select id into p from paths where slug=$j$irrigation-basics$j$;

  -- module: مفاهيم الري
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$irrigation-concepts$j$,$j$مفاهيم الري$j$,$j$كم يحتاج النبات من الماء وكيف نوصّله؟$j$,1,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$irrigation-concepts$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$water-needs$j$,$j$الاحتياجات المائية$j$,$j$وحدات الحجم وحساب كميات الماء.$j$,$j$medium$j$,35,40,1,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$water-needs$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$لترات المتر المكعب$j$,$j$كم لترًا في المتر المكعب الواحد؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$1000$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$ماء الحقل$j$,$j$حقل يحتاج 30 م³ من الماء. كم لترًا يحتاج؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$30000$j$,0);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$irrigation-methods$j$,$j$طرق الري$j$,$j$السطحي والرش والتنقيط.$j$,$j$medium$j$,35,40,2,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$irrigation-methods$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$الري بالتنقيط$j$,$j$ما اسم طريقة الري التي تضع الماء قطرة قطرة عند الجذور؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$Drip$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$drip$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الري بالرش$j$,$j$ما اسم طريقة الري التي تُشبه المطر الصناعي؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$Sprinkler$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$sprinkler$j$,null);
  end if;

  -- module: كفاءة الري والصرف
  insert into modules(path_id,slug,title,description,position,published) values (p,$j$irrigation-efficiency$j$,$j$كفاءة الري والصرف$j$,$j$تقليل الفاقد وحماية الأرض من الملوحة.$j$,2,true)
    on conflict (slug) do update set path_id=excluded.path_id, title=excluded.title, description=excluded.description, position=excluded.position, published=true;
  select id into m from modules where slug=$j$irrigation-efficiency$j$;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$irrigation-efficiency$j$,$j$كفاءة الري$j$,$j$الماء المستفاد إلى الماء المضاف.$j$,$j$medium$j$,35,40,3,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$irrigation-efficiency$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$حساب الكفاءة$j$,$j$كفاءة الري = (الماء المستفاد ÷ الماء المضاف) × 100. استفاد النبات من 60 م³ من أصل 80 م³ مضافة. كم الكفاءة بالنسبة المئوية؟ (اكتب رقمًا)$j$,$j$question$j$,10,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$75$j$,0);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$الماء المضاف$j$,$j$كفاءة الري 90٪ والمطلوب أن يستفيد النبات من 45 م³. كم م³ يجب إضافتها؟ (اكتب رقمًا)$j$,$j$question$j$,10,$j$45 ÷ 0.9$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$50$j$,0);
  end if;
  insert into rooms(path_id,module_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,m,$j$drainage-basics$j$,$j$الصرف الزراعي$j$,$j$لماذا نصرف الماء الزائد؟$j$,$j$medium$j$,30,40,4,true,$j$open$j$)
    on conflict (slug) do update set path_id=excluded.path_id, module_id=excluded.module_id, position=excluded.position;
  select id into r from rooms where slug=$j$drainage-basics$j$;
  if not exists(select 1 from tasks where room_id = r) then
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,1,$j$الملوحة$j$,$j$تراكم الأملاح في التربة بسبب سوء الصرف والري يسمى؟ (بالإنجليزية)$j$,$j$question$j$,10,$j$Salinization$j$) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$salinization$j$,null);
    insert into tasks(room_id,position,title,body,kind,points,hint) values (r,2,$j$علم الصرف$j$,$j$أدخل العلم: AGRI{drain_it}$j$,$j$flag$j$,15,null) returning id into t;
    insert into task_answers(task_id,answer,tolerance) values (t,$j$AGRI{drain_it}$j$,null);
  end if;

  -- the interactive labs room (created by seed_labs.sql) joins the last tractor module if it already exists
  select id into m from modules where slug='tractor-advanced';
  update rooms set module_id = m, position = 6 where slug = 'tractor-labs';

  -- ===== prerequisites (a room opens after the one before it in the same module; tractor keeps its original graph) =====
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$plant-leaves$j$ and b.slug=$j$plant-roots-stems$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$plant-flower-fruit$j$ and b.slug=$j$plant-leaves$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$plant-nutrients$j$ and b.slug=$j$plant-germination$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$plant-soil-water$j$ and b.slug=$j$plant-nutrients$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$broad-bean-clover$j$ and b.slug=$j$wheat-production$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$rice-production$j$ and b.slug=$j$maize-cotton$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$sugar-crops$j$ and b.slug=$j$rice-production$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$cucumber-pepper$j$ and b.slug=$j$tomato-production$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$lettuce-cabbage$j$ and b.slug=$j$potato-production$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$onion-garlic$j$ and b.slug=$j$lettuce-cabbage$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$plant-diseases$j$ and b.slug=$j$insect-basics$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$biocontrol$j$ and b.slug=$j$ipm-intro$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$pesticide-safety$j$ and b.slug=$j$biocontrol$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$drawing-scales$j$ and b.slug=$j$drawing-tools$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$drawing-dimensions$j$ and b.slug=$j$orthographic$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$farm-layout$j$ and b.slug=$j$drawing-dimensions$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$irrigation-methods$j$ and b.slug=$j$water-needs$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$drainage-basics$j$ and b.slug=$j$irrigation-efficiency$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$tractor-engine$j$ and b.slug=$j$tractor-fundamentals$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$tractor-hydraulics$j$ and b.slug=$j$tractor-fundamentals$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$tractor-maintenance$j$ and b.slug=$j$tractor-engine$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$tractor-maintenance$j$ and b.slug=$j$tractor-hydraulics$j$ on conflict do nothing;
  insert into room_prereqs(room_id,requires_room_id) select a.id,b.id from rooms a, rooms b where a.slug=$j$tractor-precision$j$ and b.slug=$j$tractor-maintenance$j$ on conflict do nothing;
end $$;

-- quick check (optional):
-- select p.name_ar as path, m.title as module, r.title as room, r.position from rooms r join modules m on m.id=r.module_id join paths p on p.id=m.path_id order by p.position, m.position, r.position;
