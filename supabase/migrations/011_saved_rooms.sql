-- AgriQuest Phase 13: "Save room" (bookmarks), like TryHackMe. Each learner sees and edits only their own saved rooms.
create table if not exists saved_rooms(
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  room_id uuid not null references rooms on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, room_id));
create index if not exists saved_rooms_user_idx on saved_rooms(user_id, created_at desc);
alter table saved_rooms enable row level security;
create policy "own saved select" on saved_rooms for select using (user_id = auth.uid());
create policy "own saved insert" on saved_rooms for insert with check (user_id = auth.uid());
create policy "own saved delete" on saved_rooms for delete using (user_id = auth.uid());
grant select, insert, delete on saved_rooms to authenticated;
