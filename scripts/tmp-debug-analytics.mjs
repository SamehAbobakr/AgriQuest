import { createAppDb, closeDb, asUser, migrationFiles, MIGRATIONS_DIR } from '../tests/db/harness.mjs';
import { seedFixture, U } from '../tests/db/fixture.mjs';

const files = (await migrationFiles()).filter((f) => !f.startsWith('067_') && !f.startsWith('069_'));
const db = await createAppDb({ only: files });
try {
  await seedFixture(db);
  const cols = await db.query("select column_name from information_schema.columns where table_name = 'room_joins' order by ordinal_position");
  console.log('room_joins columns:', cols.rows.map((r) => r.column_name).join(', '));
  await db.query("update profiles set role = 'admin' where id = $1", [U(2)]);
  const start = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const end = new Date().toISOString().slice(0, 10);
  const res = await asUser(db, U(2), async () => db.query('select admin_analytics_report($1,$2) as v', [start, end]));
  console.log('OK', Object.keys(res.rows[0].v));
} catch (e) {
  const q = e.internalQuery || '';
  const p = e.position || 0;
  console.log('ERROR', e.code, e.message, 'pos', e.position, 'ipos', e.internalPosition);
  const query = e.internalQuery || '';
  const pos = e.internalPosition || e.position || 0;
  console.log(JSON.stringify(query.slice(Math.max(0, pos - 200), pos + 200)));
} finally {
  await closeDb(db);
}