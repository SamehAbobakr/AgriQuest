-- 080: Room feedback survey (free text) shown after a learner completes a room.
--  * room_feedback: one row per (learner, room) with liked / disliked / suggestions.
--  * submit_room_feedback(p_room, p_liked, p_disliked, p_suggestions): the only write path,
--    allowed for the signed-in learner after completing the room. Idempotent (upsert/update).
-- @production-content (messages for Admins/learners are Arabic; safe to run more than once)

create table if not exists room_feedback (
  user_id uuid not null references profiles(id) on delete cascade,
  room_id uuid not null references rooms(id) on delete cascade,
  liked text not null default '',
  disliked text not null default '',
  suggestions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, room_id)
);
create index if not exists room_feedback_room_idx on room_feedback(room_id);

alter table room_feedback enable row level security;

drop policy if exists "read own room feedback" on room_feedback;
create policy "read own room feedback" on room_feedback for select to authenticated
  using (user_id = auth.uid() or is_admin());

-- Writes go only through submit_room_feedback().
revoke all on room_feedback from public, anon, authenticated;
grant select on room_feedback to authenticated;

create or replace function submit_room_feedback(
  p_room uuid,
  p_liked text,
  p_disliked text,
  p_suggestions text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  was boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  if not exists (select 1 from rooms where id = p_room and published) then raise exception 'room unavailable'; end if;
  if not exists (
    select 1 from room_joins where user_id = uid and room_id = p_room and completed_at is not null
  ) then raise exception 'room not completed'; end if;

  select exists (select 1 from room_feedback where user_id = uid and room_id = p_room) into was;
  insert into room_feedback(user_id, room_id, liked, disliked, suggestions)
  values (
    uid,
    p_room,
    left(btrim(coalesce(p_liked, '')), 2000),
    left(btrim(coalesce(p_disliked, '')), 2000),
    left(btrim(coalesce(p_suggestions, '')), 2000)
  )
  on conflict (user_id, room_id) do update
    set liked = excluded.liked,
        disliked = excluded.disliked,
        suggestions = excluded.suggestions,
        updated_at = now();

  return jsonb_build_object('saved', true, 'updated', was);
end $$;
revoke execute on function submit_room_feedback(uuid, text, text, text) from public, anon;
grant execute on function submit_room_feedback(uuid, text, text, text) to authenticated;
