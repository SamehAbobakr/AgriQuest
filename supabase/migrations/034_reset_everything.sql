-- 034: توسيع «تصفير الجميع» ليشمل كل شيء: الغرف المحفوظة والمتابعات أيضا (بالإضافة لما في 030).
-- الحسابات والمحتوى (مسارات/موديولات/غرف/مهام/أسئلة) تبقى. نفذه بعد 033، ثم من /admin/reset اضغط التصفير.
create or replace function reset_all_progress() returns jsonb language plpgsql security definer set search_path=public as $$
declare n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int; n_certs int; n_profiles int; n_questions int; n_saved int; n_follows int;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from question_attempts;
  delete from task_main_passes;
  delete from question_completions; get diagnostics n_questions = row_count;
  delete from attempts;          get diagnostics n_attempts = row_count;
  delete from task_completions;  get diagnostics n_completions = row_count;
  delete from room_joins;        get diagnostics n_joins = row_count;
  delete from score_ledger;      get diagnostics n_ledger = row_count;
  delete from activity_days;     get diagnostics n_activity = row_count;
  delete from user_badges;       get diagnostics n_badges = row_count;
  delete from certificates;      get diagnostics n_certs = row_count;
  delete from saved_rooms;       get diagnostics n_saved = row_count;
  delete from follows;           get diagnostics n_follows = row_count;
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  return jsonb_build_object(
    'learners', n_profiles, 'joins', n_joins, 'completions', n_completions, 'attempts', n_attempts,
    'ledger', n_ledger, 'activity_days', n_activity, 'badges', n_badges, 'certificates', n_certs,
    'questions', n_questions, 'saved_rooms', n_saved, 'follows', n_follows);
end $$;
revoke execute on function reset_all_progress from public, anon;
grant execute on function reset_all_progress to authenticated;
