-- يرجع للمتعلم إجاباته الصحيحة للمهام التي أكملها فقط في غرفة معينة (لعرضها مقفلة بعد الحل). آمن للتنفيذ أكثر من مرة.
create or replace function my_answers(p_room uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(a.task_id::text, a.answer)
    from task_answers a join tasks t on t.id = a.task_id
    join task_completions c on c.task_id = t.id and c.user_id = uid
    where t.room_id = p_room and a.answer is not null), '{}'::jsonb);
end $$;
revoke execute on function my_answers from public, anon;
grant execute on function my_answers to authenticated;
