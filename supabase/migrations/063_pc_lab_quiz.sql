-- 063: استبدال تصحيح تجميع الكمبيوتر بتوصيل الوظائف. يُشغّل بعد 062، وآمن للإعادة.
do $mig$
declare d text; t uuid;
begin
  -- يعدّل فرع pcbuild فقط داخل submit_lab الموجودة
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);
  d := regexp_replace(d, $re$when 'pcbuild' then.*?when 'engine' then$re$,
$new$when 'pcbuild' then
      ok := jsonb_typeof(k->'matches') = 'object' and coalesce(p_response->'matches' = k->'matches', false);
    when 'engine' then$new$);
  if position('matches' in d) = 0 then raise exception '063: فرع pcbuild غير موجود، شغّل 062 أولًا'; end if;
  execute d;

  select tk.id into t from tasks tk join rooms r on r.id = tk.room_id
   where r.slug = 'cf-computer-components' and tk.lab_type = 'pcbuild';
  if t is null then raise exception '063: مهمة المختبر غير موجودة'; end if;
  update tasks set lab_config = '{"questions": [{"id": "q1", "text": "تربط المكونات ببعضها وتسمح بتبادل البيانات"}, {"id": "q2", "text": "ينفذ التعليمات والعمليات الحسابية والمنطقية"}, {"id": "q3", "text": "ذاكرة مؤقتة تفقد محتوياتها عند انقطاع الكهرباء"}, {"id": "q4", "text": "تحفظ نظام التشغيل والملفات بصورة دائمة"}, {"id": "q5", "text": "يحوّل الكهرباء إلى جهود مناسبة للمكونات"}, {"id": "q6", "text": "تعالج الرسومات التي تظهر على الشاشة"}, {"id": "q7", "text": "لوحة المفاتيح والشاشة والطابعة من أمثلتها"}], "options": [{"id": "gpu", "name": "بطاقة الرسوميات"}, {"id": "ram", "name": "ذاكرة RAM"}, {"id": "io", "name": "وحدات الإدخال والإخراج"}, {"id": "mb", "name": "اللوحة الأم"}, {"id": "psu", "name": "مزود الطاقة"}, {"id": "cpu", "name": "المعالج"}, {"id": "storage", "name": "وحدات التخزين"}]}'::jsonb, hint = 'راجع وظيفة كل مكوّن في مستكشف المكونات.' where id = t;
  update task_answers set lab_key = '{"matches": {"q1": "mb", "q2": "cpu", "q3": "ram", "q4": "storage", "q5": "psu", "q6": "gpu", "q7": "io"}}'::jsonb where task_id = t;
end $mig$;
