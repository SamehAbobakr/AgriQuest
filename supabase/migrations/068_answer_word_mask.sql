-- 068: Word-aware answer masks for the student answer inputs.
--   * The correct answer key stays secret. task_questions.word_lengths exposes only the number of
--     normalized letters in each word of the single stored answer, using the same normalization as
--     letter counting (_norm_ar + lower): spaces, tashkeel and tatweel are ignored inside the word
--     while word boundaries are kept. Example: 'مستكشف الملفات' -> {6,6}; 'الضّخ' -> {4}.
--   * The student UI turns this into an underscore mask with one space between words
--     ('______ ______'), so a multi-word answer is not shown as one solid block of underscores.
--     The sum of word_lengths always equals the normalized letter count in letter_counts/letter_count.
--   * Derived automatically by the existing 053/061 triggers through _sync_question_letter_counts;
--     ack questions (and questions with no answer yet) keep null. Safe to run more than once.

alter table task_questions add column if not exists word_lengths int[];

-- Normalized letter length of every whitespace-separated word in the single stored answer.
create or replace function _question_word_lengths(p_answer text) returns int[]
language sql immutable set search_path=public as $$
  select array_agg(l order by ord)
    from (
      select ord, char_length(_norm_ar(lower(w))) as l
        from unnest(regexp_split_to_array(
               btrim(coalesce(_single_question_answer(p_answer), '')), '[[:space:]]+'
             )) with ordinality as t(w, ord)
    ) words
   where l > 0
$$;

-- Keep word_lengths in sync together with letter_counts / letter_count / answer_case.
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
    update task_questions
       set letter_counts = null,
           letter_count = null,
           answer_case = null,
           word_lengths = null
     where id = p_question;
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
         answer_case = _question_answer_case(a),
         word_lengths = _question_word_lengths(a)
   where id = p_question;
end $$;

revoke all on function _question_word_lengths(text) from public, anon, authenticated;
revoke all on function _sync_question_letter_counts(uuid) from public, anon, authenticated;

-- Backfill every existing question in place; existing 053/061 triggers call the updated sync function.
do $$
declare r record;
begin
  for r in select id from task_questions loop
    perform _sync_question_letter_counts(r.id);
  end loop;
end $$;
