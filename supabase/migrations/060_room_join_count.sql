-- عدد المنضمين لكل غرفة (يظهر في ترويسة الغرفة مثل TryHackMe).
-- security definer: صفوف room_joins محمية بـ RLS، فنعرض العدد فقط دون كشف هوية أحد.
create or replace function room_join_count(p_room uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from room_joins where room_id = p_room;
$$;
grant execute on function room_join_count(uuid) to anon, authenticated;
