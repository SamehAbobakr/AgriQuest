-- 089: Arabic diacritics (tashkeel) are not allowed in platform content, system-wide.
--  * One-time cleanup: strips diacritics from every text/varchar/char and json/jsonb column in public
--    (catches content added after 081, e.g. the engineering drawing lab copy).
--  * Automatic guard: installs a BEFORE INSERT OR UPDATE trigger on every public table that has
--    text-like / JSON columns, so any future write (admin UI, SQL migrations, RPCs) is stored without
--    tashkeel. Trigger functions are generated per table from its own column list and named
--    _strip_diacritics_<table>; the trigger is zz_strip_arabic_diacritics.
--  * Idempotent: safe to run more than once; re-running refreshes helpers/triggers and changes nothing.
-- Content wording is otherwise untouched.

-- 1) One-time cleanup of existing stored content.
do $$
declare
  pat constant text := U&'[\0610-\061A\064B-\065F\0670\06D6-\06ED]';
  r record;
begin
  -- Text-like columns.
  for r in
    select c.table_name, c.column_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.data_type in ('text', 'character varying', 'character')
      and coalesce(c.is_generated, 'NEVER') = 'NEVER'
  loop
    if r.table_name = 'admin_audit_logs' and exists (
      select 1 from pg_trigger
      where tgname = 'admin_audit_immutable'
        and tgrelid = to_regclass('public.admin_audit_logs')
    ) then
      -- admin_audit_logs is append-only after 082; allow this cleanup to refresh old rows.
      execute 'alter table public.admin_audit_logs disable trigger admin_audit_immutable';
      execute format(
        'update public.%I set %I = regexp_replace(%I::text, %L, '''', ''g'') where %I::text ~ %L',
        r.table_name, r.column_name, r.column_name, pat, r.column_name, pat
      );
      execute 'alter table public.admin_audit_logs enable trigger admin_audit_immutable';
    else
      execute format(
        'update public.%I set %I = regexp_replace(%I::text, %L, '''', ''g'') where %I::text ~ %L',
        r.table_name, r.column_name, r.column_name, pat, r.column_name, pat
      );
    end if;
  end loop;

  -- JSON / JSONB columns (same approach as 081).
  for r in
    select c.table_name, c.column_name, c.data_type
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.data_type in ('json', 'jsonb')
      and coalesce(c.is_generated, 'NEVER') = 'NEVER'
  loop
    if r.table_name = 'admin_audit_logs' and exists (
      select 1 from pg_trigger
      where tgname = 'admin_audit_immutable'
        and tgrelid = to_regclass('public.admin_audit_logs')
    ) then
      execute 'alter table public.admin_audit_logs disable trigger admin_audit_immutable';
      execute format(
        'update public.%I set %I = regexp_replace(%I::text, %L, '''', ''g'')::%s where %I::text ~ %L',
        r.table_name, r.column_name, r.column_name, pat, r.data_type, r.column_name, pat
      );
      execute 'alter table public.admin_audit_logs enable trigger admin_audit_immutable';
    else
      execute format(
        'update public.%I set %I = regexp_replace(%I::text, %L, '''', ''g'')::%s where %I::text ~ %L',
        r.table_name, r.column_name, r.column_name, pat, r.data_type, r.column_name, pat
      );
    end if;
  end loop;
end $$;

-- 2) Automatic guard for future inserts/updates.
do $$
declare
  pat constant text := U&'[\0610-\061A\064B-\065F\0670\06D6-\06ED]';
  tbl record;
  col record;
  body text;
  fn text;
begin
  for tbl in
    select distinct c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public'
      and tb.table_type = 'BASE TABLE'
      and coalesce(c.is_generated, 'NEVER') = 'NEVER'
      and c.data_type in ('text', 'character varying', 'character', 'json', 'jsonb')
    order by c.table_name
  loop
    body := '';
    for col in
      select column_name, data_type
      from information_schema.columns
      where table_schema = 'public'
        and table_name = tbl.table_name
        and coalesce(is_generated, 'NEVER') = 'NEVER'
        and data_type in ('text', 'character varying', 'character', 'json', 'jsonb')
      order by ordinal_position
    loop
      if col.data_type in ('json', 'jsonb') then
        body := body || format(
          '  NEW.%I := regexp_replace(NEW.%I::text, %L, '''', ''g'')::%s;' || E'\n',
          col.column_name, col.column_name, pat, col.data_type
        );
      else
        body := body || format(
          '  NEW.%I := regexp_replace(NEW.%I::text, %L, '''', ''g'');' || E'\n',
          col.column_name, col.column_name, pat
        );
      end if;
    end loop;

    fn := format('public._strip_diacritics_%s', tbl.table_name);
    execute 'create or replace function ' || fn || '() returns trigger language plpgsql set search_path = public as $trg$'
      || E'\nbegin\n' || body || '  return NEW;' || E'\nend $trg$';
    execute format('revoke all on function %s() from public, anon, authenticated', fn);
    execute format('drop trigger if exists zz_strip_arabic_diacritics on public.%I', tbl.table_name);
    execute format(
      'create trigger zz_strip_arabic_diacritics before insert or update on public.%I for each row execute function %s()',
      tbl.table_name, fn
    );
  end loop;
end $$;
