-- Synthetic data for the write flow (load-tests/09-submissions.js). STAGING / ISOLATED PROJECT ONLY.
-- It creates a clearly named published room ([LOADTEST] ...) holding three answerable tasks whose answer is
-- 'loadtest-answer'. Published rooms are publicly readable, so never run this on production.
-- Idempotent: safe to re-run.
-- After running, copy the printed room_id / task_ids into LOADTEST_ROOM_ID / LOADTEST_TASK_IDS.

begin;

insert into paths (slug, name_ar, description, published, position)
values ('loadtest-path', '[LOADTEST] مسار اختبار الحمل', 'Synthetic path for load tests - safe to delete', false, 9999)
on conflict (slug) do update set name_ar = excluded.name_ar, published = false;

insert into rooms (slug, path_id, title, description, difficulty, est_minutes, completion_points, position, published)
select 'loadtest-room', p.id, '[LOADTEST] غرفة اختبار الحمل', 'Synthetic room for load tests - safe to delete', 'easy', 1, 20, 9999, true
from paths p where p.slug = 'loadtest-path'
on conflict (slug) do update
  set published = true, path_id = excluded.path_id, title = excluded.title, description = excluded.description;

insert into tasks (room_id, position, title, body, kind, points, main_answer)
select r.id, v.pos, v.title, 'Synthetic task used only by the AgriQuest load-test suite.', 'question', 10, true
from rooms r
cross join (values (1, '[LOADTEST] Task 1'), (2, '[LOADTEST] Task 2'), (3, '[LOADTEST] Task 3')) as v(pos, title)
where r.slug = 'loadtest-room'
  and not exists (select 1 from tasks t where t.room_id = r.id and t.position = v.pos);

insert into task_answers (task_id, answer)
select t.id, 'loadtest-answer'
from tasks t join rooms r on r.id = t.room_id
where r.slug = 'loadtest-room'
on conflict (task_id) do update set answer = excluded.answer, tolerance = null;

commit;

-- Values for the k6 environment (room_id, task_ids):
select r.id as room_id,
       r.slug as room_slug,
       string_agg(t.id::text, ',' order by t.position) as task_ids
from rooms r join tasks t on t.room_id = r.id
where r.slug = 'loadtest-room'
group by r.id, r.slug;
