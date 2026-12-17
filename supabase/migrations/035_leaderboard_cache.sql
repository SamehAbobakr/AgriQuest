-- 035: Cached leaderboard (performance).
-- The original leaderboard() aggregated the whole score_ledger on every call (three times per page load
-- when users switch tabs, and again from the dashboard). At scale that is a full scan + window sort per request.
--
-- Design:
--   * leaderboard_cache keeps the fully ranked rows for weekly / monthly / overall (all ranked users, not just top 100).
--   * refresh_leaderboard_cache() recomputes all three periods in one transaction under an advisory lock.
--   * leaderboard() serves rows + "me" from the cache; when the snapshot is older than 30 seconds one caller
--     refreshes it (pg_try_advisory_xact_lock, so concurrent callers keep reading the previous snapshot instead
--     of piling up) and everybody else keeps reading the last good snapshot.
--   * Ranking, tie-break, 24h change, room count, output JSON shape, p_limit clamp and grants are unchanged.
--   * Cache tables have RLS enabled, no policies and no grants to anon/authenticated: only the SECURITY DEFINER
--     functions touch them. refresh_leaderboard_cache() is callable by service_role/postgres only.
--
-- Safe to run more than once. Run after 034.

create table if not exists leaderboard_cache (
  period text not null check (period in ('weekly', 'monthly', 'overall')),
  user_id uuid not null,
  rnk int not null,
  pts int not null,
  chg int,
  username text not null,
  avatar_url text,
  level int not null,
  rooms int not null,
  primary key (period, user_id)
);

-- Serves `where period = ? order by rnk, username limit ?`.
create index if not exists leaderboard_cache_period_rank_idx
  on leaderboard_cache(period, rnk, username);

create table if not exists leaderboard_cache_meta (
  period text primary key check (period in ('weekly', 'monthly', 'overall')),
  refreshed_at timestamptz not null default now()
);

alter table leaderboard_cache enable row level security;
alter table leaderboard_cache_meta enable row level security;

revoke all on table leaderboard_cache, leaderboard_cache_meta from public, anon, authenticated;

-- Internal helper: the exact pre-035 live calculation. Used only as a safety net if the cache has never been
-- populated (for example the very first concurrent requests racing with the initial refresh).
create or replace function _leaderboard_live(p_period text, p_limit int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  start_ts timestamptz;
  res jsonb;
begin
  start_ts := case p_period
    when 'weekly' then date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
    when 'monthly' then date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
    else '-infinity'::timestamptz end;
  with s_now as (
         select user_id, sum(points)::int s, max(created_at) last_at
         from score_ledger where created_at >= start_ts group by 1 having sum(points) > 0),
       s_prev as (
         select user_id, sum(points)::int s, max(created_at) last_at
         from score_ledger where created_at >= start_ts and created_at < now() - interval '1 day'
         group by 1 having sum(points) > 0),
       r_now as (select user_id, s, row_number() over (order by s desc, last_at, user_id) rk from s_now),
       r_prev as (select user_id, row_number() over (order by s desc, last_at, user_id) rk from s_prev),
       j as (
         select n.user_id, n.rk as rnk, n.s as pts, (p.rk - n.rk)::int as chg,
                pr.username, pr.avatar_url, pr.level,
                (select count(*) from room_joins rj where rj.user_id = n.user_id) as rooms
         from r_now n
         left join r_prev p using (user_id)
         join profiles pr on pr.id = n.user_id)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(o order by o.rnk, o.username)
                      from (select * from j order by rnk, username limit p_limit) o), '[]'::jsonb),
    'me', (select to_jsonb(j) from j where user_id = uid)) into res;
  return res;
end $$;

revoke execute on function _leaderboard_live(text, int) from public, anon, authenticated;

-- Recompute all three cached leaderboards. Only one session can run it at a time; concurrent callers get
-- {refreshed:false, reason:"busy"} immediately. The refresh is a diff: only rows whose values changed are
-- updated and only rows that dropped out of the ranking are deleted, so a quiet refresh writes almost nothing
-- (no truncate, no table rewrite, and MVCC keeps the previous snapshot readable by concurrent requests).
create or replace function refresh_leaderboard_cache()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_now timestamptz := now();
  v_period text;
  v_start timestamptz;
  v_rows int;
  v_upserted int;
  v_deleted int;
  v_total int := 0;
  v_changed int := 0;
