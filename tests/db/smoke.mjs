// Smoke test: apply every SQL migration in order on a clean PGlite database.
import { createAppDb, migrationFiles, closeDb } from './harness.mjs';

const files = await migrationFiles();
const db = await createAppDb();
const { rows } = await db.query("select count(*)::int as n from information_schema.tables where table_schema='public'");
console.log(`Applied ${files.length} migrations; public tables: ${rows[0].n}`);
const fns = await db.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'");
console.log(`Public functions: ${fns.rows[0].n}`);
await closeDb(db);

