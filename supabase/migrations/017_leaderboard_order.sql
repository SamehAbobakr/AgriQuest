-- ترتيب بدون تعادل (الأسبق للنقاط أولا) + عدد الغرف. آمن للتنفيذ أكثر من مرة.
create or replace function leaderboard(p_period text, p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); start_ts timestamptz; res jsonb;
begin
  if p_period not in ('weekly','monthly','overall') then raise exception 'bad period'; end if;
  start_ts := case p_period when 'weekly' then date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
                            when 'monthly' then date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
                            else '-infinity'::timestamptz end;
  with s_now as (select user_id, sum(points)::int s, max(created_at) last_at from score_ledger where created_at >= start_ts group by 1 having sum(points) > 0),
       s_prev as (select user_id, sum(points)::int s, max(created_at) last_at from score_ledger where created_at >= start_ts and created_at < now() - interval '1 day' group by 1 having sum(points) > 0),
       r_now as (select user_id, s, row_number() over (order by s desc, last_at, user_id) rk from s_now),
       r_prev as (select user_id, row_number() over (order by s desc, last_at, user_id) rk from s_prev),
       j as (select n.user_id, n.rk as rnk, n.s as pts, (p.rk - n.rk)::int as chg, pr.username, pr.avatar_url, pr.level, (select count(*) from room_joins rj where rj.user_id = n.user_id) as rooms
             from r_now n left join r_prev p using (user_id) join profiles pr on pr.id = n.user_id)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(o order by o.rnk, o.username) from (select * from j order by rnk, username limit least(greatest(p_limit,1),100)) o), '[]'::jsonb),
    'me', (select to_jsonb(j) from j where user_id = uid)) into res;
  return res;
end $$;
