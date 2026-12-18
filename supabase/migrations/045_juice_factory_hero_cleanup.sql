-- @production-content
-- 045: تنظيف صورة مهمة «جولة داخل مصنع العصائر».
--   * إزالة التعليق/المصدر من أسفل الصورة (لا يظهر كـ figcaption ولا كنص داخل المهمة).
--   * نسبة الصورة موجودة في صفحة الخصوصية (src/pages/Privacy.jsx) و public/labs/CREDITS.md.
--   * الصورة نفسها public/labs/factory-hero.jpg عُدّلت لإزالة الشخص من يمين الصورة.
-- آمن للتنفيذ أكثر من مرة. يعمل على قاعدة طُبّق عليها 042 بالفعل.
do $$
declare
  v_body text;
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

  -- No caption under the hero image (empty alt => RichText renders no figcaption).
  v_body := regexp_replace(v_body, '!\[[^\]]*\]\(/labs/factory-hero\.jpg\)', '![](/labs/factory-hero.jpg)', 'g');

  update tasks set body = v_body
  where lab_type = 'factory'
    and exists (select 1 from task_answers a where a.task_id = tasks.id and a.answer = 'AQ{juice_factory_tour}');

  raise notice '045: factory hero caption removed from the task body.';
end $$;
