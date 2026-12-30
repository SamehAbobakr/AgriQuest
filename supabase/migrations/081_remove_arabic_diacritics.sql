-- 081: Remove Arabic diacritics (tashkeel) from stored platform content.
--  * Covers text/varchar/char columns and string values inside json/jsonb columns in public tables.
--  * Keeps the wording intact (only fatha/damma/kasra/shadda/sukun/tanween/dagger alef etc. are removed).
--  * Idempotent: running it again changes nothing.
-- @production-content (no UI strings; safe to run more than once)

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
    execute format(
      'update %I.%I set %I = regexp_replace(%I::text, %L, '''', ''g'') where %I::text ~ %L',
      'public', r.table_name, r.column_name, r.column_name, pat, r.column_name, pat
    );
  end loop;

  -- JSON / JSONB columns: strip diacritics inside their serialized text (values; keys are unchanged in practice).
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
    execute format(
      'update %I.%I set %I = regexp_replace(%I::text, %L, '''', ''g'')::%s where %I::text ~ %L',
      'public', r.table_name, r.column_name, r.column_name, pat, r.data_type, r.column_name, pat
    );
  end loop;
end $$;
