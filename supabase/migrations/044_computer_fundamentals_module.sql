-- @production-content
-- 044: موديول «أساسيات الكمبيوتر» — موديول واحد مشترك، يظهر ثانيًا في مسار «أساسيات الزراعة 1» ومسار «أساسيات الهندسة الزراعية 1».
-- يتطلب 043. آمن للتنفيذ أكثر من مرة (لا ينشئ نسخة ثانية ولا يعيد ترتيب شيء بعد أول ربط).
--
--   * الموديول سجل واحد في modules (slug = computer-fundamentals) بغلافه الثابت /modules/computer-fundamentals.jpg
--     ومربوط بالمسارين عبر module_paths بالترتيب 2.
--   * الوحدات السبع غرف بحالة «مسودة» (غير منشورة، بلا مهام): هيكل فقط بوصف وأهداف، والمحتوى والأسئلة تُضاف لاحقًا من لوحة التحكم.
--     لذلك لا تدخل في حساب الشهادات ولا في أي نقاط. عند نشر غرفة تظهر فورًا في المسارين وبنفس التقدم.
--   * الموديولات الأخرى لا يتغير فيها شيء إلا رقم ترتيبها داخل module_paths (الترتيب النسبي كما هو).
--
-- المسارين محددين بالـ slug في المتغيرين التاليين. لو الـ slug مش موجود يحاول الاكتشاف التلقائي بالاسم، ولو فشل يظهر خطأ بقائمة المسارات.
do $$
declare
  c_slug constant text := 'computer-fundamentals';
  c_cover constant text := '/modules/computer-fundamentals.jpg';
  path_a_slug text := 'agriculture-level-1';  -- مسار أساسيات الزراعة 1
  path_b_slug text := 'agri-eng-level-1';  -- مسار أساسيات الهندسة الزراعية 1
  pa uuid; pb uuid; m uuid; v_new boolean := false; v_linked boolean; v_pos int; p uuid; n int; listing text;
  c_title constant text := 'أساسيات الكمبيوتر';
  c_desc constant text := 'يهدف هذا الموديول إلى تعريف طالب الزراعة والهندسة الزراعية بأساسيات استخدام الكمبيوتر، وإدارة الملفات، والتعامل مع البيانات والمعلومات الرقمية، واستخدام الأدوات المكتبية والتقنية التي يحتاجها في دراسته وعمله.';
