import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter((f) => !f.startsWith('067_') && !f.startsWith('069_'));
const db = await createAppDb({ only: files });

const today = new Date();
const toISO = (d) => d.toISOString().slice(0, 10);
const start = toISO(new Date(today.getTime() - 29 * 86400000));
const end = toISO(today);

async function reportAsAdmin(opts = {}) {
  return asUser(db, U(2), async () => {
    const { rows } = await db.query('select admin_analytics_report($1, $2, $3, $4, $5, $6) as v', [
      opts.start ?? start, opts.end ?? end, opts.path ?? null, opts.module ?? null, opts.room ?? null, opts.kind ?? null,
    ]);
    return rows[0].v;
  });
}

try {
  await seedFixture(db);

  // Non-admin cannot read the dashboard.
  let blocked = false;
  try {
    await asUser(db, U(1), async () => db.query('select admin_analytics_report($1, $2)', [start, end]));
  } catch (e) {
    blocked = /forbidden/.test(e.message);
  }
  assert.ok(blocked, 'non-admin must be blocked from admin_analytics_report');

  let anonBlocked = false;
  try {
    await asAnon(db, async () => db.query('select admin_analytics_report($1, $2)', [start, end]));
  } catch (e) {
    anonBlocked = e.code === '42501';
  }
  assert.ok(anonBlocked, 'anon must be blocked from admin_analytics_report');

  await db.query("update profiles set role = 'admin' where id = $1", [U(2)]);

  // Idempotency: applying the migration twice must not fail.
  const migration = await readFile(path.join(MIGRATIONS_DIR, '083_analytics_dashboard.sql'), 'utf8');
  await db.exec(migration);

  const rep = await reportAsAdmin();
  assert.equal(rep.ok, true);
  assert.equal(rep.meta.days, 30);
  assert.equal(Object.keys(rep.kpis).length, 10);
  assert.ok(Number(rep.kpis.total_registered.value) >= 9);
  assert.ok(Number(rep.kpis.attempts.value) > 0);
  assert.ok(Array.isArray(rep.learning.paths) && rep.learning.paths.length > 0);
  assert.equal(rep.learning.funnel.length, 6);
  assert.ok(rep.learning.funnel.every((s) => Number.isFinite(s.fromFirst) && s.fromFirst >= 0 && s.fromFirst <= 1));
  assert.ok(Array.isArray(rep.tasks.tasks));
  assert.ok(rep.tasks.summary.attempts > 0);
  assert.ok(rep.tasks.summary.success >= 0 && rep.tasks.summary.success <= 1);
  assert.ok(Array.isArray(rep.engagement.daily));
  assert.ok(Array.isArray(rep.insights));
  assert.ok(rep.tables.usersTop.length > 0);

  // No email addresses or secrets in the payload.
  const raw = JSON.stringify(rep);
  assert.ok(!raw.includes('@example.test'), 'dashboard payload must not include emails');
  assert.ok(!/"password"|"service_role"|"access_token"/i.test(raw), 'dashboard payload must not include secrets');

  // Path filter changes scope and narrows the learning rows.
  const pathId = rep.learning.paths[0].id;
  const scoped = await reportAsAdmin({ path: pathId });
  assert.equal(scoped.meta.scope.path, pathId);
  assert.ok(scoped.learning.paths.every((p) => p.id === pathId));

  // Custom empty range returns zeros instead of estimates.
  const empty = await reportAsAdmin({ start: '2020-01-01', end: '2020-01-02' });
  assert.equal(empty.meta.days, 2);
  assert.equal(Number(empty.kpis.total_registered.value), 9);
  assert.equal(Number(empty.kpis.attempts.value), 0);
  assert.equal(Number(empty.kpis.new_users.value), 0);

  // Invalid range is rejected.
  await assert.rejects(
    () => asUser(db, U(2), async () => db.query('select admin_analytics_report($1, $2)', ['2020-02-01', '2020-01-01'])),
    /invalid_range/
  );

  // Paginated user directory: stable total, bounded page, sorting works.
  const page1 = await asUser(db, U(2), async () => {
    const { rows } = await db.query(
      'select admin_analytics_users_page($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as r',
      [start, end, null, null, null, null, '', 'activity', 'desc', 2, 0]
    );
    return rows[0].r;
  });
  assert.ok(page1.meta.total >= 9);
  assert.equal(page1.users.length, 2);
  assert.ok(page1.users.every((u) => !u.email));

  const page2 = await asUser(db, U(2), async () => {
    const { rows } = await db.query(
      'select admin_analytics_users_page($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as r',
      [start, end, null, null, null, null, '', 'activity', 'desc', 2, 2]
    );
    return rows[0].r;
  });
  assert.equal(page2.meta.offset, 2);
  assert.equal(page2.meta.total, page1.meta.total);
  assert.ok(page2.users.length <= 2);

  const searched = await asUser(db, U(2), async () => {
    const { rows } = await db.query(
      'select admin_analytics_users_page($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as r',
      [start, end, null, null, null, null, 'charlie', 'xp', 'desc', 2, 0]
    );
    return rows[0].r;
  });
  assert.equal(searched.meta.total, 1);
  assert.equal(searched.users.length, 1);
  assert.equal(searched.users[0].username, 'charlie');

  const sorted = await asUser(db, U(2), async () => {
    const { rows } = await db.query(
      'select admin_analytics_users_page($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as r',
      [start, end, null, null, null, null, '', 'xp', 'desc', 2, 0]
    );
    return rows[0].r;
  });
  assert.equal(sorted.users[0].xp, 1800);
  assert.equal(sorted.users[1].xp, 1500);

  console.log('ok 083: admin analytics aggregates, RLS, filters, pagination, and PII exclusion verified');
} finally {
  await closeDb(db);
}