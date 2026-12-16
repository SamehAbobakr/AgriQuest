-- AgriQuest: CLEAN START.  ⚠️ Destructive — run it once, in the Supabase SQL Editor, only when you want an empty platform.
--
-- What it DELETES : every domain, specialization, path, module, room and task (and with them: answers, joins, attempts,
--                   completions, saved rooms and room prerequisites, all removed through cascading foreign keys).
-- What it KEEPS   : accounts/profiles (and admin roles), levels, badge definitions, and images already uploaded to R2.
-- What it CREATES : two domains — الزراعة and الهندسة الزراعية — each with two foundation groups and no specializations:
--                       الأساسيات 1 — المستوى الأول   |   الأساسيات 2 — المستوى الثاني
--
-- Set reset_progress to true to ALSO zero everyone's XP/level and delete earned badges, certificates and the leaderboard history.
do $$
declare reset_progress boolean := false;
begin
  delete from rooms;
  delete from modules;
  delete from paths;
  delete from specializations;
  delete from domains;

  if reset_progress then
    delete from score_ledger;
    delete from user_badges;
    delete from certificates;
    update profiles set xp = 0, level = 1;
  end if;

  insert into domains(slug, name_ar, position) values
    ('agriculture', 'الزراعة', 1),
    ('agricultural-engineering', 'الهندسة الزراعية', 2);

  insert into specializations(domain_id, slug, name_ar, is_foundation)
  select d.id, v.slug, v.name_ar, true
  from (values
    ('agriculture',              'agriculture-basics-1', 'الأساسيات 1 — المستوى الأول'),
    ('agriculture',              'agriculture-basics-2', 'الأساسيات 2 — المستوى الثاني'),
    ('agricultural-engineering', 'agri-eng-basics-1',    'الأساسيات 1 — المستوى الأول'),
    ('agricultural-engineering', 'agri-eng-basics-2',    'الأساسيات 2 — المستوى الثاني')
  ) as v(domain_slug, slug, name_ar)
  join domains d on d.slug = v.domain_slug;
end $$;
