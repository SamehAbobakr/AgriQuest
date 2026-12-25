-- Windows practice is embedded in task 3. Keep existing questions and room progress.
do $migration$
declare
  room_id_value uuid;
  task_id_value uuid;
begin
  select id into room_id_value from rooms where slug = 'cf-operating-systems-windows';
  if room_id_value is null then
    raise exception 'Windows room not found';
  end if;
  select id into task_id_value from tasks
    where room_id = room_id_value and position = 3 and kind = 'question';
  if task_id_value is null then
    raise exception 'Windows room task 3 must exist as a question task';
  end if;
  update tasks set main_answer = true where id = task_id_value;
  insert into task_answers(task_id, answer)
    values (task_id_value, 'AQ{WINDOWS_FILES_MASTER}')
    on conflict (task_id) do update set answer = excluded.answer;
end
$migration$;
