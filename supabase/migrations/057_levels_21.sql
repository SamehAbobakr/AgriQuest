-- 21 مستوى بأسماء ونقاط ثابتة (0x1 Neophyte … 0x15 GRANDMASTER). الاسم يُخزَّن في name_ar كما هو بالإنجليزية.
insert into levels(level, name_ar, min_xp) values
  (1,  'Neophyte',      0),
  (2,  'Apprentice',    200),
  (3,  'Pathfinder',    500),
  (4,  'Seeker',        1000),
  (5,  'Visionary',     1500),
  (6,  'Voyager',       2000),
  (7,  'Adept',         3000),
  (8,  'Hacker',        4000),
  (9,  'Mage',          8000),
  (10, 'Wizard',        12000),
  (11, 'Master',        15000),
  (12, 'Guru',          17000),
  (13, 'Legend',        20000),
  (14, 'Guardian',      35000),
  (15, 'TITAN',         50000),
  (16, 'SAGE',          65000),
  (17, 'VANGUARD',      80000),
  (18, 'SHOGUN',        95000),
  (19, 'ASCENDED',      110000),
  (20, 'MYTHIC',        130000),
  (21, 'GRANDMASTER',   150000)
on conflict (level) do update set name_ar = excluded.name_ar, min_xp = excluded.min_xp;

-- إعادة حساب مستوى كل المتعلمين على الجدول الجديد
update profiles set level = coalesce((select max(level) from levels where min_xp <= profiles.xp), 1);
