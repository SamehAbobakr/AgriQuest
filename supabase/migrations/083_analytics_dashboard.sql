-- 083: Comprehensive admin analytics dashboard.
-- Adds server-side aggregate RPCs only. No new tables, no raw user exports.
-- Every metric is computed from existing platform tables and first-party analytics events.
-- All functions are security definer, admin-only (has_admin_permission('analytics.view')),
-- and return aggregates/limited rows -- never emails, passwords or tokens.
-- Safe to run more than once.

-- Targeted indexes for the period scans used by the dashboard (added only after
-- reviewing the queries below; existing indexes are left untouched).
create index if not exists attempts_created_idx on attempts (created_at) where correct is not null;
create index if not exists task_completions_completed_idx on task_completions (completed_at);
create index if not exists question_attempts_created_idx on question_attempts (created_at);
create index if not exists room_joins_completed_idx on room_joins (completed_at) where completed_at is not null;
create index if not exists activity_days_day_idx on activity_days (day);
create index if not exists score_ledger_created_idx on score_ledger (created_at);

-- ---------------------------------------------------------------------------
-- admin_analytics_report
--   p_start/p_end: inclusive UTC dates. Defaults to the last 30 days.
--   p_path/p_module/p_room: optional content scope.
--   p_task_kind: 'question' | 'flag' | 'lab' | null.
-- Returns one JSONB document. The previous period has the exact same length.
-- ---------------------------------------------------------------------------
create or replace function admin_analytics_report(
  p_start date default null,
  p_end date default null,
  p_path uuid default null,
  p_module uuid default null,
  p_room uuid default null,
  p_task_kind text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_start date := coalesce(p_start, current_date - 29);
  v_end date := coalesce(p_end, current_date);
  v_days int;
  v_prev_start date;
  v_prev_end date;
  v_start_ts timestamptz;
  v_end_excl_ts timestamptz;
  v_prev_start_ts timestamptz;
  v_prev_end_excl_ts timestamptz;
  v_scope_path uuid := p_path;
  v_scope_module uuid := p_module;
  v_scope_room uuid := p_room;
  v_kind text := nullif(lower(trim(coalesce(p_task_kind, ''))), '');
  v_active int;
  v_active_prev int;
  v_signups int;
  v_signups_prev int;
  v_attempts int;
  v_correct int;
  v_incorrect int;
  v_success numeric;
  v_avg_to_solve numeric;
  v_completed_rooms int;
  v_completed_paths int;
  v_kpis jsonb;
  v_users jsonb;
  v_learning jsonb;
  v_tasks jsonb;
  v_content jsonb;
  v_engagement jsonb;
  v_insights jsonb := '[]'::jsonb;
  v_tables jsonb;
begin
  if not has_admin_permission('analytics.view') then
    raise exception 'forbidden';
  end if;

  if v_start > v_end then
    raise exception 'invalid_range';
  end if;
  v_days := (v_end - v_start + 1);
  if v_days > 366 then
    raise exception 'period_too_large';
  end if;

  v_prev_start := v_start - v_days;
  v_prev_end := v_start - 1;
  v_start_ts := (v_start::timestamp at time zone 'UTC');
  v_end_excl_ts := ((v_end + 1)::timestamp at time zone 'UTC');
  v_prev_start_ts := (v_prev_start::timestamp at time zone 'UTC');
  v_prev_end_excl_ts := (v_start::timestamp at time zone 'UTC');

  drop table if exists pg_temp.tmp_analytics_rooms;
  drop table if exists pg_temp.tmp_analytics_tasks;
  drop table if exists pg_temp.tmp_analytics_paths;
  drop table if exists pg_temp.tmp_analytics_modules;
  drop table if exists pg_temp.tmp_analytics_activity;

  create temp table tmp_analytics_rooms as
  select r.id
  from rooms r
  where (v_scope_room is null or r.id = v_scope_room)
    and (v_scope_module is null or r.module_id = v_scope_module)
    and (v_scope_path is null or exists (
      select 1 from path_room_links l
      where l.path_id = v_scope_path and l.room_id = r.id
    ));

  create temp table tmp_analytics_tasks as
  select t.id, t.room_id, t.title, t.kind, t.lab_type, r.difficulty, t.points
  from tasks t
  join rooms r on r.id = t.room_id
  where exists (select 1 from tmp_analytics_rooms sr where sr.id = t.room_id)
    and (
      v_kind is null
      or (v_kind = 'lab' and t.lab_type is not null)
      or (v_kind in ('question', 'flag') and t.kind = v_kind)
    );

  create temp table tmp_analytics_paths as
  select distinct l.path_id
  from path_room_links l
  where l.room_id in (select id from tmp_analytics_rooms);

  create temp table tmp_analytics_path_rooms as
  select l.path_id, l.room_id
  from path_room_links l
  where l.room_id in (select id from tmp_analytics_rooms);

  create temp table tmp_analytics_modules as
  select distinct r.module_id
  from rooms r
  where r.module_id is not null
    and r.id in (select id from tmp_analytics_rooms);

  create temp table tmp_analytics_activity as
  select a.user_id, a.created_at as at, 'attempt'::text as source
  from attempts a
  where a.created_at >= v_prev_start_ts and a.created_at < v_end_excl_ts
  union all
  select qc.user_id, qc.completed_at, 'question_completion'
  from question_completions qc
  where qc.completed_at >= v_prev_start_ts and qc.completed_at < v_end_excl_ts
  union all
  select qa.user_id, qa.created_at, 'question_attempt'
  from question_attempts qa
  where qa.created_at >= v_prev_start_ts and qa.created_at < v_end_excl_ts
  union all
  select tc.user_id, tc.completed_at, 'task_completion'
  from task_completions tc
  where tc.completed_at >= v_prev_start_ts and tc.completed_at < v_end_excl_ts
  union all
  select rj.user_id, rj.joined_at, 'room_join'
  from room_joins rj
  where rj.joined_at >= v_prev_start_ts and rj.joined_at < v_end_excl_ts
  union all
  select rj.user_id, rj.completed_at, 'room_completion'
  from room_joins rj
  where rj.completed_at >= v_prev_start_ts and rj.completed_at < v_end_excl_ts
  union all
  select c.user_id, c.issued_at, 'certificate'
  from certificates c
  where c.issued_at >= v_prev_start_ts and c.issued_at < v_end_excl_ts
  union all
  select e.user_id, e.created_at, 'event'
  from analytics_events e
  where e.user_id is not null
    and e.created_at >= v_prev_start_ts and e.created_at < v_end_excl_ts;

  select count(distinct a.user_id) into v_active
  from tmp_analytics_activity a
  where a.at >= v_start_ts and a.at < v_end_excl_ts;

  select count(distinct a.user_id) into v_active_prev
  from tmp_analytics_activity a
  where a.at >= v_prev_start_ts and a.at < v_start_ts;

  select count(*) into v_signups
  from profiles p
  where p.created_at >= v_start_ts and p.created_at < v_end_excl_ts;

  select count(*) into v_signups_prev
  from profiles p
  where p.created_at >= v_prev_start_ts and p.created_at < v_start_ts;

  select count(*) into v_attempts
  from attempts a
  where a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
    and exists (select 1 from tmp_analytics_tasks st where st.id = a.task_id);

  select count(*) into v_correct
  from attempts a
  where a.correct
    and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
    and exists (select 1 from tmp_analytics_tasks st where st.id = a.task_id);

  select count(*) into v_incorrect
  from attempts a
  where not a.correct
    and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
    and exists (select 1 from tmp_analytics_tasks st where st.id = a.task_id);

  v_success := case when v_attempts > 0 then round(v_correct::numeric / v_attempts, 4) else 0 end;

  select count(*) into v_completed_rooms
  from room_joins rj
  where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
    and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id);

  select count(*) into v_completed_paths
  from certificates c
  where c.issued_at >= v_start_ts and c.issued_at < v_end_excl_ts
    and exists (
      select 1 from tmp_analytics_rooms sr
      join path_room_links l on l.room_id = sr.id
      where l.path_id = c.path_id
    );

  select avg(n) into v_avg_to_solve
  from (
    select f.user_id, f.task_id, f.rn as n
    from (
      select a.user_id, a.task_id, a.correct, a.created_at,
        row_number() over (partition by a.user_id, a.task_id order by a.created_at) as rn,
        min(a.created_at) filter (where a.correct) over (partition by a.user_id, a.task_id) as first_ok
      from attempts a
      where a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        and exists (select 1 from tmp_analytics_tasks st where st.id = a.task_id)
    ) f
    where f.correct and f.created_at = f.first_ok
  ) x;

  -- ---------------------------------------------------------------------------
  -- KPIs
  -- ---------------------------------------------------------------------------
  select jsonb_build_object(
    'total_registered', jsonb_build_object(
      'value', (select count(*) from profiles),
      'previous', (select count(*) from profiles where created_at < v_start_ts),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select p.created_at::date as day, count(*)::int as value
          from profiles p
          where p.created_at >= v_start_ts and p.created_at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'إجمالي الملفات الشخصية في profiles (كل الحسابات حتى تاريخ التقرير).'
    ),
    'active_today', jsonb_build_object(
      'value', v_active,
      'previous', v_active_prev,
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select (a.at at time zone 'UTC')::date as day, count(distinct a.user_id)::int as value
          from tmp_analytics_activity a
          where a.at >= v_start_ts and a.at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'مستخدمون مسجّلون لديهم على الأقل إشارة نشاط واحدة خلال آخر 24 ساعة (محاولة/إجابة/انضمام/إكمال/شهادة/حدث تحليلي مرتبط بهم).'
    ),
    'active_7', jsonb_build_object(
      'value', (select count(distinct a.user_id) from tmp_analytics_activity a where a.at >= v_start_ts and a.at < v_end_excl_ts),
      'previous', (select count(distinct a.user_id) from tmp_analytics_activity a where a.at >= v_prev_start_ts and a.at < v_start_ts),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select (a.at at time zone 'UTC')::date as day, count(distinct a.user_id)::int as value
          from tmp_analytics_activity a
          where a.at >= v_start_ts and a.at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'مستخدمون فريدون لديهم نشاط خلال الفترة المختارة (آخر 7 أيام بالافتراضي).'
    ),
    'active_30', jsonb_build_object(
      'value', (select count(distinct a.user_id) from tmp_analytics_activity a where a.at >= v_start_ts and a.at < v_end_excl_ts),
      'previous', (select count(distinct a.user_id) from tmp_analytics_activity a where a.at >= v_prev_start_ts and a.at < v_start_ts),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select (a.at at time zone 'UTC')::date as day, count(distinct a.user_id)::int as value
          from tmp_analytics_activity a
          where a.at >= v_start_ts and a.at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'مستخدمون فريدون لديهم نشاط خلال الفترة المختارة (آخر 30 يوما بالافتراضي).'
    ),
    'new_users', jsonb_build_object(
      'value', v_signups,
      'previous', v_signups_prev,
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select p.created_at::date as day, count(*)::int as value
          from profiles p
          where p.created_at >= v_start_ts and p.created_at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'حسابات جديدة عبر created_at في profiles. مصدر الحقيقة هو Supabase Auth، لا أحداث التسجيل.'
    ),
    'total_paths', jsonb_build_object(
      'value', (select count(*) from paths),
      'previous', null,
      'series', '[]'::jsonb,
      'available', false,
      'note', 'لا يوجد عمود created_at في جدول paths، لذلك لا يمكن مقارنة إجمالي المسارات زمنياً دون تخمين.',
      'definition', 'إجمالي صفوف paths (منشورة أو غير منشورة).'
    ),
    'published_rooms', jsonb_build_object(
      'value', (select count(*) from rooms where published),
      'previous', (select count(*) from rooms where published and created_at < v_start_ts),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select r.created_at::date as day, count(*)::int as value
          from rooms r
          where r.published and r.created_at >= v_start_ts and r.created_at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'غرف rooms بعمود published = true.'
    ),
    'total_tasks', jsonb_build_object(
      'value', (select count(*) from tasks),
      'previous', null,
      'series', '[]'::jsonb,
      'available', false,
      'note', 'لا يوجد عمود created_at في جدول tasks، لذلك لا تتوفر سلسلة زمنية أو مقارنة سابقة.',
      'definition', 'إجمالي صفوف tasks (بما فيها مهام المختبرات).'
    ),
    'attempts', jsonb_build_object(
      'value', v_attempts,
      'previous', (select count(*) from attempts a
        where a.created_at >= v_prev_start_ts and a.created_at < v_start_ts
        and exists (select 1 from tmp_analytics_tasks st where st.id = a.task_id)),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select a.created_at::date as day, count(*)::int as value
          from attempts a
          where a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
            and exists (select 1 from tmp_analytics_tasks st where st.id = a.task_id)
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'محاولات الإجابات الرئيسية المسجّلة في attempts داخل نطاق المحتوى المفلتر.'
    ),
    'completions', jsonb_build_object(
      'value', v_completed_rooms + v_completed_paths,
      'previous', (select count(*) from room_joins rj
        where rj.completed_at >= v_prev_start_ts and rj.completed_at < v_start_ts
        and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id))
        + (select count(*) from certificates c
        where c.issued_at >= v_prev_start_ts and c.issued_at < v_start_ts
        and exists (select 1 from tmp_analytics_rooms sr join path_room_links l on l.room_id = sr.id where l.path_id = c.path_id)),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select d.day, count(*)::int as value
          from (
            select rj.completed_at::date as day
            from room_joins rj
            where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
              and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id)
            union all
            select c.issued_at::date
            from certificates c
            where c.issued_at >= v_start_ts and c.issued_at < v_end_excl_ts
              and exists (select 1 from tmp_analytics_rooms sr join path_room_links l on l.room_id = sr.id where l.path_id = c.path_id)
          ) d
          group by 1
        ) d
      ), '[]'::jsonb),
      'definition', 'إكمالات الغرف (room_joins.completed_at) + شهادات المسارات المصدرة في الفترة.'
    )
  ) into v_kpis;

  -- ---------------------------------------------------------------------------
  -- User analytics
  -- ---------------------------------------------------------------------------
  select jsonb_build_object(
    'signups', jsonb_build_object(
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.day, 'value', d.value) order by d.day)
        from (
          select p.created_at::date as day, count(*)::int as value
          from profiles p
          where p.created_at >= v_start_ts and p.created_at < v_end_excl_ts
          group by 1
        ) d
      ), '[]'::jsonb)
    ),
    'activeInactive', jsonb_build_object(
      'active', v_active,
      'inactive', (select count(*) from profiles p
        where p.created_at < v_start_ts
          and not exists (select 1 from tmp_analytics_activity a where a.user_id = p.id and a.at >= v_start_ts and a.at < v_end_excl_ts)),
      'new', v_signups,
      'returning', (select count(distinct a.user_id) from tmp_analytics_activity a
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        and exists (select 1 from tmp_analytics_activity b where b.user_id = a.user_id and b.at >= v_prev_start_ts and b.at < v_start_ts)),
      'returnRate', case
        when v_active > 0 then round((
          select count(distinct a.user_id) from tmp_analytics_activity a
          where a.at >= v_start_ts and a.at < v_end_excl_ts
          and exists (select 1 from tmp_analytics_activity b where b.user_id = a.user_id and b.at >= v_prev_start_ts and b.at < v_start_ts)
        )::numeric / v_active, 4)
        else 0 end
    ),
    'started', (select count(distinct a.user_id) from tmp_analytics_activity a
      where a.at >= v_start_ts and a.at < v_end_excl_ts
      and a.source in ('room_join','room_completion','task_completion','question_completion','attempt','question_attempt')),
    'completedFirst', (select count(distinct rj.user_id) from room_joins rj
      where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      and rj.completed_at = (select min(rj2.completed_at) from room_joins rj2 where rj2.user_id = rj.user_id and rj2.completed_at is not null)),
    'byPath', coalesce((
      select jsonb_agg(x.obj order by x.users desc, x.name)
      from (
        select jsonb_build_object(
          'pathId', p.id, 'name', p.name_ar, 'slug', p.slug,
          'users', count(distinct a.user_id)
        ) as obj,
        count(distinct a.user_id)::int as users,
        p.name_ar as name
        from tmp_analytics_activity a
        join room_joins rj on rj.user_id = a.user_id and rj.joined_at = a.at and a.source = 'room_join'
        join tmp_analytics_rooms sr on sr.id = rj.room_id
        join path_room_links l on l.room_id = sr.id
        join paths p on p.id = l.path_id
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        group by p.id, p.name_ar, p.slug
      ) x
    ), '[]'::jsonb),
    'topUsers', coalesce((
      select jsonb_agg(u.obj order by u.activity desc, u.xp desc)
      from (
        select jsonb_build_object(
          'username', pr.username,
          'level', pr.level,
          'xp', pr.xp,
          'joins', jc.n,
          'completions', cc.n,
          'attempts', ac.n,
          'activity', act.n
        ) as obj,
        act.n as activity,
        pr.xp
        from (
          select a.user_id,
            count(*) filter (where a.source in ('room_join','room_completion')) as joins,
            count(*) filter (where a.source in ('task_completion','question_completion')) as completions,
            count(*) filter (where a.source in ('attempt','question_attempt')) as attempts,
            count(*) as n
          from tmp_analytics_activity a
          where a.at >= v_start_ts and a.at < v_end_excl_ts
          group by a.user_id
        ) act
        join profiles pr on pr.id = act.user_id
        left join lateral (select count(*) as n from room_joins rj where rj.user_id = act.user_id) jc on true
        left join lateral (select count(*) as n from task_completions tc where tc.user_id = act.user_id) cc on true
        left join lateral (select count(*) as n from attempts a where a.user_id = act.user_id) ac on true
        limit 20
      ) u
    ), '[]'::jsonb),
    'churned', coalesce((
      select jsonb_agg(c.obj order by c.last_at asc)
      from (
        select jsonb_build_object(
          'username', pr.username,
          'lastActivity', last_at.at,
          'joins', jc.n,
          'completions', cc.n
        ) as obj,
        last_at.at as last_at
        from (
          select p.id, max(a.at) as at
          from profiles p
          join tmp_analytics_activity a on a.user_id = p.id
          where p.created_at < v_start_ts
          group by p.id
        ) last_at
        join profiles pr on pr.id = last_at.id
        left join lateral (select count(*) as n from room_joins rj where rj.user_id = last_at.id) jc on true
        left join lateral (select count(*) as n from task_completions tc where tc.user_id = last_at.id) cc on true
        where last_at.at < v_start_ts
        limit 100
      ) c
    ), '[]'::jsonb),
    'retention', jsonb_build_object(
      'available', exists (select 1 from profiles where created_at >= v_prev_start_ts and created_at < v_end_excl_ts + interval '4 months'),
      'cohorts', coalesce((
        select jsonb_agg(r.obj order by r.month)
        from (
          select jsonb_build_object(
            'month', cohort.month,
            'size', cohort.size,
            'm0', cohort.m0,
            'm1', cohort.m1,
            'm2', cohort.m2,
            'm3', cohort.m3
          ) as obj,
          cohort.month
          from (
            select to_char(date_trunc('month', p.created_at at time zone 'UTC'), 'YYYY-MM') as month,
              count(*)::int as size,
              round(avg(case when a0.n > 0 then 1 else 0 end), 4) as m0,
              round(avg(case when a1.n > 0 then 1 else 0 end), 4) as m1,
              round(avg(case when a2.n > 0 then 1 else 0 end), 4) as m2,
              round(avg(case when a3.n > 0 then 1 else 0 end), 4) as m3
            from profiles p
            left join lateral (
              select count(*) as n from tmp_analytics_activity a
              where a.user_id = p.id
                and a.at >= date_trunc('month', p.created_at at time zone 'UTC')
                and a.at < date_trunc('month', p.created_at at time zone 'UTC') + interval '1 month'
            ) a0 on true
            left join lateral (
              select count(*) as n from tmp_analytics_activity a
              where a.user_id = p.id
                and a.at >= date_trunc('month', p.created_at at time zone 'UTC') + interval '1 month'
                and a.at < date_trunc('month', p.created_at at time zone 'UTC') + interval '2 months'
            ) a1 on true
            left join lateral (
              select count(*) as n from tmp_analytics_activity a
              where a.user_id = p.id
                and a.at >= date_trunc('month', p.created_at at time zone 'UTC') + interval '2 months'
                and a.at < date_trunc('month', p.created_at at time zone 'UTC') + interval '3 months'
            ) a2 on true
            left join lateral (
              select count(*) as n from tmp_analytics_activity a
              where a.user_id = p.id
                and a.at >= date_trunc('month', p.created_at at time zone 'UTC') + interval '3 months'
                and a.at < date_trunc('month', p.created_at at time zone 'UTC') + interval '4 months'
            ) a3 on true
            where p.created_at >= v_prev_start_ts and p.created_at < v_end_excl_ts + interval '4 months'
            group by 1
          ) cohort
        ) r
      ), '[]'::jsonb)
    ),
    'comparison', jsonb_build_object(
      'signups', v_signups,
      'signupsPrevious', v_signups_prev,
      'active', v_active,
      'activePrevious', v_active_prev
    )
  ) into v_users;

  -- ---------------------------------------------------------------------------
  -- Learning analytics
  -- ---------------------------------------------------------------------------
  with path_tasks as (
    select l.path_id, count(t.id)::int as tasks
    from path_room_links l
    join tmp_analytics_tasks t on t.room_id = l.room_id
    group by l.path_id
  ),
  path_entries as (
    select l.path_id,
      count(*)::int as entries,
      count(distinct rj.user_id) filter (
        where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      )::int as completed_users
    from room_joins rj
    join path_room_links l on l.room_id = rj.room_id
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
    group by l.path_id
  ),
  path_progress as (
    select l.path_id, rj.user_id,
      count(distinct tc.task_id)::numeric / nullif(pt.tasks, 0) as progress
    from room_joins rj
    join path_room_links l on l.room_id = rj.room_id
    join (
      select l2.path_id, count(*)::int as tasks
      from tmp_analytics_tasks st
      join path_room_links l2 on l2.room_id = st.room_id
      group by l2.path_id
    ) pt on pt.path_id = l.path_id
    left join task_completions tc
      on tc.user_id = rj.user_id
     and exists (
       select 1 from tmp_analytics_tasks st2
       join path_room_links l3 on l3.room_id = st2.room_id
       where l3.path_id = l.path_id and st2.id = tc.task_id
     )
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
    group by l.path_id, rj.user_id, pt.tasks
  ),
  path_times as (
    select l.path_id,
      avg(extract(epoch from (rj.completed_at - rj.joined_at)) / 60)::numeric as avg_minutes
    from room_joins rj
    join path_room_links l on l.room_id = rj.room_id
    where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      and rj.joined_at is not null
    group by l.path_id
  ),
  path_rows as (
    select p.id, p.name_ar, p.slug, p.published,
      coalesce(pt.tasks, 0) as tasks,
      coalesce(pe.entries, 0) as entered,
      coalesce(pe.completed_users, 0) as completed,
      case when coalesce(pe.entries, 0) > 0
        then round(coalesce(pe.completed_users, 0)::numeric / pe.entries, 4) else 0 end as completion,
      avgprog.avg_progress,
      ptimes.avg_minutes
    from paths p
    join tmp_analytics_paths sp on sp.path_id = p.id
    left join path_tasks pt on pt.path_id = p.id
    left join path_entries pe on pe.path_id = p.id
    left join (
      select path_id, avg(progress)::numeric as avg_progress
      from path_progress group by 1
    ) avgprog on avgprog.path_id = p.id
    left join path_times ptimes on ptimes.path_id = p.id
    where pt.tasks is not null or exists (select 1 from path_room_links l where l.path_id = p.id)
  ),
  module_tasks as (
    select r.module_id, count(t.id)::int as tasks
    from rooms r
    join tmp_analytics_tasks t on t.room_id = r.id
    group by r.module_id
  ),
  module_entries as (
    select r.module_id,
      count(*)::int as entries,
      count(distinct rj.user_id) filter (
        where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      )::int as completed_users
    from room_joins rj
    join rooms r on r.id = rj.room_id
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
    group by r.module_id
  ),
  module_rows as (
    select m.id, m.title, mp.path_id,
      coalesce(mt.tasks, 0) as tasks,
      coalesce(me.entries, 0) as entered,
      coalesce(me.completed_users, 0) as completed,
      case when coalesce(me.entries, 0) > 0
        then round(coalesce(me.completed_users, 0)::numeric / me.entries, 4) else 0 end as completion
    from modules m
    join tmp_analytics_modules sm on sm.module_id = m.id
    join (select module_id, (array_agg(path_id order by path_id))[1] as path_id from module_paths group by 1) mp on mp.module_id = m.id
    left join module_tasks mt on mt.module_id = m.id
    left join module_entries me on me.module_id = m.id
  ),
  room_base as (
    select r.id, r.title, r.slug, r.module_id, r.difficulty, r.published,
      pi.path_id, pi.path_title,
      (select count(*) from tmp_analytics_tasks t where t.room_id = r.id) as task_count,
      coalesce(e.n, 0) as entered,
      coalesce(c.n, 0) as completed,
      ptime.avg_minutes,
      ratings.avg_rating,
      ratings.rating_count
    from rooms r
    join tmp_analytics_rooms sr on sr.id = r.id
    left join lateral (
      select p.name_ar as path_title, l.path_id
      from path_room_links l
      join paths p on p.id = l.path_id
      where l.room_id = r.id
      order by p.position
      limit 1
    ) pi on true
    left join lateral (
      select count(*)::int as n from room_joins rj
      where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts and rj.room_id = r.id
    ) e on true
    left join lateral (
      select count(distinct rj.user_id)::int as n from room_joins rj
      where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts and rj.room_id = r.id
    ) c on true
    left join lateral (
      select avg(extract(epoch from (rj.completed_at - rj.joined_at)) / 60)::numeric as avg_minutes
      from room_joins rj
      where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
        and rj.room_id = r.id and rj.joined_at is not null
    ) ptime on true
    left join lateral (
      select avg(rr.score)::numeric as avg_rating, count(*)::int as rating_count
      from room_ratings rr
      where rr.room_id = r.id
    ) ratings on true
  ),
  room_rows as (
    select rb.*,
      case when rb.entered > 0
        then round(1 - rb.completed::numeric / rb.entered, 4) else 0 end as drop,
      case when rb.entered > 0
        then round(rb.completed::numeric / rb.entered, 4) else 0 end as completion
    from room_base rb
    where rb.task_count > 0 or rb.entered > 0 or rb.completed > 0
  ),
  funnel_raw as (
    select 1 as ord, 'registration'::text as stage, count(*)::int as users
    from profiles where created_at >= v_start_ts and created_at < v_end_excl_ts
    union all
    select 2, 'chose_path', count(distinct rj.user_id)
    from room_joins rj
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
      and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id)
    union all
    select 3, 'started_first_room', count(distinct rj.user_id)
    from room_joins rj
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
      and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id)
    union all
    select 4, 'solved_first_task', count(distinct x.user_id)
    from (
      select user_id from task_completions
      where completed_at >= v_start_ts and completed_at < v_end_excl_ts
      union all
      select user_id from question_completions
      where completed_at >= v_start_ts and completed_at < v_end_excl_ts
    ) x
    union all
    select 5, 'completed_room', count(distinct rj.user_id)
    from room_joins rj
    where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id)
    union all
    select 6, 'completed_path', count(distinct c.user_id)
    from certificates c
    where c.issued_at >= v_start_ts and c.issued_at < v_end_excl_ts
      and exists (select 1 from tmp_analytics_rooms sr join path_room_links l on l.room_id = sr.id where l.path_id = c.path_id)
  ),
  funnel as (
    select ord, stage, users,
      lag(users) over (order by ord) as prev_users,
      first_value(users) over (order by ord) as first_users
    from funnel_raw
  ),
  drop_rows as (
    select id, title, slug, entered, completed,
      case when entered > 0 then round(1 - completed::numeric / entered, 4) else 0 end as drop
    from room_rows
    where entered > 0 and completed < entered
  )
  select jsonb_build_object(
    'paths', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pr.id,
        'name', pr.name_ar,
        'slug', pr.slug,
        'published', pr.published,
        'tasks', pr.tasks,
        'entered', pr.entered,
        'completed', pr.completed,
        'completion', pr.completion,
        'avgProgress', avgprog.avg_progress,
        'avgMinutes', ptimes.avg_minutes
      ) order by pr.entered desc, pr.completion desc)
      from path_rows pr
      left join (
        select path_id, avg(progress)::numeric as avg_progress
        from path_progress group by 1
      ) avgprog on avgprog.path_id = pr.id
      left join path_times ptimes on ptimes.path_id = pr.id
    ), '[]'::jsonb),
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'name', m.title,
        'pathId', m.path_id,
        'tasks', m.tasks,
        'entered', m.entered,
        'completed', m.completed,
        'completion', m.completion
      ) order by m.entered desc, m.completion desc)
      from module_rows m
    ), '[]'::jsonb),
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'title', r.title,
        'slug', r.slug,
        'pathId', r.path_id,
        'pathTitle', r.path_title,
        'moduleId', r.module_id,
        'difficulty', r.difficulty,
        'published', r.published,
        'tasks', r.task_count,
        'entered', r.entered,
        'completed', r.completed,
        'drop', r.drop,
        'completion', r.completion,
        'avgMinutes', r.avg_minutes,
        'avgRating', r.avg_rating,
        'ratingCount', r.rating_count
      ) order by r.entered desc, r.drop desc)
      from room_rows r
    ), '[]'::jsonb),
    'funnel', coalesce((
      select jsonb_agg(jsonb_build_object(
        'stage', f.stage,
        'users', f.users,
        'fromPrevious', case when f.prev_users > 0 then round(f.users::numeric / f.prev_users, 4) else 0 end,
        'fromFirst', case when f.first_users > 0 then round(f.users::numeric / f.first_users, 4) else 0 end
      ) order by f.ord)
      from funnel f
    ), '[]'::jsonb),
    'avgRoomMinutes', (
      select round(avg(extract(epoch from (rj.completed_at - rj.joined_at)) / 60)::numeric, 1)
      from room_joins rj
      where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
        and rj.joined_at is not null
        and exists (select 1 from tmp_analytics_rooms sr where sr.id = rj.room_id)
    ),
    'dropRooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'title', d.title, 'slug', d.slug,
        'entered', d.entered, 'completed', d.completed, 'drop', d.drop
      ) order by d.drop desc, d.entered desc)
      from drop_rows d
      limit 50
    ), '[]'::jsonb)
  ) into v_learning;

  -- ---------------------------------------------------------------------------
  -- Tasks & labs analytics
  -- ---------------------------------------------------------------------------
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'attempts', v_attempts,
      'correct', v_correct,
      'incorrect', v_incorrect,
      'success', v_success,
      'avgAttemptsToSolve', round(v_avg_to_solve, 2),
      'questionAttempts', (select count(*) from question_attempts qa
        where qa.created_at >= v_start_ts and qa.created_at < v_end_excl_ts
        and exists (select 1 from tmp_analytics_tasks st join task_questions q on q.task_id = st.id where q.id = qa.question_id)),
      'questionCorrect', (select count(*) from question_attempts qa
        where qa.correct
        and qa.created_at >= v_start_ts and qa.created_at < v_end_excl_ts
        and exists (select 1 from tmp_analytics_tasks st join task_questions q on q.task_id = st.id where q.id = qa.question_id))
    ),
    'byType', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', x.lab_type,
        'label', x.label,
        'tasks', x.tasks,
        'attempts', x.attempts,
        'correct', x.correct,
        'success', case when x.attempts > 0 then round(x.correct::numeric / x.attempts, 4) else 0 end,
        'avgToSolve', x.avg_solve
      ) order by x.attempts desc)
      from (
        select coalesce(t.lab_type, 'none') as lab_type,
          case coalesce(t.lab_type, 'none')
            when 'multiple_choice' then 'MCQ'
            when 'drag_drop' then 'Drag & Drop'
            when 'calc' then 'Calculations'
            when 'diagnosis' then 'Diagnosis'
            when 'simulation' then 'Simulation'
            when 'hotspots' then 'Hotspots'
            when 'image_match' then 'Image Match'
            else 'Lab: ' || initcap(replace(coalesce(t.lab_type, 'none'), '_', ' '))
          end as label,
          count(distinct t.id)::int as tasks,
          count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct,
          round(avg(sn.n)::numeric, 2) as avg_solve
        from tmp_analytics_tasks t
        left join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        left join lateral (
          select count(*) as n
          from attempts a2
          where a2.user_id = a.user_id and a2.task_id = t.id
            and a2.created_at <= a.created_at
        ) sn on true
        group by coalesce(t.lab_type, 'none')
      ) x
    ), '[]'::jsonb),
    'byDifficulty', coalesce((
      select jsonb_agg(jsonb_build_object(
        'difficulty', d.difficulty,
        'label', d.label,
        'tasks', d.tasks,
        'attempts', d.attempts,
        'correct', d.correct,
        'success', case when d.attempts > 0 then round(d.correct::numeric / d.attempts, 4) else 0 end
      ) order by d.attempts desc)
      from (
        select t.difficulty,
          case t.difficulty when 'easy' then 'سهل' when 'medium' then 'متوسط' when 'hard' then 'صعب' else 'مجنون' end as label,
          count(distinct t.id)::int as tasks,
          count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct
        from tmp_analytics_tasks t
        left join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        group by t.difficulty
      ) d
    ), '[]'::jsonb),
    'byLevel', coalesce((
      select jsonb_agg(jsonb_build_object(
        'level', l.level,
        'label', l.label,
        'users', x.users,
        'attempts', x.attempts,
        'correct', x.correct,
        'success', case when x.attempts > 0 then round(x.correct::numeric / x.attempts, 4) else 0 end
      ) order by l.level)
      from (
        select 1 as level, 'مبتدئ (1-3)' as label
        union all select 4, 'متوسط (4-6)'
        union all select 7, 'متقدم (7-10)'
      ) l
      left join lateral (
        select count(distinct a.user_id)::int as users,
          count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct
        from attempts a
        join profiles pr on pr.id = a.user_id
        join tmp_analytics_tasks t on t.id = a.task_id
        where a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
          and ((l.level = 1 and pr.level <= 3) or (l.level = 4 and pr.level between 4 and 6) or (l.level = 7 and pr.level >= 7))
      ) x on true
    ), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'roomId', t.room_id,
        'roomTitle', rt.title,
        'kind', t.kind,
        'labType', t.lab_type,
        'difficulty', x.difficulty,
        'points', t.points,
        'subQuestions', subq.n,
        'attempts', x.attempts,
        'correct', x.correct,
        'success', case when x.attempts > 0 then round(x.correct::numeric / x.attempts, 4) else 0 end,
        'solves', x.solves,
        'avgToSolve', x.avg_solve,
        'abandoned', case when x.attempts > 0 and x.solves = 0 then true else false end
      ) order by x.attempts desc, t.title)
      from (
        select t.id, t.title, t.room_id, t.kind, t.lab_type, t.difficulty, t.points,
          count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct,
          count(distinct a.user_id) filter (where a.correct)::int as solves,
          round(avg(sn.n)::numeric, 2) as avg_solve
        from tmp_analytics_tasks t
        left join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        left join lateral (
          select count(*) as n
          from attempts a2
          where a2.user_id = a.user_id and a2.task_id = t.id
            and a2.created_at <= a.created_at
        ) sn on true
        group by t.id, t.title, t.room_id, t.kind, t.lab_type, t.difficulty, t.points
      ) x
      join tasks t on t.id = x.id
      left join rooms rt on rt.id = x.room_id
      left join lateral (
        select count(*)::int as n from task_questions q where q.task_id = t.id
      ) subq on true
      where not exists (select 1 from task_questions q where q.task_id = t.id)
    ), '[]'::jsonb),
    'abandoned', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'roomId', t.room_id, 'roomTitle', rt.title,
        'difficulty', x.difficulty, 'attempts', x.attempts, 'solves', x.solves
      ) order by x.attempts desc)
      from (
        select t.id, t.title, t.room_id, t.difficulty, count(a.id)::int as attempts,
          count(distinct a.user_id) filter (where a.correct)::int as solves
        from tmp_analytics_tasks t
        join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        where not exists (select 1 from task_completions c where c.task_id = t.id)
        group by t.id, t.title, t.room_id, t.difficulty
      ) x
      join tasks t on t.id = x.id
      left join rooms rt on rt.id = x.room_id
      where not exists (select 1 from task_questions q where q.task_id = t.id)
      limit 100
    ), '[]'::jsonb),
    'hardest', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'roomTitle', rt.title,
        'difficulty', x.difficulty, 'attempts', x.attempts, 'correct', x.correct,
        'success', case when x.attempts > 0 then round(x.correct::numeric / x.attempts, 4) else 0 end,
        'avgToSolve', x.avg_solve
      ) order by (x.correct::numeric / nullif(x.attempts, 0)) asc, x.attempts desc)
      from (
        select t.id, t.title, t.difficulty, count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct,
          round(avg(sn.n)::numeric, 2) as avg_solve
        from tmp_analytics_tasks t
        join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        left join lateral (
          select count(*) as n
          from attempts a2
          where a2.user_id = a.user_id and a2.task_id = t.id
            and a2.created_at <= a.created_at
        ) sn on true
        where not exists (select 1 from task_questions q where q.task_id = t.id)
        group by t.id, t.title, t.difficulty
      ) x
      join tasks t on t.id = x.id
      left join rooms rt on rt.id = t.room_id
      where x.attempts >= 3
      limit 20
    ), '[]'::jsonb),
    'easiest', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'roomTitle', rt.title,
        'difficulty', x.difficulty, 'attempts', x.attempts, 'correct', x.correct,
        'success', case when x.attempts > 0 then round(x.correct::numeric / x.attempts, 4) else 0 end,
        'avgToSolve', x.avg_solve
      ) order by (x.correct::numeric / nullif(x.attempts, 0)) desc, x.attempts asc)
      from (
        select t.id, t.title, t.difficulty, count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct,
          round(avg(sn.n)::numeric, 2) as avg_solve
        from tmp_analytics_tasks t
        join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        left join lateral (
          select count(*) as n
          from attempts a2
          where a2.user_id = a.user_id and a2.task_id = t.id
            and a2.created_at <= a.created_at
        ) sn on true
        where not exists (select 1 from task_questions q where q.task_id = t.id)
        group by t.id, t.title, t.difficulty
      ) x
      join tasks t on t.id = x.id
      left join rooms rt on rt.id = t.room_id
      where x.attempts >= 3
      limit 20
    ), '[]'::jsonb)
  ) into v_tasks;

  -- ---------------------------------------------------------------------------
  -- Content performance + acquisition
  -- ---------------------------------------------------------------------------
  with
  path_entry_rows as (
    select l.path_id,
      count(*)::int as entered,
      count(distinct rj.user_id) filter (
        where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      )::int as completed
    from room_joins rj
    join tmp_analytics_path_rooms l on l.room_id = rj.room_id
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
    group by l.path_id
  ),
  module_entry_rows as (
    select r.module_id,
      count(*)::int as entered,
      count(distinct rj.user_id) filter (
        where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      )::int as completed
    from room_joins rj
    join rooms r on r.id = rj.room_id
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
    group by r.module_id
  ),
  room_entry_rows as (
    select r.id,
      count(*)::int as entered,
      count(distinct rj.user_id) filter (
        where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts
      )::int as completed
    from room_joins rj
    join rooms r on r.id = rj.room_id
    where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
    group by r.id
  ),
  top_path_rows as (
    select p.id, p.name_ar as name, p.slug, p.published,
      coalesce(e.entered, 0) as entered,
      coalesce(e.completed, 0) as completed
    from paths p
    join tmp_analytics_paths sp on sp.path_id = p.id
    left join path_entry_rows e on e.path_id = p.id
  ),
  top_module_rows as (
    select m.id, m.title as name, mp.path_id,
      coalesce(e.entered, 0) as entered,
      coalesce(e.completed, 0) as completed
    from modules m
    join tmp_analytics_modules sm on sm.module_id = m.id
    join (select module_id, (array_agg(path_id order by path_id))[1] as path_id from module_paths group by 1) mp on mp.module_id = m.id
    left join module_entry_rows e on e.module_id = m.id
  ),
  top_room_rows as (
    select r.id, r.title, r.slug, pi.path_title, r.module_id,
      coalesce(e.entered, 0) as entered,
      coalesce(e.completed, 0) as completed
    from rooms r
    join tmp_analytics_rooms sr on sr.id = r.id
    left join room_entry_rows e on e.id = r.id
    left join lateral (
      select p.name_ar as path_title
      from path_room_links l join paths p on p.id = l.path_id
      where l.room_id = r.id order by p.position limit 1
    ) pi on true
  )
  select jsonb_build_object(
    'topPaths', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'name', x.name, 'slug', x.slug, 'published', x.published,
        'entered', x.entered, 'completed', x.completed,
        'completion', case when x.entered > 0 then round(x.completed::numeric / x.entered, 4) else 0 end
      ) order by x.entered desc, x.name)
      from (
        select * from top_path_rows order by entered desc, name limit 20
      ) x
    ), '[]'::jsonb),
    'topModules', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'name', x.name, 'pathId', x.path_id,
        'entered', x.entered, 'completed', x.completed,
        'completion', case when x.entered > 0 then round(x.completed::numeric / x.entered, 4) else 0 end
      ) order by x.entered desc, x.name)
      from (
        select * from top_module_rows order by entered desc, name limit 20
      ) x
    ), '[]'::jsonb),
    'topRooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'title', x.title, 'slug', x.slug,
        'pathTitle', x.path_title, 'moduleId', x.module_id,
        'entered', x.entered, 'completed', x.completed,
        'completion', case when x.entered > 0 then round(x.completed::numeric / x.entered, 4) else 0 end,
        'drop', case when x.entered > 0 then round(1 - x.completed::numeric / x.entered, 4) else 0 end
      ) order by x.entered desc, x.title)
      from (
        select * from top_room_rows order by entered desc, title limit 30
      ) x
    ), '[]'::jsonb),
    'bestRooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'title', x.title, 'slug', x.slug,
        'entered', x.entered, 'completed', x.completed,
        'completion', x.completion
      ) order by x.completion desc, x.entered desc)
      from (
        select r.id, r.title, r.slug,
          count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) as entered,
          count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts) as completed,
          case when count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) > 0
            then round(count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts)::numeric
              / count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts), 4) else 0 end as completion
        from rooms r
        join tmp_analytics_rooms sr on sr.id = r.id
        left join room_joins rj on rj.room_id = r.id
        group by r.id, r.title, r.slug
      ) x
      where x.entered >= 3 and x.completion >= 0.8
      limit 20
    ), '[]'::jsonb),
    'worstRooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'title', x.title, 'slug', x.slug,
        'entered', x.entered, 'completed', x.completed,
        'completion', x.completion,
        'drop', case when x.entered > 0 then round(1 - x.completed::numeric / x.entered, 4) else 0 end
      ) order by x.completion asc, x.entered desc)
      from (
        select r.id, r.title, r.slug,
          count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) as entered,
          count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts) as completed,
          case when count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) > 0
            then round(count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts)::numeric
              / count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts), 4) else 0 end as completion
        from rooms r
        join tmp_analytics_rooms sr on sr.id = r.id
        left join room_joins rj on rj.room_id = r.id
        group by r.id, r.title, r.slug
      ) x
      where x.entered >= 3 and x.completion < 0.4
      limit 20
    ), '[]'::jsonb),
    'dropRooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'title', x.title, 'slug', x.slug,
        'entered', x.entered, 'completed', x.completed,
        'drop', case when x.entered > 0 then round(1 - x.completed::numeric / x.entered, 4) else 0 end
      ) order by drop desc, x.entered desc)
      from (
        select r.id, r.title, r.slug,
          count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) as entered,
          count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.joined_at < v_end_excl_ts) as completed,
          case when count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) > 0
            then round(1 - count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts)::numeric
              / count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts), 4) else 0 end as drop
        from rooms r
        join tmp_analytics_rooms sr on sr.id = r.id
        left join room_joins rj on rj.room_id = r.id
        group by r.id, r.title, r.slug
      ) x
      where x.entered > 0 and x.completed < x.entered
      limit 50
    ), '[]'::jsonb),
    'ratings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'roomId', x.id, 'roomTitle', x.title, 'slug', x.slug,
        'average', x.avg_rating, 'count', x.rating_count,
        'promoters', x.promoters, 'detractors', x.detractors
      ) order by x.rating_count desc, x.avg_rating)
      from (
        select r.id, r.title, r.slug,
          avg(rr.score)::numeric as avg_rating,
          count(*)::int as rating_count,
          count(*) filter (where rr.score >= 9)::int as promoters,
          count(*) filter (where rr.score <= 6)::int as detractors
        from room_ratings rr
        join rooms r on r.id = rr.room_id
        where r.id in (select id from tmp_analytics_rooms)
        group by r.id, r.title, r.slug
        order by count(*) desc, avg(rr.score)
        limit 50
      ) x
    ), '[]'::jsonb),
    'counts', jsonb_build_object(
      'paths', (select count(*) from paths),
      'publishedPaths', (select count(*) from paths where published),
      'modules', (select count(*) from modules),
      'publishedModules', (select count(*) from modules where published),
      'rooms', (select count(*) from rooms),
      'publishedRooms', (select count(*) from rooms where published),
      'tasks', (select count(*) from tasks),
      'publishedRoomsWithTasks', (select count(*) from tasks t join rooms r on r.id = t.room_id where r.published),
      'unpublishedRooms', (select count(*) from rooms where not published),
      'roomsWithoutTasks', (select count(*) from rooms r where not exists (select 1 from tasks t where t.room_id = r.id)),
      'modulesWithoutRooms', (select count(*) from modules m where not exists (
        select 1 from rooms r where r.module_id = m.id
      )),
      'unpublishedTasks', (select count(*) from tasks t join rooms r on r.id = t.room_id where not r.published),
      'needsReview', (
        select count(*) from rooms r
        where not r.published or not exists (select 1 from tasks t where t.room_id = r.id)
           or exists (select 1 from room_ratings rr where rr.room_id = r.id having avg(rr.score) < 7)
      )
    ),
    'needsReviewItems', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', x.kind, 'id', x.id, 'title', x.title, 'slug', x.slug,
        'reason', x.reason, 'published', x.published
      ) order by x.kind, x.title)
      from (
        select 'room' as kind, r.id, r.title, r.slug, r.published,
          case
            when not r.published then 'غرفة غير منشورة'
            when not exists (select 1 from tasks t where t.room_id = r.id) then 'لا توجد مهام'
            when exists (select 1 from room_ratings rr where rr.room_id = r.id having avg(rr.score) < 7) then 'تقييم أقل من 7/10'
          end as reason
        from rooms r
        where r.id in (select id from tmp_analytics_rooms)
          and (not r.published or not exists (select 1 from tasks t where t.room_id = r.id)
            or exists (select 1 from room_ratings rr where rr.room_id = r.id having avg(rr.score) < 7))
        union all
        select 'module', m.id, m.title, m.slug, m.published,
          case when not m.published then 'موديول غير منشور'
               when not exists (select 1 from rooms r where r.module_id = m.id) then 'لا توجد غرف' end
        from modules m
        where m.id in (select module_id from tmp_analytics_modules)
          and (not m.published or not exists (select 1 from rooms r where r.module_id = m.id))
        union all
        select 'path', p.id, p.name_ar, p.slug, p.published,
          case when not p.published then 'مسار غير منشور' end
        from paths p
        where p.id in (select path_id from tmp_analytics_paths) and not p.published
      ) x
      limit 100
    ), '[]'::jsonb),
    'acquisition', jsonb_build_object(
      'sources', coalesce((
        select jsonb_agg(jsonb_build_object('source', s.source, 'visitors', s.visitors, 'signUps', s.sign_ups, 'roomJoins', s.room_joins) order by s.visitors desc)
        from (
          select coalesce(nullif(utm_source, ''), nullif(referrer, ''), 'مباشر') as source,
            count(distinct visitor_id) as visitors,
            count(*) filter (where event_name = 'sign_up') as sign_ups,
            count(*) filter (where event_name = 'room_join') as room_joins
          from analytics_events
          where created_at >= v_start_ts and created_at < v_end_excl_ts
          group by 1 order by visitors desc limit 20
        ) s
      ), '[]'::jsonb),
      'campaigns', coalesce((
        select jsonb_agg(jsonb_build_object('campaign', c.campaign, 'source', c.source, 'medium', c.medium, 'visitors', c.visitors, 'signUps', c.sign_ups, 'roomCompletes', c.room_completes) order by c.visitors desc)
        from (
          select utm_campaign as campaign, coalesce(nullif(utm_source, ''), 'غير محدد') as source,
            coalesce(nullif(utm_medium, ''), '—') as medium,
            count(distinct visitor_id) as visitors,
            count(*) filter (where event_name = 'sign_up') as sign_ups,
            count(*) filter (where event_name = 'room_complete') as room_completes
          from analytics_events
          where created_at >= v_start_ts and created_at < v_end_excl_ts
            and nullif(utm_campaign, '') is not null
          group by 1, 2, 3 order by visitors desc limit 20
        ) c
      ), '[]'::jsonb),
      'devices', coalesce((
        select jsonb_agg(jsonb_build_object('device', d.device, 'visitors', d.visitors) order by d.visitors desc)
        from (
          select coalesce(device, 'unknown') as device, count(distinct visitor_id) as visitors
          from analytics_events
          where created_at >= v_start_ts and created_at < v_end_excl_ts
          group by 1 order by visitors desc limit 20
        ) d
      ), '[]'::jsonb),
      'topPages', coalesce((
        select jsonb_agg(jsonb_build_object('path', tp.path, 'views', tp.views, 'visitors', tp.visitors) order by tp.views desc)
        from (
          select path, count(*) as views, count(distinct visitor_id) as visitors
          from analytics_events
          where created_at >= v_start_ts and created_at < v_end_excl_ts
            and event_name = 'page_view' and nullif(path, '') is not null
          group by 1 order by views desc limit 20
        ) tp
      ), '[]'::jsonb)
    )
  ) into v_content;

  -- ---------------------------------------------------------------------------
  -- Engagement
  -- ---------------------------------------------------------------------------
  select jsonb_build_object(
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.day, 'active', d.active, 'events', d.events, 'signups', d.signups) order by d.day)
      from (
        select (a.at at time zone 'UTC')::date as day,
          count(distinct a.user_id)::int as active,
          count(*)::int as events,
          0 as signups
        from tmp_analytics_activity a
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        group by 1
      ) d
    ), '[]'::jsonb),
    'hourly', coalesce((
      select jsonb_agg(jsonb_build_object('hour', h.hour, 'label', h.label, 'events', h.events) order by h.hour)
      from (
        select extract(hour from a.at at time zone 'UTC')::int as hour,
          to_char(extract(hour from a.at at time zone 'UTC')::int, '00') || ':00' as label,
          count(*)::int as events
        from tmp_analytics_activity a
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        group by 1, 2
      ) h
    ), '[]'::jsonb),
    'weekdays', coalesce((
      select jsonb_agg(jsonb_build_object('dow', w.dow, 'label', w.label, 'events', w.events) order by w.dow)
      from (
        select extract(isodow from a.at at time zone 'UTC')::int as dow,
          case extract(isodow from a.at at time zone 'UTC')
            when 1 then 'الاثنين' when 2 then 'الثلاثاء' when 3 then 'الأربعاء'
            when 4 then 'الخميس' when 5 then 'الجمعة' when 6 then 'السبت' else 'الأحد'
          end as label,
          count(*)::int as events
        from tmp_analytics_activity a
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        group by 1, 2
      ) w
    ), '[]'::jsonb),
    'frequency', jsonb_build_object(
      'buckets', coalesce((
        select jsonb_agg(jsonb_build_object('bucket', fb.bucket, 'users', fb.users) order by fb.ord)
        from (
          select
            case when d.n = 1 then '1 day'
                 when d.n <= 3 then '2-3 days'
                 when d.n <= 7 then '4-7 days'
                 else '8+ days' end as bucket,
            count(*)::int as users,
            case when d.n = 1 then 1
                 when d.n <= 3 then 2
                 when d.n <= 7 then 3
                 else 4 end as ord
          from (
            select a.user_id, count(distinct (a.at at time zone 'UTC')::date)::int as n
            from tmp_analytics_activity a
            where a.at >= v_start_ts and a.at < v_end_excl_ts
            group by a.user_id
          ) d
          group by 1, 2
        ) fb
      ), '[]'::jsonb),
      'avgActiveDays', round((
        select avg(d.n)::numeric from (
          select a.user_id, count(distinct (a.at at time zone 'UTC')::date)::int as n
          from tmp_analytics_activity a
          where a.at >= v_start_ts and a.at < v_end_excl_ts
          group by a.user_id
        ) d
      ), 2)
    ),
    'avgAttemptsPerUser', case when v_active > 0 then round((v_attempts + (select count(*) from question_attempts qa
        where qa.created_at >= v_start_ts and qa.created_at < v_end_excl_ts
        and exists (select 1 from tmp_analytics_tasks st join task_questions q on q.task_id = st.id where q.id = qa.question_id)))::numeric / v_active, 2) else 0 end,
    'topUsers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', pr.username, 'level', pr.level, 'xp', pr.xp,
        'activity', act.n, 'joins', act.joins, 'completions', act.completions, 'attempts', act.attempts
      ) order by act.n desc, pr.xp desc)
      from (
        select a.user_id, count(*)::int as n,
          count(*) filter (where a.source in ('room_join','room_completion'))::int as joins,
          count(*) filter (where a.source in ('task_completion','question_completion'))::int as completions,
          count(*) filter (where a.source in ('attempt','question_attempt'))::int as attempts
        from tmp_analytics_activity a
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        group by a.user_id
      ) act
      join profiles pr on pr.id = act.user_id
      order by act.n desc, pr.xp desc
      limit 20
    ), '[]'::jsonb),
    'badges', jsonb_build_object(
      'total', (select count(*) from user_badges),
      'byRarity', coalesce((
        select jsonb_agg(jsonb_build_object('rarity', n.rarity, 'count', n.cnt) order by n.cnt desc)
        from (
          select b.rarity, count(*)::int as cnt
          from user_badges ub join badges b on b.id = ub.badge_id
          group by b.rarity
        ) n
      ), '[]'::jsonb),
      'newInPeriod', (select count(*) from user_badges ub
        where ub.awarded_at >= v_start_ts and ub.awarded_at < v_end_excl_ts),
      'topBadges', coalesce((
        select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name_ar, 'rarity', b.rarity, 'count', n.cnt) order by n.cnt desc, b.name_ar)
        from (
          select ub.badge_id, count(*)::int as cnt
          from user_badges ub
          group by ub.badge_id
        ) n
        join badges b on b.id = n.badge_id
        limit 10
      ), '[]'::jsonb)
    ),
    'xpLeaderboard', coalesce((
      select jsonb_agg(jsonb_build_object('username', pr.username, 'level', pr.level, 'xp', pr.xp) order by pr.xp desc, pr.username)
      from profiles pr
      order by pr.xp desc, pr.username
      limit 50
    ), '[]'::jsonb),
    'pointsLeaderboard', coalesce((
      select jsonb_agg(jsonb_build_object('username', pr.username, 'points', p.points) order by p.points desc, pr.username)
      from (
        select sl.user_id, sum(sl.points)::int as points
        from score_ledger sl
        where sl.created_at >= v_start_ts and sl.created_at < v_end_excl_ts
          and sl.reason in ('task', 'room_complete')
        group by sl.user_id
      ) p
      join profiles pr on pr.id = p.user_id
      order by p.points desc, pr.username
      limit 50
    ), '[]'::jsonb)
  ) into v_engagement;

  -- ---------------------------------------------------------------------------
  -- Insights & alerts (data-driven only; each carries its period and cause)
  -- ---------------------------------------------------------------------------
  if v_active > 0 and v_active_prev > 0 and (v_active::numeric / v_active_prev - 1) < -0.20 then
    v_insights := v_insights || jsonb_build_object(
      'id', 'active_drop',
      'severity', 'danger',
      'title', 'انخفاض ملحوظ في نشاط المستخدمين',
      'detail', 'المستخدمون النشطون انخفضوا من ' || v_active_prev || ' إلى ' || v_active || ' خلال المقارنة (فترة ' || v_days || ' يوم).',
      'metric', 'active_users',
      'currentValue', v_active,
      'previousValue', v_active_prev,
      'period', v_start::text || ' → ' || v_end::text,
      'action', 'راجع قنوات الوصول وجدولة الإشعارات، وقارن ببيانات الحملات.'
    );
  end if;

  if v_signups > 0 and v_signups_prev > 0 and (v_signups::numeric / v_signups_prev - 1) > 0.50 then
    v_insights := v_insights || jsonb_build_object(
      'id', 'signup_growth',
      'severity', 'success',
      'title', 'نمو قوي في التسجيلات',
      'detail', 'التسجيلات ارتفعت من ' || v_signups_prev || ' إلى ' || v_signups || ' مقارنة بالفترة السابقة.',
      'metric', 'new_users',
      'currentValue', v_signups,
      'previousValue', v_signups_prev,
      'period', v_start::text || ' → ' || v_end::text,
      'action', 'تابِع مصادر التسجيل وتحقق من جدوى التحويل إلى بداية مسار.'
    );
  end if;

  if v_attempts > 0 and v_success < 0.40 then
    v_insights := v_insights || jsonb_build_object(
      'id', 'low_success',
      'severity', 'warning',
      'title', 'معدل نجاح منخفض في المحاولات',
      'detail', 'معدل النجاح في المحاولات الرئيسية هو ' || round(v_success * 100, 1) || '% من ' || v_attempts || ' محاولة.',
      'metric', 'task_success',
      'currentValue', round(v_success * 100, 1),
      'previousValue', round((1 - v_success) * 100, 1),
      'period', v_start::text || ' → ' || v_end::text,
      'action', 'راجع المهام ذات النجاح المنخفض في قسم المهام، واختبر صعوبة التلميحات والمختبرات.'
    );
  end if;

  if exists (
    select 1
    from tmp_analytics_rooms r
    where exists (
      select 1 from room_joins rj
      where rj.room_id = r.id
        and rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
        and not exists (
          select 1 from room_joins rj2
          where rj2.room_id = r.id
            and rj2.completed_at >= v_start_ts and rj2.completed_at < v_end_excl_ts
        )
    )
  ) then
    v_insights := v_insights || jsonb_build_object(
      'id', 'room_dropoff',
      'severity', 'warning',
      'title', 'غرف عالية التوقف قبل الإكمال',
      'detail', 'توجد غرف فيها انضمامات خلال الفترة دون إكمال مقابل في الفترة نفسها. راجع قسم «الغرف التي يتوقف عندها المستخدمون».',
      'metric', 'room_dropoff',
      'currentValue', (select count(*) from tmp_analytics_rooms r
        where exists (
          select 1 from room_joins rj
          where rj.room_id = r.id
            and rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts
            and not exists (
              select 1 from room_joins rj2
              where rj2.room_id = r.id
                and rj2.completed_at >= v_start_ts and rj2.completed_at < v_end_excl_ts
            )
        )),
      'previousValue', 0,
      'period', v_start::text || ' → ' || v_end::text,
      'action', 'راجع وصف الغرفة والتمهيد والمقدار وروابط التبعية، ثم قس بعد التحديث.'
    );
  end if;

  if exists (select 1 from tmp_analytics_rooms r where not exists (select 1 from tasks t where t.room_id = r.id)) then
    v_insights := v_insights || jsonb_build_object(
      'id', 'content_gap',
      'severity', 'info',
      'title', 'محتوى يحتاج إلى استكمال',
      'detail', 'توجد غرف في نطاق التحليل بلا مهام. هذه ليست مشكلة سلوك بل فجوة محتوى تحتاج إلى إكمال من المسؤول.',
      'metric', 'content_gap',
      'currentValue', (select count(*) from tmp_analytics_rooms r where not exists (select 1 from tasks t where t.room_id = r.id)),
      'previousValue', 0,
      'period', v_start::text || ' → ' || v_end::text,
      'action', 'افتح الغرفة في لوحة الإدارة وأضف مهامها أو اكمل نشرها.'
    );
  end if;

  -- ---------------------------------------------------------------------------
  -- Top table payloads (bounded, aggregate-only, no email/PII)
  -- ---------------------------------------------------------------------------
  select jsonb_build_object(
    'usersTop', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', pr.username, 'level', pr.level, 'xp', pr.xp,
        'joins', jc.n, 'completions', cc.n, 'attempts', ac.n, 'activity', act.n
      ) order by act.n desc, pr.xp desc)
      from (
        select a.user_id, count(*)::int as n,
          count(*) filter (where a.source in ('room_join','room_completion'))::int as joins,
          count(*) filter (where a.source in ('task_completion','question_completion'))::int as completions,
          count(*) filter (where a.source in ('attempt','question_attempt'))::int as attempts
        from tmp_analytics_activity a
        where a.at >= v_start_ts and a.at < v_end_excl_ts
        group by a.user_id
      ) act
      join profiles pr on pr.id = act.user_id
      left join lateral (select count(*) as n from room_joins rj where rj.user_id = act.user_id) jc on true
      left join lateral (select count(*) as n from task_completions tc where tc.user_id = act.user_id) cc on true
      left join lateral (select count(*) as n from attempts a where a.user_id = act.user_id) ac on true
      limit 100
    ), '[]'::jsonb),
    'usersLeast', coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', pr.username, 'level', pr.level, 'xp', pr.xp,
        'joins', coalesce(jc.n, 0), 'completions', coalesce(cc.n, 0), 'attempts', coalesce(ac.n, 0)
      ) order by coalesce(act.n, 0) asc, pr.xp asc)
      from profiles pr
      left join lateral (
        select count(*)::int as n from tmp_analytics_activity a
        where a.user_id = pr.id and a.at >= v_start_ts and a.at < v_end_excl_ts
      ) act on true
      left join lateral (select count(*) as n from room_joins rj where rj.user_id = pr.id) jc on true
      left join lateral (select count(*) as n from task_completions tc where tc.user_id = pr.id) cc on true
      left join lateral (select count(*) as n from attempts a where a.user_id = pr.id) ac on true
      where coalesce(act.n, 0) = 0 or pr.created_at < v_start_ts
      order by coalesce(act.n, 0) asc, pr.xp asc
      limit 100
    ), '[]'::jsonb),
    'pathsBest', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name_ar, 'slug', p.slug,
        'entered', entered.n, 'completed', completed.n,
        'completion', case when entered.n > 0 then round(completed.n::numeric / entered.n, 4) else 0 end)
      order by completion desc, entered desc)
      from (
        select p.id, p.name_ar, p.slug,
          count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) as entered,
          count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts) as completed,
          case when count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) > 0
            then round(count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts)::numeric
              / count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts), 4) else 0 end as completion
        from paths p
        join tmp_analytics_paths sp on sp.path_id = p.id
        left join path_room_links l on l.path_id = p.id
        left join room_joins rj on rj.room_id = l.room_id
        group by p.id, p.name_ar, p.slug
      ) p
      limit 20
    ), '[]'::jsonb),
    'roomsWorst', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'slug', r.slug,
        'entered', entered.n, 'completed', completed.n,
        'completion', case when entered.n > 0 then round(completed.n::numeric / entered.n, 4) else 0 end,
        'drop', case when entered.n > 0 then round(1 - completed.n::numeric / entered.n, 4) else 0 end)
      order by completion asc, entered desc)
      from (
        select r.id, r.title, r.slug,
          count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) as entered,
          count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts) as completed,
          case when count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts) > 0
            then round(count(rj.room_id) filter (where rj.completed_at >= v_start_ts and rj.completed_at < v_end_excl_ts)::numeric
              / count(rj.room_id) filter (where rj.joined_at >= v_start_ts and rj.joined_at < v_end_excl_ts), 4) else 0 end as completion
        from rooms r
        join tmp_analytics_rooms sr on sr.id = r.id
        left join room_joins rj on rj.room_id = r.id
        group by r.id, r.title, r.slug
      ) r
      where entered > 0 and completed < entered
      limit 50
    ), '[]'::jsonb),
    'tasksHardest', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'roomTitle', rt.title,
        'difficulty', x.difficulty, 'attempts', x.attempts, 'correct', x.correct,
        'success', case when x.attempts > 0 then round(x.correct::numeric / x.attempts, 4) else 0 end)
      order by (x.correct::numeric / nullif(x.attempts, 0)) asc, x.attempts desc)
      from (
        select t.id, t.title, t.difficulty, count(a.id)::int as attempts,
          count(a.id) filter (where a.correct)::int as correct
        from tmp_analytics_tasks t
        join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        where not exists (select 1 from task_questions q where q.task_id = t.id)
        group by t.id, t.title, t.difficulty
      ) x
      join tasks t on t.id = x.id
      left join rooms rt on rt.id = t.room_id
      where x.attempts >= 3
      limit 50
    ), '[]'::jsonb),
    'labsMost', coalesce((
      select jsonb_agg(jsonb_build_object('type', t.lab_type, 'tasks', x.tasks, 'attempts', x.attempts, 'correct', x.correct)
      order by x.attempts desc)
      from (
        select coalesce(t.lab_type, 'none') as lab_type, count(distinct t.id)::int as tasks,
          count(a.id)::int as attempts, count(a.id) filter (where a.correct)::int as correct
        from tmp_analytics_tasks t
        left join attempts a on a.task_id = t.id
          and a.created_at >= v_start_ts and a.created_at < v_end_excl_ts
        group by coalesce(t.lab_type, 'none')
      ) x
      limit 20
    ), '[]'::jsonb)
  ) into v_tables;

  return jsonb_build_object(
    'ok', true,
    'meta', jsonb_build_object(
      'start', v_start::text,
      'end', v_end::text,
      'prevStart', v_prev_start::text,
      'prevEnd', v_prev_end::text,
      'days', v_days,
      'scope', jsonb_build_object(
        'path', v_scope_path,
        'module', v_scope_module,
        'room', v_scope_room,
        'taskKind', v_kind
      ),
      'timezone', 'UTC',
      'generatedAt', now()
    ),
    'availability', jsonb_build_object(
      'sources', jsonb_build_array(
        jsonb_build_object('key', 'profiles', 'label', 'المستخدمون', 'available', true, 'source', 'profiles', 'method', 'count / created_at'),
        jsonb_build_object('key', 'room_joins', 'label', 'انضمامات وإكمالات الغرف', 'available', true, 'source', 'room_joins', 'method', 'joined_at / completed_at'),
        jsonb_build_object('key', 'attempts', 'label', 'محاولات المهام الرئيسية', 'available', true, 'source', 'attempts', 'method', 'correct / created_at'),
        jsonb_build_object('key', 'question_attempts', 'label', 'محاولات الأسئلة الفرعية', 'available', true, 'source', 'question_attempts', 'method', 'correct / created_at'),
        jsonb_build_object('key', 'activity_days', 'label', 'أيام النشاط', 'available', exists (select 1 from activity_days), 'source', 'activity_days', 'method', 'day / actions'),
        jsonb_build_object('key', 'analytics_events', 'label', 'أحداث التحليلات الأولية', 'available', exists (select 1 from analytics_events), 'source', 'analytics_events', 'method', 'event_name / created_at'),
        jsonb_build_object('key', 'room_ratings', 'label', 'تقييمات الغرف', 'available', exists (select 1 from room_ratings), 'source', 'room_ratings', 'method', 'score'),
        jsonb_build_object('key', 'certificates', 'label', 'شهادات المسارات', 'available', exists (select 1 from certificates), 'source', 'certificates', 'method', 'issued_at')
      ),
      'notTracked', jsonb_build_array(
        jsonb_build_object('key', 'path_selection', 'label', 'حدث اختيار المسار صريح', 'available', false, 'note', 'يُستنتج اختيار المسار من أول انضمام لغرفة فيه؛ لا يوجد حدث منفصل.'),
        jsonb_build_object('key', 'dwell_time', 'label', 'وقت البقاء داخل الغرفة', 'available', false, 'note', 'لا يُسجّل وقت Presence؛ متوسط الزمن محسوب من أول انضمام إلى الإكمال فقط.'),
        jsonb_build_object('key', 'task_page_views', 'label', 'مشاهدات صفحة المهمة', 'available', false, 'note', 'تُحسب محاولات الحل من attempts/question_attempts، لا مشاهدة الصفحة.')
      )
    ),
    'kpis', v_kpis,
    'users', v_users,
    'learning', v_learning,
    'tasks', v_tasks,
    'content', v_content,
    'engagement', v_engagement,
    'insights', v_insights,
    'tables', v_tables
  );
