import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter((f) => !f.startsWith('067_') && !f.startsWith('069_'));
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);
  // Idempotency check
  const sql77 = await readFile(path.join(MIGRATIONS_DIR, '077_analytics_tracking.sql'), 'utf8');
  await db.exec(sql77);

  // 1) Anonymous visitor records a marketing landing page view with UTM params
  await asAnon(db, () =>
    db.query(
      `select track_event('page_view','v_anon_12345','s_1','/','facebook.com','facebook','social','launch_2027','ad1',null,'mobile','{}'::jsonb)`
    )
  );

  // 2) Signed-in learner records login & room_join (user_id automatically derived from auth.uid())
  await asUser(db, U(1), () =>
    db.query(
      `select track_event('sign_up','v_user_12345','s_2','/login',null,'facebook','social','launch_2027',null,null,'mobile','{"method":"email"}'::jsonb)`
    )
  );
  await asUser(db, U(1), () =>
    db.query(
      `select track_event('room_join','v_user_12345','s_2','/rooms/demo',null,'facebook','social','launch_2027',null,null,'mobile','{"room":"demo"}'::jsonb)`
    )
  );

  // 3) Invalid event name is silently ignored
  await asAnon(db, () =>
    db.query(`select track_event('evil_event','v_anon_12345')`)
  );

  // 4) Non-admin & anon CANNOT read analytics_report or analytics_events
  let anonBlocked = false;
  try {
    await asAnon(db, () => db.query('select analytics_report(30)'));
  } catch (e) {
    anonBlocked = e.code === '42501';
  }
  assert.ok(anonBlocked, 'anon must be blocked from analytics_report');

  let userBlocked = false;
  try {
    await asUser(db, U(1), () => db.query('select analytics_report(30)'));
  } catch (e) {
    userBlocked = /forbidden/.test(e.message);
  }
  assert.ok(userBlocked, 'non-admin user must be blocked from analytics_report');

  // 5) Admin gets full accurate report
  await db.query("update profiles set role = 'admin' where id = $1", [U(2)]);
  const rep = await asUser(db, U(2), async () => (await db.query('select analytics_report(30) as v')).rows[0].v);

  assert.equal(Number(rep.totals.visitors), 2);
  assert.equal(Number(rep.totals.signed_in_users), 1);
  assert.equal(Number(rep.totals.page_views), 1);
  assert.equal(Number(rep.totals.sign_ups), 1);
  assert.equal(Number(rep.totals.room_joins), 1);
  assert.equal(rep.sources[0].source, 'facebook');
  assert.equal(rep.campaigns[0].campaign, 'launch_2027');
  assert.equal(rep.devices[0].device, 'mobile');
  assert.equal(rep.recent.length, 3);

  console.log('ok 077: analytics tracking, UTM attribution, RLS isolation, and admin report verified');
} finally {
  await closeDb(db);
}
