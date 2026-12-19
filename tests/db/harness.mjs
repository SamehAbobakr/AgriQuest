// Local, ephemeral PostgreSQL harness (PGlite / WASM Postgres) for validating SQL migrations and RPC behavior.
// It emulates the tiny part of Supabase our migrations touch: auth schema, auth.users, auth.uid(),
// and the anon / authenticated / service_role database roles. It is NOT a replacement for a staged
// Supabase project test, but it runs the real SQL and real PL/pgSQL in-process.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');

const BOOTSTRAP = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users(
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase's public-schema default privileges: API roles get table/sequence/function grants,
-- and RLS policies (plus explicit revokes in the migrations) decide what is actually allowed.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function migrationFiles() {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  return files;
}

/**
 * Boot an in-memory database and optionally apply every migration (001..latest).
 * @param {{ migrate?: boolean, only?: string[] }} opts
 */
// The content migrations 023+ (now inside the squashed 000 baseline) were written against the live site's
// existing rooms. A clean database needs two minimal content rows (one livestock-facility room and one
// power-machinery path/room) so those migrations can find their targets. This is only test fixture content;
// the baseline carries a marker comment where it is injected.
const FIXTURE_MARKER = '-- @test-harness-content-fixture';
const CONTENT_FIXTURE = `
do $$
declare p uuid; r uuid; p2 uuid;
begin
  insert into paths(slug, name_ar, published, difficulty, access_status, position)
    values ('fixture-power', 'هندسة القوى والآلات', true, 'medium', 'open', 1) returning id into p;
  insert into rooms(path_id, slug, title, description, difficulty, est_minutes, completion_points, published, position)
    values (p, 'agri-eng-power-machinery', 'هندسة القوى والآلات', 'fixture', 'medium', 30, 20, true, 1) returning id into r;
  insert into rooms(slug, title, description, difficulty, est_minutes, completion_points, published, position)
    values ('fixture-livestock', 'منشآت الإنتاج الحيواني', 'fixture', 'easy', 20, 20, true, 2);
  insert into paths(slug, name_ar, published, difficulty, access_status, position)
    values ('fixture-food', 'هندسة تصنيع المنتجات الزراعية', false, 'easy', 'open', 2) returning id into p2;
  insert into rooms(path_id, slug, title, description, difficulty, est_minutes, completion_points, published, position)
    values (p2, 'agri-eng-food-processing', 'هندسة تصنيع المنتجات الزراعية', 'fixture', 'easy', 30, 20, true, 3);
  -- Target room for 058 (discover-path missions). Synthetic test fixture only.
  insert into rooms(slug, title, description, difficulty, est_minutes, completion_points, published, position)
    values ('fixture-discover-path', 'اكتشف مسارك التعليمي', 'fixture', 'easy', 20, 20, true, 4);
  -- Target paths for 044 (computer fundamentals shared module). Synthetic test fixtures only.
  insert into paths(slug, name_ar, published, difficulty, access_status, position)
    values ('agriculture-level-1', 'أساسيات الزراعة 1', true, 'easy', 'open', 3),
           ('agri-eng-level-1', 'أساسيات الهندسة الزراعية 1', true, 'easy', 'open', 4);
end $$;
`;

export async function createDb({ migrate = true, only = null } = {}) {
  const db = new PGlite();
  await db.exec(BOOTSTRAP);
  if (migrate) {
    const files = only ? only : await migrationFiles();
    for (const file of files) {
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        if (sql.includes(FIXTURE_MARKER)) {
          const [before, after] = sql.split(FIXTURE_MARKER);
          await db.exec(before);
          await db.exec(CONTENT_FIXTURE);
          await db.exec(after);
        } else {
          await db.exec(sql);
        }
      } catch (err) {
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }
  }
  return db;
}

export async function createAppDb(opts = {}) {
  return createDb(opts);
}

export async function setUser(db, uid) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || '']);
}

export async function asAnon(db, fn) {
  await setUser(db, '');
  await db.exec('set role anon');
  try { return await fn(); } finally { await db.exec('reset role'); }
}

export async function asUser(db, uid, fn) {
  await setUser(db, uid);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}

export async function asService(db, fn) {
  await setUser(db, '');
  await db.exec('set role service_role');
  try { return await fn(); } finally { await db.exec('reset role'); }
}

export async function closeDb(db) {
  await db.close();
}