end;
$$;

revoke all on function admin_analytics_report(date, date, uuid, uuid, uuid, text) from public, anon;
grant execute on function admin_analytics_report(date, date, uuid, uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- admin_analytics_users_page: paginated user directory for the current filters.
-- Returns only non-sensitive aggregates; no email, password or tokens.
-- ---------------------------------------------------------------------------
create or replace function admin_analytics_users_page(
  p_start date default null,
  p_end date default null,
  p_path uuid default null,
  p_module uuid default null,
  p_room uuid default null,
  p_task_kind text default null,
  p_query text default null,
  p_sort text default 'activity',
  p_dir text default 'desc',
  p_limit int default 50,
  p_offset int default 0
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_start date := coalesce(p_start, current_date - 29);
  v_end date := coalesce(p_end, current_date);
  v_prev_start date := v_start - (v_end - v_start + 1);
  v_start_ts timestamptz := (v_start::timestamp at time zone 'UTC');
  v_end_excl_ts timestamptz := ((v_end + 1)::timestamp at time zone 'UTC');
  v_prev_start_ts timestamptz := (v_prev_start::timestamp at time zone 'UTC');
  v_scope_path uuid := p_path;
  v_scope_module uuid := p_module;
  v_scope_room uuid := p_room;
  v_kind text := nullif(lower(trim(coalesce(p_task_kind, ''))), '');
  v_query text := btrim(coalesce(p_query, ''));
  v_sort text := coalesce(p_sort, 'activity');
  v_dir text := case when lower(coalesce(p_dir, 'desc')) = 'asc' then 'asc' else 'desc' end;
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_users_json jsonb;
  v_order text;
  v_sql text;
begin
  if not has_admin_permission('analytics.view') then
    raise exception 'forbidden';
  end if;
  if v_start > v_end then
    raise exception 'invalid_range';
  end if;

  drop table if exists pg_temp.tmp_user_rooms;
  drop table if exists pg_temp.tmp_user_activity;

  create temp table tmp_user_rooms as
  select r.id from rooms r
  where (v_scope_room is null or r.id = v_scope_room)
    and (v_scope_module is null or r.module_id = v_scope_module)
    and (v_scope_path is null or exists (
      select 1 from path_room_links l where l.path_id = v_scope_path and l.room_id = r.id
    ));

  create temp table tmp_user_activity as
  select a.user_id, a.at, a.source
  from (
    select user_id, created_at as at, 'attempt'::text as source from attempts
    union all select user_id, completed_at, 'question_completion' from question_completions
    union all select user_id, created_at, 'question_attempt' from question_attempts
    union all select user_id, completed_at, 'task_completion' from task_completions
    union all select user_id, joined_at, 'room_join' from room_joins
    union all select user_id, completed_at, 'room_completion' from room_joins
    union all select user_id, issued_at, 'certificate' from certificates
    union all select user_id, created_at, 'event' from analytics_events where user_id is not null
  ) a
  where a.at >= v_prev_start_ts and a.at < v_end_excl_ts;

  select count(*) into v_total
  from profiles pr
  where (v_query = '' or pr.username ilike '%' || v_query || '%' or coalesce(pr.full_name, '') ilike '%' || v_query || '%')
    and (v_sort not in ('activity', 'joins', 'completions', 'attempts', 'xp')
      or exists (select 1 from tmp_user_activity a
        where a.user_id = pr.id and a.at >= v_start_ts and a.at < v_end_excl_ts)
      or pr.created_at < v_start_ts);

  v_order := case v_sort
    when 'joins' then 'coalesce(jc.n, 0)'
    when 'completions' then 'coalesce(cc.n, 0)'
    when 'attempts' then 'coalesce(ac.n, 0)'
    when 'xp' then 'pr.xp'
    else 'coalesce(act.n, 0)'
  end;

  v_sql := 'select coalesce(jsonb_agg(jsonb_build_object(
      ''username'', pr.username,
      ''level'', pr.level,
      ''xp'', pr.xp,
      ''activity'', coalesce(act.n, 0),
      ''joins'', coalesce(jc.n, 0),
      ''completions'', coalesce(cc.n, 0),
      ''attempts'', coalesce(ac.n, 0)
    ) order by ' || v_order || ' ' || v_dir || ', pr.username asc), ''[]''::jsonb)
    from profiles pr
    left join lateral (
      select count(*)::int as n from tmp_user_activity a
      where a.user_id = pr.id and a.at >= $1 and a.at < $2
    ) act on true
    left join lateral (select count(*) as n from room_joins rj where rj.user_id = pr.id) jc on true
    left join lateral (select count(*) as n from task_completions tc where tc.user_id = pr.id) cc on true
    left join lateral (select count(*) as n from attempts a where a.user_id = pr.id) ac on true
    where ($3 = '' or pr.username ilike ''%'' || $3 || ''%'' or coalesce(pr.full_name, '''') ilike ''%'' || $3 || ''%'')
      and (not ($4 in (''activity'', ''joins'', ''completions'', ''attempts'', ''xp''))
        or coalesce(act.n, 0) > 0
        or pr.created_at < ($1::date))
    limit $5 offset $6';

  execute v_sql using v_start_ts, v_end_excl_ts, v_query, v_sort, v_limit, v_offset into v_users_json;

  return jsonb_build_object(
    'ok', true,
    'meta', jsonb_build_object('start', v_start::text, 'end', v_end::text, 'limit', v_limit, 'offset', v_offset, 'total', v_total),
    'users', v_users_json
  );
end;
$$;

revoke all on function admin_analytics_users_page(date, date, uuid, uuid, uuid, text, text, text, text, int, int) from public, anon;
grant execute on function admin_analytics_users_page(date, date, uuid, uuid, uuid, text, text, text, text, int, int) to authenticated;