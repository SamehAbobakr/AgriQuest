-- @production-content
-- 048: إزالة سطر «مصدر الصورة» من داخل مهمة «جولة داخل مصنع العصائر».
--   * الصورة تظهر بدون تعليق تحتها وبدون سطر مصدر فوقها داخل نص المهمة.
--   * المصدر محفوظ في صفحة الخصوصية (src/pages/Privacy.jsx) و public/labs/CREDITS.md.
--   * يعمل على قاعدة طُبّق عليها 045 القديم (اللي كان ينقل المصدر فوق الصورة)، وآمن لإعادة التنفيذ.
do $$
declare
  v_body text;
  v_clean text;
begin
  select body into v_body
  from tasks
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}')
  order by position, id
  limit 1;

  if v_body is null then
    raise notice '048: factory task not found, skipped.';
    return;
  end if;

  -- Normalize the hero image (no caption) and drop any credit line about the image source.
  v_clean := regexp_replace(v_body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg\)', '![](/labs/factory-hero.jpg)', 'g');
  v_clean := regexp_replace(v_clean, '^> \*\*مصدر الصورة:\*\*.*$', '', 'gm');
  v_clean := regexp_replace(v_clean, '\n{3,}', E'\n\n', 'g');

  if v_clean is distinct from v_body then
    update tasks set body = v_clean
    where lab_type = 'factory'
      and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}');
    raise notice '048: factory hero credit removed from the task body.';
  else
    raise notice '048: factory task already clean.';
  end if;
end $$;