begin
  -- Application-wide advisory lock key; released automatically at transaction end.
  if not pg_try_advisory_xact_lock(7420035001::bigint) then
    return jsonb_build_object('refreshed', false, 'reason', 'busy');
  end if;

  foreach v_period in array array['weekly', 'monthly', 'overall'] loop
    v_start := case v_period
      when 'weekly' then date_trunc('week', v_now at time zone 'UTC') at time zone 'UTC'
      when 'monthly' then date_trunc('month', v_now at time zone 'UTC') at time zone 'UTC'
      else '-infinity'::timestamptz end;

    with s_now as (
           select user_id, sum(points)::int s, max(created_at) last_at
           from score_ledger where created_at >= v_start group by 1 having sum(points) > 0),
         s_prev as (
           select user_id, sum(points)::int s, max(created_at) last_at
           from score_ledger where created_at >= v_start and created_at < v_now - interval '1 day'
           group by 1 having sum(points) > 0),
         r_now as (select user_id, s, last_at, row_number() over (order by s desc, last_at, user_id) rk from s_now),
         r_prev as (select user_id, row_number() over (order by s desc, last_at, user_id) rk from s_prev),
         room_counts as (select user_id, count(*)::int rooms from room_joins group by user_id),
         new_rows as (
           select n.user_id, n.rk::int as rnk, n.s as pts, (p.rk - n.rk)::int as chg,
                  pr.username, pr.avatar_url, pr.level, coalesce(rc.rooms, 0) as rooms
           from r_now n
           left join r_prev p using (user_id)
           join profiles pr on pr.id = n.user_id
           left join room_counts rc on rc.user_id = n.user_id
         ),
         up as (
           insert into leaderboard_cache(period, user_id, rnk, pts, chg, username, avatar_url, level, rooms)
           select v_period, user_id, rnk, pts, chg, username, avatar_url, level, rooms from new_rows
           on conflict (period, user_id) do update
             set rnk = excluded.rnk, pts = excluded.pts, chg = excluded.chg,
                 username = excluded.username, avatar_url = excluded.avatar_url,
                 level = excluded.level, rooms = excluded.rooms
             where (leaderboard_cache.rnk, leaderboard_cache.pts, leaderboard_cache.chg,
                    leaderboard_cache.username, leaderboard_cache.avatar_url,
                    leaderboard_cache.level, leaderboard_cache.rooms)
                   is distinct from
                   (excluded.rnk, excluded.pts, excluded.chg,
                    excluded.username, excluded.avatar_url,
                    excluded.level, excluded.rooms)
           returning 1
         ),
         del as (
           delete from leaderboard_cache c
           where c.period = v_period
             and not exists (select 1 from new_rows n where n.user_id = c.user_id)
           returning 1
         )
    select (select count(*) from new_rows), (select count(*) from up), (select count(*) from del)
      into v_rows, v_upserted, v_deleted;

    v_total := v_total + v_rows;
    v_changed := v_changed + v_upserted + v_deleted;

    insert into leaderboard_cache_meta(period, refreshed_at) values (v_period, v_now)
    on conflict (period) do update set refreshed_at = excluded.refreshed_at;
  end loop;

  return jsonb_build_object('refreshed', true, 'rows', v_total, 'changed', v_changed, 'refreshed_at', v_now);
end $$;

revoke execute on function refresh_leaderboard_cache() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function refresh_leaderboard_cache() to service_role;
  end if;
end $$;

-- Public RPC: same contract as migration 017, served from the cache.
create or replace function leaderboard(p_period text, p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_limit int := least(greatest(p_limit, 1), 100);
  v_fresh timestamptz;
  res jsonb;
begin
  if p_period not in ('weekly', 'monthly', 'overall') then raise exception 'bad period'; end if;

  select refreshed_at into v_fresh from leaderboard_cache_meta where period = p_period;
  if v_fresh is null or v_fresh < now() - interval '30 seconds' then
    -- One caller refreshes (advisory lock); if another caller already holds the lock we simply keep
    -- serving the previous snapshot, which is bounded by the 30s TTL plus one refresh duration.
    perform refresh_leaderboard_cache();
    select refreshed_at into v_fresh from leaderboard_cache_meta where period = p_period;
  end if;

  -- Cache has never been populated (or refresh failed before first snapshot): safe live fallback.
  if v_fresh is null then
    return _leaderboard_live(p_period, v_limit);
  end if;

  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', c.user_id, 'rnk', c.rnk, 'pts', c.pts, 'chg', c.chg,
               'username', c.username, 'avatar_url', c.avatar_url,
               'level', c.level, 'rooms', c.rooms)
             order by c.rnk, c.username)
      from (
        select user_id, rnk, pts, chg, username, avatar_url, level, rooms
        from leaderboard_cache
        where period = p_period
        order by rnk, username
        limit v_limit
      ) c), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
               'user_id', c.user_id, 'rnk', c.rnk, 'pts', c.pts, 'chg', c.chg,
               'username', c.username, 'avatar_url', c.avatar_url,
               'level', c.level, 'rooms', c.rooms)
      from leaderboard_cache c
      where c.period = p_period and c.user_id = uid)
  ) into res;
  return res;
end $$;

revoke execute on function leaderboard(text, int) from public, anon;
grant execute on function leaderboard(text, int) to anon, authenticated;

-- Populate immediately so the first request after deployment is already a cache hit.
select refresh_leaderboard_cache();
