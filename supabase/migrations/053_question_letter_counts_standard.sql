-- @production-content
-- 053: Letter-count checking becomes the standard for every non-ack question in every room.
--   * task_questions.letter_counts int[] stores the allowed normalized letter counts, derived
--     automatically from the accepted answer key (alternatives separated by |). This supports
--     questions whose accepted answers differ in length (e.g. طلمبة / مضخة) without dropping any
--     accepted answer.
--   * task_questions.letter_count stays as the single count when the answer key yields exactly one
--     length (kept for backward compatibility / existing UI assumptions); it is null for multi-length
--     keys and for ack (no-answer) questions.
--   * Triggers keep both columns in sync whenever a question is created/changes kind or its secret
--     answer row is inserted/updated/deleted, so every future admin-created question gets the
--     letter-count condition automatically (this is the standard system, not a per-question option).
--   * Backfills all existing questions in place: no question, task or room is removed or reordered.
--   * submit_question enforces the allowed letter count(s) for every non-ack question before
--     comparing answers. A mismatch does not consume an attempt, same as 051.
-- Run after 052. Safe to run more than once.

alter table task_questions add column if not exists letter_count int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_questions_letter_count_check') then
    alter table task_questions add constraint task_questions_letter_count_check
      check (letter_count is null or letter_count between 1 and 60);
  end if;
end $$;
alter table task_questions add column if not exists letter_counts int[];

-- Allowed normalized letter counts for a question answer key.
-- Normalization matches answer matching: strips whitespace/tashkeel/tatweel and normalizes
-- hamza/ya/ta-marbuta, case-insensitively. Returns null for ack questions or empty keys.
create or replace function _question_letter_counts(p_kind text, p_answer text) returns int[]
language sql immutable set search_path=public as $$
  select case when p_kind = 'ack' then null else (
    select array_agg(distinct lengths.l order by lengths.l)
      from (
        select char_length(_norm_ar(lower(alt))) as l
          from unnest(string_to_array(coalesce(p_answer, ''), '|')) alt
      ) lengths
     where lengths.l > 0
  ) end
$$;

-- Recompute letter_counts/letter_count for one question from its stored kind and answer key.
create or replace function _sync_question_letter_counts(p_question uuid) returns void
language plpgsql security definer set search_path=public as $$
declare
  q task_questions;
  lens int[];
begin
  select * into q from task_questions where id = p_question;
  if not found then return; end if;

  if q.kind = 'ack' then
    update task_questions set letter_counts = null, letter_count = null where id = p_question;
    return;
  end if;

  lens := _question_letter_counts(q.kind,
    (select answer from task_question_answers where question_id = p_question));
  update task_questions
     set letter_counts = lens,
         letter_count = case
           when coalesce(array_length(lens, 1), 0) = 1 and lens[1] between 1 and 60 then lens[1]
           else null
         end
   where id = p_question;
end $$;

create or replace function _trg_task_question_letter_counts() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  perform _sync_question_letter_counts(new.id);
  return new;
end $$;

create or replace function _trg_task_question_answer_letter_counts() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'DELETE' then
    perform _sync_question_letter_counts(old.question_id);
    return old;
  end if;
  perform _sync_question_letter_counts(new.question_id);
  return new;
end $$;

drop trigger if exists trg_task_question_letter_counts on task_questions;
create trigger trg_task_question_letter_counts
after insert or update of kind on task_questions
for each row execute function _trg_task_question_letter_counts();

drop trigger if exists trg_task_question_answer_letter_counts on task_question_answers;
create trigger trg_task_question_answer_letter_counts
after insert or update or delete on task_question_answers
for each row execute function _trg_task_question_answer_letter_counts();

revoke all on function _question_letter_counts(text, text) from public, anon, authenticated;
revoke all on function _sync_question_letter_counts(uuid) from public, anon, authenticated;
revoke all on function _trg_task_question_letter_counts() from public, anon, authenticated;
revoke all on function _trg_task_question_answer_letter_counts() from public, anon, authenticated;

-- Backfill every existing question in place.
do $$
declare r record;
begin
  for r in select id from task_questions loop
    perform _sync_question_letter_counts(r.id);
  end loop;
end $$;

-- submit_question: same as 051 plus the allowed letter count(s) condition for every non-ack question.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; letters int; lens int[]; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  if q.kind = 'ack' then
    ok := true;
  else
    select * into a from task_question_answers where question_id = q.id;
    if not found then raise exception 'question has no answer'; end if;
    lens := q.letter_counts;
    if lens is null then lens := _question_letter_counts(q.kind, a.answer); end if;
    if lens is null and q.letter_count is not null then lens := array[q.letter_count]; end if;
    if lens is not null then
      letters := char_length(_norm_ar(p_answer));
      if not (letters = any(lens)) then
        return jsonb_build_object(
          'correct', false,
          'length_mismatch', true,
          'expected_length', case when array_length(lens, 1) = 1 then lens[1] else null end,
          'expected_lengths', to_jsonb(lens)
        );
      end if;
    end if;
    if a.tolerance is not null then
      begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
      exception when others then ok := false; end;
    elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
    else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
    end if;
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, case when q.kind = 'ack' then '' else trim(p_answer) end) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;
