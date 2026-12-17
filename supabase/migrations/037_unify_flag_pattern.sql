-- توحيد صيغة الأعلام على النمط الجديد AQ{...} في كل المنصة بدل النمط القديم AGRI{...}. آمن للتنفيذ أكثر من مرة.
--
-- الأعلام في المنصة نوعان:
--   * علم المهمة/المختبر: task_answers.answer (يرجع من submit_lab ويظهر للمتعلم، ويُقارن في submit_answer)
--   * علم سؤال مساعد: task_question_answers.answer (يُقارن في submit_question)
--   * نسخة العرض المحفوظة بعد الحل: question_completions.answer (ويرجع task_answers.answer من my_answers)
-- النمط المعتمد في واجهة الإجابة (AQ{...}) بقى AQ{...}، وأي علم قديم كان بيبدأ بـ AGRI{.
--
-- 1) تحديث الأعلام المخزنة حاليا (فقط التي تبدأ بالبادئة القديمة حرفيا)
update task_answers set answer = regexp_replace(answer, '^AGRI\{', 'AQ{') where answer like 'AGRI{%';
update task_question_answers set answer = regexp_replace(answer, '^AGRI\{', 'AQ{') where answer like 'AGRI{%';
update question_completions set answer = regexp_replace(answer, '^AGRI\{', 'AQ{') where answer like 'AGRI{%';

-- 2) Trigger يضمن أن أي إدخال/تعديل مستقبلي من لوحة الإدارة أو من المتعلمين يستخدم النمط الجديد تلقائيا
create or replace function public._normalize_flag_prefix() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.answer is not null and new.answer like 'AGRI{%' then
    new.answer := regexp_replace(new.answer, '^AGRI\{', 'AQ{');
  end if;
  return new;
end $$;

revoke execute on function public._normalize_flag_prefix() from public, anon, authenticated;

drop trigger if exists trg_normalize_flag_task_answers on task_answers;
create trigger trg_normalize_flag_task_answers before insert or update of answer on task_answers
  for each row execute function public._normalize_flag_prefix();

drop trigger if exists trg_normalize_flag_task_question_answers on task_question_answers;
create trigger trg_normalize_flag_task_question_answers before insert or update of answer on task_question_answers
  for each row execute function public._normalize_flag_prefix();

drop trigger if exists trg_normalize_flag_question_completions on question_completions;
create trigger trg_normalize_flag_question_completions before insert or update of answer on question_completions
  for each row execute function public._normalize_flag_prefix();

-- 3) تحقق سريع بعد التنفيذ: المتوقع صفر صفوف قديمة
-- select count(*) filter (where answer like 'AGRI{%') as old_task_answers from task_answers;
-- select count(*) filter (where answer like 'AQ{%') as new_task_answers from task_answers;
