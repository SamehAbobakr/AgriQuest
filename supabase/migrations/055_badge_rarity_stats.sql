-- نسبة المتعلمين الذين حصلوا على كل شارة (تظهر في صفحة الشارات: «نادرة: 4%»).
create or replace function badge_rarity_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'slug', b.slug,
      'pct', round(100.0 * coalesce(c.n, 0) / greatest(t.n, 1), 1)) order by b.position), '[]'::jsonb)
  from badges b
  cross join (select count(*) as n from profiles) t
  left join (select badge_id, count(*) as n from user_badges group by badge_id) c on c.badge_id = b.id
  where b.active
$$;
revoke execute on function badge_rarity_stats() from public;
grant execute on function badge_rarity_stats() to anon, authenticated;
