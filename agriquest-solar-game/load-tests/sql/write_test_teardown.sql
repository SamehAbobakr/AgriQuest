-- Remove the synthetic write-flow data created by load-tests/sql/write_test_seed.sql. STAGING ONLY.
-- Deletes ledger rows first because score_ledger.task_id has no ON DELETE CASCADE (it references tasks
-- without cascade on purpose, to keep scoring history immutable). Also deletes synthetic users' joins,
-- completions, attempts, activity days, badges and attempts for the synthetic room so nothing is left behind.
-- Synthetic auth users themselves are removed with:  node load-tests/setup-users.mjs --delete

begin;

create temporary table lt_rooms on commit drop as select id from rooms where slug = 'loadtest-room';
create temporary table lt_tasks on commit drop as select id from tasks where room_id in (select id from lt_rooms);

delete from score_ledger where room_id in (select id from lt_rooms) or task_id in (select id from lt_tasks);
delete from question_attempts where question_id in (select id from task_questions where task_id in (select id from lt_tasks));
delete from question_completions where question_id in (select id from task_questions where task_id in (select id from lt_tasks));
delete from task_main_passes where task_id in (select id from lt_tasks);
delete from task_questions where task_id in (select id from lt_tasks);
delete from rooms where id in (select id from lt_rooms);
delete from paths where slug = 'loadtest-path';

commit;

-- Expect 0 rows:
select 'leftover' as check, (select count(*) from rooms where slug = 'loadtest-room') as rooms,
       (select count(*) from paths where slug = 'loadtest-path') as paths;