begin
  if to_regclass('public.module_paths') is null then raise exception '044: شغّل 043_module_paths.sql أولًا ثم أعد تشغيل هذا الملف.'; end if;
  select count(*) into n from paths;
  if n = 0 then raise notice '044: لا توجد مسارات في قاعدة البيانات، تم التخطي.'; return; end if;

  with norm as (
    select p.id, p.slug,
      translate(regexp_replace(lower(coalesce(p.name_ar, '')), '[\s\u0640]+', '', 'g'), '٠١٢٣٤٥٦٧٨٩أإآةى', '0123456789اااهي') as pname,
      translate(regexp_replace(lower(coalesce(p.name_ar, '') || coalesce(s.name_ar, '') || coalesce(d.name_ar, '')), '[\s\u0640]+', '', 'g'), '٠١٢٣٤٥٦٧٨٩أإآةى', '0123456789اااهي') as alll
    from paths p left join specializations s on s.id = p.specialization_id left join domains d on d.id = s.domain_id
  )
  select
    case when exists(select 1 from paths where slug = path_a_slug) then (select id from paths where slug = path_a_slug)
         else coalesce(
           (select case when count(*) = 1 then min(id::text)::uuid end from norm where pname = 'اساسياتالزراعه1'),
           (select case when count(*) = 1 then min(id::text)::uuid end from norm
             where pname like '%اساسيات%' and pname ~ '(^|[^0-9])1([^0-9]|$)'
               and alll like '%الزراعه%' and alll not like '%الهندسه%')) end,
    case when exists(select 1 from paths where slug = path_b_slug) then (select id from paths where slug = path_b_slug)
         else coalesce(
           (select case when count(*) = 1 then min(id::text)::uuid end from norm where pname = 'اساسياتالهندسهالزراعيه1'),
           (select case when count(*) = 1 then min(id::text)::uuid end from norm
             where pname like '%اساسيات%' and pname ~ '(^|[^0-9])1([^0-9]|$)'
               and alll like '%الهندسه%' and alll like '%الزراعيه%')) end
  into pa, pb;

  if pa is null or pb is null or pa = pb then
    select string_agg(slug || '  |  ' || name_ar, E'\n' order by position) into listing from paths;
    raise exception E'044: تعذر تحديد مسار «أساسيات الزراعة 1» (%) أو «أساسيات الهندسة الزراعية 1» (%). اكتب slug المسارين في path_a_slug و path_b_slug أعلى الملف. المسارات الموجودة:\n%',
      coalesce(pa::text, 'غير محدد'), coalesce(pb::text, 'غير محدد'), listing;
  end if;

  -- الموديول (سجل واحد)
  select id into m from modules where slug = c_slug;
  if m is null then
    insert into modules(path_id, slug, title, description, cover_url, published, position)
    values (pa, c_slug, c_title, c_desc, c_cover, true, 2) returning id into m;
    v_new := true;
  else
    -- عند إعادة التنفيذ لا نغيّر بيانات الموديول، فقط نضمن وجود الغلاف إن كان فارغًا
    update modules set cover_url = c_cover
      where id = m and nullif(btrim(coalesce(cover_url, '')), '') is null;
  end if;

  -- ربطه بالمسارين في الترتيب الثاني، مع إبقاء الترتيب النسبي للموديولات الأخرى كما هو.
  -- يعمل أيضًا مع قاعدة طُبّق عليها الملفان الأصليان 042/043 سابقًا: يكمل الغلاف ويصحح الترتيب إلى 2 بلا تكرار.
  foreach p in array array[pa, pb] loop
    select position into v_pos from module_paths where module_id = m and path_id = p;
    v_linked := found;
    if v_linked then
      if v_new and p = pa then
        -- الموديول جديد: الـ trigger أضاف صف المسار الأساسي بالترتيب 2، فنزيح الموديولات الأخرى من الموضع 2 فأعلى
        update module_paths set position = position + 1
          where path_id = p and module_id <> m and position >= 2;
      elsif v_pos is distinct from 2 then
        -- ارتباط قديم بترتيب غير 2 (مثل ناتج الملف الأصلي 043): نعيد صف الموديول إلى 2 مع الحفاظ على الترتيب النسبي للباقي
        with ranked as (
          select mp.module_id, row_number() over (order by mp.position, x.title) as rn
          from module_paths mp join modules x on x.id = mp.module_id
          where mp.path_id = p and mp.module_id <> m
        )
        update module_paths mp
          set position = case when r.rn < 2 then r.rn::int else (r.rn + 1)::int end
          from ranked r
          where mp.path_id = p and mp.module_id = r.module_id;
        update module_paths set position = 2 where module_id = m and path_id = p;
      end if;
    else
      update module_paths set position = position + 1
        where path_id = p and module_id <> m and position >= 2;
      insert into module_paths(module_id, path_id, position) values (m, p, 2)
        on conflict (module_id, path_id) do update set position = excluded.position;
    end if;
  end loop;

  -- الوحدات: غرف مسودة (هيكل فقط). rooms.path_id يُضبط تلقائيًا من مسار الموديول الأساسي.
  insert into rooms(module_id, slug, title, description, difficulty, est_minutes, position, published)
  select m, u.slug, u.title, u.descr, 'easy', 30, u.pos, false
  from (values
    (1, 'cf-computer-components', 'التعرف على الكمبيوتر ومكوناته',
     'مدخل إلى الكمبيوتر ومكوناته المادية والبرمجية. الأهداف: (1) التمييز بين المكونات المادية والبرمجية. (2) معرفة وظيفة المعالج والذاكرة ووحدات التخزين والشاشة وأجهزة الإدخال والإخراج. (3) التمييز بين الحاسوب المكتبي والمحمول والهاتف.'),
    (2, 'cf-operating-systems-windows', 'أنظمة التشغيل والتعامل مع Windows',
     'ما نظام التشغيل وكيف نستخدم Windows يوميًا. الأهداف: (1) فهم دور نظام التشغيل. (2) التعامل مع سطح المكتب وقائمة ابدأ وشريط المهام والإعدادات. (3) تثبيت البرامج وتحديثها وإزالتها بأمان.'),
    (3, 'cf-files-folders', 'الملفات والمجلدات وإدارة البيانات',
     'تنظيم الملفات بطريقة تسهّل الوصول إليها وحمايتها. الأهداف: (1) إنشاء الملفات والمجلدات ونسخها ونقلها وحذفها واسترجاعها. (2) تسمية الملفات وتنظيم المجلدات بشكل واضح. (3) التعرف على أنواع الملفات وامتداداتها وأهمية النسخ الاحتياطي.'),
    (4, 'cf-internet-search', 'استخدام الإنترنت والبحث عن المعلومات',
     'البحث الفعّال وتقييم المصادر. الأهداف: (1) استخدام المتصفح وعلامات التبويب والإشارات المرجعية. (2) صياغة عبارات بحث تعطي نتائج دقيقة. (3) تقييم موثوقية المصدر وتوثيق المرجع.'),
    (5, 'cf-word-excel', 'أساسيات Microsoft Word وExcel',
     'الأدوات المكتبية الأكثر استخدامًا في الدراسة والعمل. الأهداف: (1) كتابة مستند في Word وتنسيقه وحفظه وتصديره. (2) إدخال البيانات في Excel وتنظيمها في جدول. (3) استخدام صيغ حسابية بسيطة وإنشاء رسم بياني.'),
    (6, 'cf-digital-files-cloud', 'التعامل مع الملفات الرقمية والتخزين السحابي',
     'التعامل مع الصور والمستندات وملفات PDF والتخزين السحابي. الأهداف: (1) التمييز بين أنواع الملفات الرقمية الشائعة. (2) ضغط الملفات ومشاركتها. (3) الرفع إلى التخزين السحابي وضبط صلاحيات المشاركة.'),
    (7, 'cf-digital-security', 'الأمن الرقمي وحماية الحسابات والبيانات',
     'عادات بسيطة تحمي حساباتك وبياناتك. الأهداف: (1) إنشاء كلمات مرور قوية وعدم تكرارها. (2) تفعيل التحقق بخطوتين. (3) التعرف على رسائل التصيّد والتحديثات والنسخ الاحتياطي.')
  ) as u(pos, slug, title, descr)
  on conflict (slug) do nothing;

  raise notice '044: module % linked to paths % and % (position 2)', m, pa, pb;
end $$;
