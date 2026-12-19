-- @production-content
-- 054: Single-answer questions (standard) + input is capped at the answer's letter count.
--   * Every question accepts exactly one answer. Any legacy multi-alternative key (text separated
--     by |) is collapsed to its first non-empty alternative. A BEFORE trigger does the same for any
--     future insert/update (including admin saves or a historical migration re-run), and a CHECK
--     constraint guarantees no stored answer contains |.
--   * letter_counts / letter_count therefore become a single value per non-ack question, derived
--     from that one stored answer and kept in sync by the 053 triggers.
--   * submit_question compares the typed answer against that single stored answer only
--     (orthographic normalization between أ/ا، ة/ه، ى/ي and diacritics/spaces still applies).
--   * The student UI drops the «عدد الحروف» line and limits the input to that count.
-- Run after 053. Safe to run more than once.

-- 1) Canonical single answer: first non-empty alternative (trimmed).
create or replace function _single_question_answer(p_answer text) returns text
language sql immutable set search_path=public as $$
  select coalesce(
    (select btrim(alt)
       from unnest(string_to_array(coalesce(p_answer, ''), '|')) alt
      where _norm_ar(alt) <> ''
      limit 1),
    btrim(split_part(coalesce(p_answer, ''), '|', 1))
  )
$$;

-- 2) Normalize every existing answer key and keep future writes single-answer automatically.
update task_question_answers
   set answer = _single_question_answer(answer)
 where position('|' in coalesce(answer, '')) > 0;

create or replace function _trg_task_question_answer_single() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  new.answer := _single_question_answer(new.answer);
  return new;
end $$;

drop trigger if exists trg_task_question_answer_single on task_question_answers;
create trigger trg_task_question_answer_single
before insert or update of answer on task_question_answers
for each row execute function _trg_task_question_answer_single();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_question_answers_single_answer_check') then
    alter table task_question_answers
      add constraint task_question_answers_single_answer_check
      check (position('|' in answer) = 0);
  end if;
end $$;

-- 3) One answer => one allowed letter count (normalized length of that answer).
create or replace function _question_letter_counts(p_kind text, p_answer text) returns int[]
language sql immutable set search_path=public as $$
  select case
    when p_kind = 'ack' or _norm_ar(_single_question_answer(p_answer)) = '' then null
    else array[char_length(_norm_ar(lower(_single_question_answer(p_answer))))]
  end
$$;

-- Re-sync every question in place (no question/task is removed or reordered).
do $$
declare r record;
begin
  for r in select id from task_questions loop
    perform _sync_question_letter_counts(r.id);
  end loop;
end $$;

revoke all on function _single_question_answer(text) from public, anon, authenticated;
revoke all on function _question_letter_counts(text, text) from public, anon, authenticated;
revoke all on function _trg_task_question_answer_single() from public, anon, authenticated;

-- 4) submit_question: letter-count gate stays the standard; matching uses the single stored answer.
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
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;
