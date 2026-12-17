-- تصفير كل شيء الآن (من Supabase SQL Editor مباشرة، بدون الحاجة لحساب مشرف).
-- يمسح: الانضمام للغرف، إكمال المهام، إجابات الأسئلة الفرعية، المحاولات، النقاط وسجلها، أيام النشاط والسلسلة،
--        الشارات، الشهادات، الغرف المحفوظة، المتابعات. ويعيد كل الحسابات إلى XP = 0 والمستوى 1.
-- يبقى: الحسابات نفسها (تسجيل الدخول والاسم والصورة)، والمحتوى (المسارات والموديولات والغرف والمهام والأسئلة).
-- لا يمكن التراجع. نفّذه مرة واحدة.
begin;
  delete from question_attempts;
  delete from task_main_passes;
  delete from question_completions;
  delete from attempts;
  delete from task_completions;
  delete from room_joins;
  delete from score_ledger;
  delete from activity_days;
  delete from user_badges;
  delete from certificates;
  delete from saved_rooms;
  delete from follows;
  update profiles set xp = 0, level = 1;
commit;
