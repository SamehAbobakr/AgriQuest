-- 088: Unify every flag on the QLX{...} platform prefix (the platform was renamed to QLX),
-- remove Arabic diacritics (tashkeel) from flag values, and make the normalisation automatic.
--  * Stored flags live in task_answers (task / lab answers), task_question_answers (flag questions)
--    and question_completions (learner answers). Existing values are rewritten in place.
--  * The existing 037 triggers (trg_normalize_flag_*) now canonicalise any AGRI{ / AQ{ / QLX{ prefix
--    to QLX{ and drop tashkeel from every stored answer.
--  * submit_answer and submit_question compare flags using the same canonical form, so the learner
--    can paste the revealed QLX{...} flag (and diacritics do not affect matching).
--  * Nothing is deleted; completions, keys and task/question structure are untouched.
-- Idempotent: safe to run more than once.

-- 1) Helpers: diacritics removal + canonical flag text.
create or replace function public._strip_ar_diacritics(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(coalesce(p, ''), U&'[\0610-\061A\064B-\065F\0670\06D6-\06ED]', '', 'g')
$$;

create or replace function public._canon_flag(p text) returns text
language sql immutable set search_path = public as $$
  with t as (select _strip_ar_diacritics(coalesce(p, '')) as s)
  select case
    when t.s ~* '^[[:space:]]*(AGRI|AQ|QLX)[[:space:]]*\{.*\}[[:space:]]*$' then
      'QLX{' || regexp_replace(
        regexp_replace(t.s, '^[[:space:]]*(AGRI|AQ|QLX)[[:space:]]*\{', '', 'i'),
        '\}[[:space:]]*$', ''
      ) || '}'
    else t.s
  end
  from t
$$;

-- Helpers are needed at runtime by the trigger functions below (security invoker triggers).
grant execute on function public._strip_ar_diacritics(text) to anon, authenticated, service_role;
grant execute on function public._canon_flag(text) to anon, authenticated, service_role;

-- 2) Rewrite every existing stored answer / flag to the canonical QLX{...} form without tashkeel.
update task_answers
   set answer = _canon_flag(answer)
 where answer is not null and _canon_flag(answer) is distinct from answer;

update task_question_answers
   set answer = _canon_flag(answer)
 where answer is not null and _canon_flag(answer) is distinct from answer;

update question_completions
   set answer = _canon_flag(answer)
 where answer is not null and _canon_flag(answer) is distinct from answer;

-- 3) Trigger function: canonicalise on every future write (existing triggers from 037 call this name).
create or replace function public._normalize_flag_prefix() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.answer is not null then
    new.answer := _canon_flag(new.answer);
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

-- 4) submit_answer: task/lab flags are compared in canonical QLX{...} form (tashkeel-insensitive).
create or replace function submit_answer(p_task uuid, p_answer text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t tasks; a task_answers; ok boolean;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task;
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select * into a from task_answers where task_id = p_task;
  if t.kind = 'lab' and a.answer is null then raise exception 'use submit_lab'; end if;
  if a.tolerance is not null then
    begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - a.answer::numeric) <= a.tolerance;
    exception when others then ok := false; end;
  elsif t.kind in ('flag','lab') then ok := _canon_flag(trim(p_answer)) = _canon_flag(a.answer);
  else ok := lower(trim(p_answer)) = lower(a.answer);
  end if;
  return _record(uid, t, coalesce(ok, false));
end $$;

-- 5) submit_question: flag questions use the same canonical comparison (after the letter-count gate).
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb
language plpgsql security definer set search_path = public as $$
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
      -- Flags are counted in their canonical QLX{...} form so legacy prefixes / tashkeel do not shift the length.
      letters := char_length(_norm_ar(case when q.kind = 'flag' then _canon_flag(p_answer) else p_answer end));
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
    elsif q.kind = 'flag' then ok := _canon_flag(trim(p_answer)) = _canon_flag(a.answer);
    else ok := _norm_ar(lower(a.answer)) = _norm_ar(lower(p_answer)) and _norm_ar(a.answer) <> '';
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

revoke execute on function public.submit_question from public, anon;
grant execute on function public.submit_question to authenticated;

revoke execute on function public.submit_answer from public, anon;
grant execute on function public.submit_answer to authenticated;
