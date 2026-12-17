-- AgriQuest: make paths.prerequisites null-safe (empty field in the admin form must save).
-- Run in Supabase SQL editor. Safe to run more than once.
create or replace function paths_prereq_coalesce() returns trigger language plpgsql as $$
begin
  new.prerequisites := coalesce(new.prerequisites, '');
  return new;
end $$;

drop trigger if exists trg_paths_prereq_coalesce on paths;
create trigger trg_paths_prereq_coalesce
  before insert or update on paths
  for each row execute function paths_prereq_coalesce();
