-- 061: Answer-case hint (auto upper/lower) for short-answer questions and task main answers.
-- The correct answer key is secret and never sent to learners. Instead these columns expose only
-- the letter case style of the key:
--   'upper' -> the key's Latin letters are all uppercase  (learner input is shown UPPERCASE)
--   'lower' -> the key's Latin letters are all lowercase  (learner input is shown lowercase)
--   null    -> Arabic-only / digits / mixed case          (learner input is left as typed)
-- Derived automatically by triggers from the secret answer row; both columns are safe to read publicly.
-- @production-content (additive columns + idempotent function/trigger replacements)

alter table task_questions add column if not exists answer_case text;
alter table tasks add column if not exists answer_case text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_questions_answer_case_check') then
    alter table task_questions add constraint task_questions_answer_case_check
      check (answer_case is null or answer_case in ('upper', 'lower'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tasks_answer_case_check') then
    alter table tasks add constraint tasks_answer_case_check
      check (answer_case is null or answer_case in ('upper', 'lower'));
  end if;
end $$;

-- Case style of an answer's Latin letters (ignores spaces, digits, punctuation and non-Latin text).
create or replace function _question_answer_case(p_answer text) returns text
language sql immutable set search_path=public as $$
  with s as (
    select regexp_replace(_single_question_answer(coalesce(p_answer, '')), '[^A-Za-z]', '', 'g') as l
  )
  select case
    when l = '' then null
    when l = upper(l) then 'upper'
    when l = lower(l) then 'lower'
    else null
  end
  from s
$$;

revoke all on function _question_answer_case(text) from public, anon, authenticated;

-- Keep task_questions.answer_case in sync together with letter_count/letter_counts.
create or replace function _sync_question_letter_counts(p_question uuid) returns void
language plpgsql security definer set search_path=public as $$
declare
  q task_questions;
  a text;
  lens int[];
begin
  select * into q from task_questions where id = p_question;
  if not found then return; end if;

  if q.kind = 'ack' then
    update task_questions set letter_counts = null, letter_count = null, answer_case = null where id = p_question;
    return;
  end if;

  a := (select answer from task_question_answers where question_id = p_question);
  lens := _question_letter_counts(q.kind, a);
  update task_questions
     set letter_counts = lens,
         letter_count = case
           when coalesce(array_length(lens, 1), 0) = 1 and lens[1] between 1 and 60 then lens[1]
           else null
         end,
         answer_case = _question_answer_case(a)
   where id = p_question;
end $$;

-- Task main answers (kind 'question'): same derived case style, refreshed from task_answers.
create or replace function _sync_task_answer_case(p_task uuid) returns void
language plpgsql security definer set search_path=public as $$
declare
  k text;
  a text;
begin
  select kind into k from tasks where id = p_task;
  if not found then return; end if;
  if k <> 'question' then
    update tasks set answer_case = null where id = p_task and answer_case is not null;
    return;
  end if;
  a := (select answer from task_answers where task_id = p_task);
  update tasks set answer_case = _question_answer_case(a) where id = p_task;
end $$;

create or replace function _trg_task_answer_case() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'DELETE' then
    perform _sync_task_answer_case(old.task_id);
    return old;
  end if;
  perform _sync_task_answer_case(new.task_id);
  return new;
end $$;

create or replace function _trg_task_kind_answer_case() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  perform _sync_task_answer_case(new.id);
  return new;
end $$;

revoke all on function _sync_task_answer_case(uuid) from public, anon, authenticated;
revoke all on function _trg_task_answer_case() from public, anon, authenticated;
revoke all on function _trg_task_kind_answer_case() from public, anon, authenticated;

drop trigger if exists trg_task_answer_case on task_answers;
create trigger trg_task_answer_case
after insert or update or delete on task_answers
for each row execute function _trg_task_answer_case();

drop trigger if exists trg_task_kind_answer_case on tasks;
create trigger trg_task_kind_answer_case
after insert or update of kind on tasks
for each row execute function _trg_task_kind_answer_case();

-- Backfill every existing row in place.
do $$
declare r record;
begin
  for r in select id from task_questions loop
    perform _sync_question_letter_counts(r.id);
  end loop;
  for r in select id from tasks loop
    perform _sync_task_answer_case(r.id);
  end loop;
end $$;
