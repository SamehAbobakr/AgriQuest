-- @production-content
-- 045: تنظيف صورة مهمة «جولة داخل مصنع العصائر».
--   * إزالة التعليق/المصدر من أسفل الصورة (لا يظهر كـ figcaption).
--   * نقل نص المصدر إلى مقدمة شرح المهمة أعلى الصورة.
--   * الصورة نفسها public/labs/factory-hero.jpg عُدّلت لإزالة الشخص من يمين الصورة.
-- آمن للتنفيذ أكثر من مرة. يعمل على قاعدة طُبّق عليها 042 بالفعل.
do $$
declare
  v_body text;
  v_credit constant text := '> **مصدر الصورة:** محطة معالجة مانجو ضمن سلسلة قيمة المانجو في مالي — USAID in Africa، ملكية عامة، ويكيميديا كومنز.';
begin
  select body into v_body
  from tasks
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}')
  order by position, id
  limit 1;

  if v_body is null then
    raise notice '045: factory task not found, skipped.';
    return;
  end if;

  -- 1) No caption under the hero image (empty alt => RichText renders no figcaption).
  v_body := regexp_replace(v_body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg\)', '![](/labs/factory-hero.jpg)', 'g');

  -- 2) Put the credit in the task preface, just above the image, once.
  if position('مصدر الصورة' in v_body) = 0 then
    v_body := replace(v_body, '![](/labs/factory-hero.jpg)', v_credit || E'\n\n![](/labs/factory-hero.jpg)');
  end if;

  update tasks set body = v_body
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}');

  raise notice '045: factory hero caption moved to the task preface.';
end $$;
