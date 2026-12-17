-- 027: "reset everyone's learning" command. Admin-only, so the whole cohort can start over from scratch.
-- Clears every learner's progress: room joins, task completions, attempts, XP ledger, activity days + streak,
-- earned badges and issued certificates. Resets profiles.xp = 0 and level = 1.
-- Kept as is: accounts/profiles (username, avatar, bio/links, timezone, role), content tables, saved_rooms, follows.
-- Use: from the app, an admin opens /admin/reset and presses the button (calls reset_all_progress() via RPC),
--      or in the Supabase SQL Editor run:  select reset_all_progress();   (as the postgres role in SQL Editor
--      is_admin() has no auth.uid(), so run the plain statements at the bottom instead).

create or replace function reset_all_progress() returns jsonb language plpgsql security definer set search_path=public as $$
declare n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int; n_certs int; n_profiles int;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from attempts;          get diagnostics n_attempts = row_count;
  delete from task_completions;  get diagnostics n_completions = row_count;
  delete from room_joins;        get diagnostics n_joins = row_count;
  delete from score_ledger;      get diagnostics n_ledger = row_count;
  delete from activity_days;     get diagnostics n_activity = row_count;
  delete from user_badges;       get diagnostics n_badges = row_count;
  delete from certificates;      get diagnostics n_certs = row_count;
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  return jsonb_build_object(
    'learners', n_profiles,
    'joins', n_joins,
    'completions', n_completions,
    'attempts', n_attempts,
    'ledger', n_ledger,
    'activity_days', n_activity,
    'badges', n_badges,
    'certificates', n_certs);
end $$;

revoke execute on function reset_all_progress from public, anon;
grant execute on function reset_all_progress to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Direct run from the Supabase SQL Editor (no admin session needed). Uncomment and execute this block to reset now:
--
-- begin;
--   delete from attempts;
--   delete from task_completions;
--   delete from room_joins;
--   delete from score_ledger;
--   delete from activity_days;
--   delete from user_badges;
--   delete from certificates;
--   update profiles set xp = 0, level = 1;
-- commit;
