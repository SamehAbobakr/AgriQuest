-- Put the Internet room third in Computer Fundamentals.
-- Resolve existing titles/slugs, and stop if the match is ambiguous.
do $migration$
declare
  target_module uuid;
  target_path uuid;
  internet_room uuid;
  matches bigint;
  listing text;
begin
  select id, path_id into target_module, target_path
    from modules where slug = 'computer-fundamentals';

  if target_module is null then
    select count(*), min(id::text)::uuid into matches, target_module
    from modules
    where translate(lower(title), 'أإآٱىة', 'اااايه') like '%اساسيات الكمبيوتر%';
    if matches <> 1 then
      raise exception 'Expected one Computer Fundamentals module, found %', matches;
    end if;
    select path_id into target_path from modules where id = target_module;
  end if;

  -- Prefer a room already in the module. An unassigned room is eligible
  -- only when it belongs to the module's own path.
  with candidates as (
    select r.id,
      (case when r.module_id = target_module then 0 else 10 end) +
      (case when r.slug = 'cf-internet-search' then 0
            when translate(lower(r.title), 'أإآٱىة', 'اااايه') ~ '(انترنت|internet)' then 1
            when lower(r.slug) like '%internet%' then 2
            else 3 end) as priority
    from rooms r
    where (r.module_id = target_module or
           (r.module_id is null and r.path_id = target_path))
      and (r.slug = 'cf-internet-search'
        or translate(lower(r.title), 'أإآٱىة', 'اااايه') ~ '(انترنت|internet)'
        or lower(r.slug) like '%internet%'
        or translate(lower(r.title), 'أإآٱىة', 'اااايه') like '%شبكات%')
  )
  select count(*), min(id::text)::uuid into matches, internet_room
  from candidates where priority = (select min(priority) from candidates);

  if matches <> 1 then
    select string_agg(slug || ' | ' || title || ' | module=' || coalesce(module_slug, '(none)'), E'\n' order by slug)
      into listing
    from (
      select r.slug, r.title, m.slug as module_slug
      from rooms r left join modules m on m.id = r.module_id
      where r.module_id = target_module
         or translate(lower(r.title), 'أإآٱىة', 'اااايه') ~ '(انترنت|internet|شبكات)'
      order by r.slug limit 40
    ) available;
    raise exception 'Internet room matches: %. Review room slugs and module links:%',
      matches, coalesce(E'\n' || listing, ' (no candidates)');
  end if;

  -- Attach only a uniquely matched, previously unassigned room on this path.
  update rooms set module_id = target_module
    where id = internet_room and module_id is null and path_id = target_path;

  if (select count(*) from rooms where module_id = target_module and id <> internet_room) < 2 then
    raise exception 'Computer Fundamentals needs at least two other rooms';
  end if;

  with ordered as (
    select id, row_number() over (order by position nulls last, id) as rn
    from rooms where module_id = target_module and id <> internet_room
  )
  update rooms r set position = (case when ordered.rn >= 3 then ordered.rn + 1 else ordered.rn end)::int
  from ordered where r.id = ordered.id;
  update rooms set position = 3 where id = internet_room;
end
$migration$;
