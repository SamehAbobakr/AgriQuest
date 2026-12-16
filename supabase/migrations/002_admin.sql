-- AgriQuest Phase 2: admin role, admin RLS, level recalculation, integrity fixes
alter table profiles add column role text not null default 'learner' check (role in ('learner','admin'));
-- role is NOT writable by users: phase 1 granted UPDATE only on (full_name, avatar_url).

create function is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin') $$;

grant select, insert, update, delete on domains, specializations, paths, rooms, room_prereqs, tasks, task_answers, levels to authenticated;
do $$ declare t text; begin
  foreach t in array array['domains','specializations','paths','rooms','room_prereqs','tasks','task_answers','levels'] loop
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop; end $$;
create policy admin_read_ledger on score_ledger for select to authenticated using (is_admin());

-- deleting a task/room must not be blocked by (or erase) the audit trail
alter table score_ledger drop constraint score_ledger_task_id_fkey, add foreign key (task_id) references tasks on delete set null;
alter table score_ledger drop constraint score_ledger_room_id_fkey, add foreign key (room_id) references rooms on delete set null;

create function set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger rooms_updated before update on rooms for each row execute function set_updated_at();

-- reject prerequisite cycles (they would lock rooms forever)
create function check_prereq_cycle() returns trigger language plpgsql as $$
begin
  if new.room_id = new.requires_room_id or exists(
    with recursive up(id) as (select new.requires_room_id union select p.requires_room_id from room_prereqs p join up on p.room_id = up.id)
    select 1 from up where id = new.room_id) then raise exception 'prerequisite cycle'; end if;
  return new; end $$;
create trigger prereq_cycle before insert on room_prereqs for each row execute function check_prereq_cycle();

create function recalc_levels() returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update profiles set level = coalesce((select max(level) from levels where min_xp <= profiles.xp), 1);
end $$;
revoke execute on function recalc_levels from public, anon;
grant execute on function recalc_levels to authenticated;
-- first admin (run manually, replace the username):
-- update profiles set role = 'admin' where username = 'YOUR_USERNAME';
