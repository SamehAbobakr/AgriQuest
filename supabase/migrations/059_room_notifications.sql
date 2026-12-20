-- 059: notifications for newly released rooms.
-- * rooms.published_at records when a room became publicly available. A trigger keeps it in sync
--   whenever published flips (or a room is inserted directly as published), and clears it on unpublish.
-- * notification_reads stores each learner's "read" marks for the room-release notifications shown
--   in the header bell (visitors without an account keep their read marks in the browser).
-- @production-content (safe on the live database: backfills existing published rooms from created_at)

alter table rooms add column if not exists published_at timestamptz;

-- Existing published rooms are treated as released when they were created, so enabling the bell
-- on an existing site does not alert every learner about the whole back catalogue at once.
update rooms
   set published_at = coalesce(created_at, updated_at, now())
 where published is true and published_at is null;

create or replace function rooms_track_published_at() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(new.published, false) then
    if tg_op = 'INSERT' or old.published is not true then
      new.published_at := now();
    elsif new.published_at is null then
      new.published_at := coalesce(old.published_at, now());
    end if;
  else
    new.published_at := null;
  end if;
  return new;
end $$;

drop trigger if exists rooms_track_published_at on rooms;
create trigger rooms_track_published_at
  before insert or update of published on rooms
  for each row execute function rooms_track_published_at();

revoke execute on function rooms_track_published_at() from public, anon, authenticated;

create index if not exists rooms_published_at_idx on rooms(published_at desc) where published is true;

create table if not exists notification_reads (
  user_id uuid not null references profiles(id) on delete cascade,
  room_id uuid not null references rooms(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, room_id)
);

alter table notification_reads enable row level security;

drop policy if exists "read own notification_reads" on notification_reads;
create policy "read own notification_reads" on notification_reads for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "insert own notification_reads" on notification_reads;
create policy "insert own notification_reads" on notification_reads for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "update own notification_reads" on notification_reads;
create policy "update own notification_reads" on notification_reads for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "delete own notification_reads" on notification_reads;
create policy "delete own notification_reads" on notification_reads for delete to authenticated
  using (user_id = auth.uid());

revoke all on notification_reads from public, anon, authenticated;
grant select, insert, update, delete on notification_reads to authenticated;
