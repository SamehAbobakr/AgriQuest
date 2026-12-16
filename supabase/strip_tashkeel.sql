-- AgriQuest: remove Arabic diacritics (tashkeel) from text ALREADY stored in the database.
-- Run once in the Supabase SQL Editor. New content you type yourself is left as you write it.
-- Removes: fathatan, dammatan, kasratan, fatha, damma, kasra, shadda, sukun, and dagger alif.
-- Touches only display text (names, descriptions, task text, lab text and answers). Slugs, ids, accounts and numbers are untouched.
create or replace function pg_temp.nt(t text) returns text language sql immutable as
$$ select regexp_replace(t, '[\u064B-\u0652\u0670]', '', 'g') $$;

update domains         set name_ar = pg_temp.nt(name_ar);
update specializations set name_ar = pg_temp.nt(name_ar);
update paths           set name_ar = pg_temp.nt(name_ar), description = pg_temp.nt(description);
update modules         set title = pg_temp.nt(title), description = pg_temp.nt(description);
update rooms           set title = pg_temp.nt(title), description = pg_temp.nt(description), video_title = pg_temp.nt(video_title);
update tasks           set title = pg_temp.nt(title), body = pg_temp.nt(body), hint = pg_temp.nt(hint),
                           lab_config = pg_temp.nt(lab_config::text)::jsonb;
update task_answers    set answer = pg_temp.nt(answer), lab_key = pg_temp.nt(lab_key::text)::jsonb;
update badges          set name_ar = pg_temp.nt(name_ar), description = pg_temp.nt(description);
update levels          set name_ar = pg_temp.nt(name_ar);
