-- Windows practice is embedded in task 3. Keep existing questions and room progress.
do $migration$
declare
  room_id_value uuid;
  task_id_value uuid;
  matches_count int;
begin
  select id into room_id_value from rooms where slug = 'cf-operating-systems-windows';
  if room_id_value is null then
    -- Existing installations may use a different slug for the same room.
    with candidates as (
      select id, translate(lower(trim(title)), 'أإآةى', 'اااهي') as name
      from rooms
    )
    select count(*), min(id::text)::uuid into matches_count, room_id_value
    from candidates
    where name ~ '(نظام|انظمه)[[:space:]]+التشغيل'
      and (name like '%windows%' or name like '%ويندوز%' or name = 'التعامل مع نظام التشغيل');
    if matches_count <> 1 then
      raise exception 'Windows room title matches: %. Check rooms.slug and rooms.title before applying migration.', matches_count;
    end if;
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
