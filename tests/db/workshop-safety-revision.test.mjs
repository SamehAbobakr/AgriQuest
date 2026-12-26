import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(f => !/^(067|069|070|071|072)_/.test(f));
const db = await createAppDb({ only: files });
try {
  await seedFixture(db);
  const run = async file => db.exec(await readFile(path.join(MIGRATIONS_DIR, file), 'utf8'));
  await run('070_workshop_technology.sql');
  const before = (await db.query("select id from tasks where room_id=(select id from rooms where slug='agri-eng-workshop-safety') order by position")).rows;
  await run('072_workshop_safety_revision.sql');
  await run('072_workshop_safety_revision.sql');
  const room = (await db.query("select id from rooms where slug='agri-eng-workshop-safety'")).rows[0];
  const tasks = (await db.query('select id,body,lab_config from tasks where room_id=$1 order by position', [room.id])).rows;
  assert.deepEqual(tasks.map(t => t.id), before.map(t => t.id));
  assert.equal(tasks[4].lab_config.theme, 'workshop-inspection-v2');
  assert.ok(tasks.every(t => !t.body.includes('workshop-zones.webp')));
  const good = { wheel:{x:65,y:55}, wire:{x:55,y:55}, spark:{x:70,y:70}, eye:{x:42,y:28}, decisions:{wheel:'a',wire:'b',spark:'c',eye:'b'} };
  async function check(uid, response) {
    return asUser(db, uid, async () => {
      await db.query('select join_room($1)', [room.id]);
      return (await db.query('select submit_lab($1,$2::jsonb) as v', [tasks[4].id, JSON.stringify(response)])).rows[0].v;
    });
  }
  assert.equal((await check(U(1), {})).correct, false);
  assert.equal((await check(U(2), {...good, decisions:{...good.decisions, wire:'a'}})).correct, false);
  assert.equal((await check(U(3), {...good, eye:{x:0,y:0}})).correct, false);
  const result = await check(U(4), good);
  assert.equal(result.correct, true);
  assert.equal(result.flag, 'AQ{WORKSHOP_SAFETY_INSPECTOR}');
  console.log('ok 072: preserved tasks, repeat migration and scenario validation');
} finally { await closeDb(db); }
