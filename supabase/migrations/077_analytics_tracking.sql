-- 077: نظام تتبع التسويق والمستخدمين المسجلين (First-party Analytics + Attribution).
-- آمن للإعادة (idempotent)، لا يغيّر أي بيانات أو تقدم موجود.
-- يحفظ الأحداث مع مصدر الحملة (UTM) ويمنع التلاعب بـ user_id أو قراءة البيانات من غير المشرفين.

create table if not exists analytics_events (
  id bigint generated always as identity primary key,
  event_name text not null check (
    event_name in (
      'page_view','sign_up','login','logout','room_join',
      'room_complete','lab_complete','certificate_issue','custom'
    )
  ),
  user_id uuid references profiles(id) on delete set null,
  visitor_id text not null check (length(visitor_id) between 6 and 80),
  session_id text,
  path text,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  device text check (device is null or device in ('mobile','tablet','desktop')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists analytics_events_created_idx on analytics_events (created_at desc);
create index if not exists analytics_events_name_created_idx on analytics_events (event_name, created_at desc);
create index if not exists analytics_events_user_created_idx on analytics_events (user_id, created_at desc) where user_id is not null;
create index if not exists analytics_events_visitor_idx on analytics_events (visitor_id, created_at desc);
create index if not exists analytics_events_source_idx on analytics_events (utm_source) where utm_source is not null;

-- RLS مغلق تمامًا: لا يمكن لأي زائر أو مستخدم عادي قراءة أو تعديل الجدول مباشرة.
alter table analytics_events enable row level security;
drop policy if exists admin_read_analytics on analytics_events;
create policy admin_read_analytics on analytics_events for select to authenticated using (is_admin());
revoke all on analytics_events from public, anon, authenticated;
grant select on analytics_events to authenticated;

-- دالة تسجيل حدث (متاحة للزوار وللمسجلين). user_id يُستمد من auth.uid() فقط لمنع الانتحال.
create or replace function track_event(
  p_event_name text,
  p_visitor_id text,
  p_session_id text default null,
  p_path text default null,
  p_referrer text default null,
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null,
  p_utm_content text default null,
  p_utm_term text default null,
  p_device text default null,
  p_meta jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_ev text := lower(trim(coalesce(p_event_name, '')));
  v_vid text := left(trim(coalesce(p_visitor_id, '')), 80);
  v_dev text := lower(trim(coalesce(p_device, '')));
  v_recent int;
begin
  if v_ev not in (
    'page_view','sign_up','login','logout','room_join',
    'room_complete','lab_complete','certificate_issue','custom'
  ) then
    return;
  end if;
  if length(v_vid) < 6 then
    return;
  end if;
  if v_dev not in ('mobile','tablet','desktop') then
    v_dev := null;
  end if;

  -- حماية بسيطة ضد الإغراق (أكثر من 120 حدث لنفس الزائر خلال دقيقة يتم تجاهله بصمت)
  select count(*) into v_recent
  from analytics_events
  where visitor_id = v_vid and created_at > now() - interval '1 minute';
  if v_recent >= 120 then
    return;
  end if;

  -- ضمان وجود profile قبل ربط FK في حال استُدعيت الدالة فور إنشاء الحساب قبل الـ trigger
  if v_uid is not null and not exists (select 1 from profiles where id = v_uid) then
    v_uid := null;
  end if;

  insert into analytics_events (
    event_name, user_id, visitor_id, session_id, path, referrer,
    utm_source, utm_medium, utm_campaign, utm_content, utm_term, device, meta
  ) values (
    v_ev,
    v_uid,
    v_vid,
    nullif(left(trim(coalesce(p_session_id, '')), 80), ''),
    nullif(left(trim(coalesce(p_path, '')), 260), ''),
    nullif(left(trim(coalesce(p_referrer, '')), 260), ''),
    nullif(left(trim(coalesce(p_utm_source, '')), 120), ''),
    nullif(left(trim(coalesce(p_utm_medium, '')), 120), ''),
    nullif(left(trim(coalesce(p_utm_campaign, '')), 160), ''),
    nullif(left(trim(coalesce(p_utm_content, '')), 160), ''),
    nullif(left(trim(coalesce(p_utm_term, '')), 160), ''),
    v_dev,
    case when jsonb_typeof(coalesce(p_meta, '{}'::jsonb)) = 'object'
         then left(coalesce(p_meta, '{}'::jsonb)::text, 1024)::jsonb
         else '{}'::jsonb end
  );
end $$;

revoke execute on function track_event(text,text,text,text,text,text,text,text,text,text,text,jsonb) from public;
grant execute on function track_event(text,text,text,text,text,text,text,text,text,text,text,jsonb) to anon, authenticated;

-- دالة تقرير التحليلات للمشرف فقط
create or replace function analytics_report(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_totals jsonb;
  v_daily jsonb;
  v_sources jsonb;
  v_campaigns jsonb;
  v_devices jsonb;
  v_top_pages jsonb;
  v_recent jsonb;
begin
  if not is_admin() then
    raise exception 'forbidden';
  end if;

  select jsonb_build_object(
    'visitors', count(distinct visitor_id),
    'signed_in_users', count(distinct user_id) filter (where user_id is not null),
    'total_profiles', (select count(*) from profiles),
    'page_views', count(*) filter (where event_name = 'page_view'),
    'sign_ups', count(*) filter (where event_name = 'sign_up'),
    'logins', count(*) filter (where event_name = 'login'),
    'room_joins', count(*) filter (where event_name = 'room_join'),
    'room_completes', count(*) filter (where event_name = 'room_complete'),
    'lab_completes', count(*) filter (where event_name = 'lab_complete'),
    'certificates', count(*) filter (where event_name = 'certificate_issue')
  )
  into v_totals
  from analytics_events
  where created_at >= v_since;

  select coalesce(jsonb_agg(row_to_json(d) order by d.day), '[]'::jsonb)
  into v_daily
  from (
    select
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day,
      count(distinct visitor_id) as visitors,
      count(*) filter (where event_name = 'page_view') as page_views,
      count(*) filter (where event_name = 'sign_up') as sign_ups,
      count(*) filter (where event_name = 'room_join') as room_joins
    from analytics_events
    where created_at >= v_since
    group by 1
  ) d;

  select coalesce(jsonb_agg(row_to_json(s) order by s.visitors desc), '[]'::jsonb)
  into v_sources
  from (
    select
      coalesce(nullif(utm_source, ''), nullif(referrer, ''), 'مباشر (Direct)') as source,
      count(distinct visitor_id) as visitors,
      count(*) filter (where event_name = 'sign_up') as sign_ups,
      count(*) filter (where event_name = 'room_join') as room_joins
    from analytics_events
    where created_at >= v_since
    group by 1
    order by visitors desc
    limit 12
  ) s;

  select coalesce(jsonb_agg(row_to_json(c) order by c.visitors desc), '[]'::jsonb)
  into v_campaigns
  from (
    select
      utm_campaign as campaign,
      coalesce(nullif(utm_source, ''), 'غير محدد') as source,
      coalesce(nullif(utm_medium, ''), '—') as medium,
      count(distinct visitor_id) as visitors,
      count(*) filter (where event_name = 'sign_up') as sign_ups,
      count(*) filter (where event_name = 'room_complete') as room_completes
    from analytics_events
    where created_at >= v_since and nullif(utm_campaign, '') is not null
    group by 1, 2, 3
    order by visitors desc
    limit 12
  ) c;

  select coalesce(jsonb_agg(row_to_json(dv) order by dv.visitors desc), '[]'::jsonb)
  into v_devices
  from (
    select
      coalesce(device, 'unknown') as device,
      count(distinct visitor_id) as visitors
    from analytics_events
    where created_at >= v_since
    group by 1
  ) dv;

  select coalesce(jsonb_agg(row_to_json(tp) order by tp.views desc), '[]'::jsonb)
  into v_top_pages
  from (
    select
      path,
      count(*) as views,
      count(distinct visitor_id) as visitors
    from analytics_events
    where created_at >= v_since and event_name = 'page_view' and nullif(path, '') is not null
    group by 1
    order by views desc
    limit 10
  ) tp;

  select coalesce(jsonb_agg(row_to_json(rc) order by rc.created_at desc), '[]'::jsonb)
  into v_recent
  from (
    select
      e.id,
      e.event_name,
      e.path,
      e.utm_source,
      e.utm_campaign,
      e.device,
      e.meta,
      e.created_at,
      p.username,
      p.full_name
    from analytics_events e
    left join profiles p on p.id = e.user_id
    where e.created_at >= v_since
    order by e.created_at desc
    limit 40
  ) rc;

  return jsonb_build_object(
    'days', v_days,
    'totals', coalesce(v_totals, '{}'::jsonb),
    'daily', v_daily,
    'sources', v_sources,
    'campaigns', v_campaigns,
    'devices', v_devices,
    'top_pages', v_top_pages,
    'recent', v_recent
  );
end $$;

revoke execute on function analytics_report(int) from public, anon;
grant execute on function analytics_report(int) to authenticated;
