-- 039: يحفظ العلم (الإجابة الرئيسية) بعد قبوله حتى لو باقي أسئلة المهمة. آمن للتنفيذ أكثر من مرة.
create or replace function my_answers(p_room uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(a.task_id::text, a.answer)
    from task_answers a join tasks t on t.id = a.task_id
    where t.room_id = p_room and a.answer is not null
      and (exists(select 1 from task_completions c where c.task_id = t.id and c.user_id = uid)
        or exists(select 1 from task_main_passes p where p.task_id = t.id and p.user_id = uid))), '{}'::jsonb);
end $$;
