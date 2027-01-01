import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const file = '070_workshop_technology.sql';
const db = await createAppDb({ only: (await migrationFiles()).filter(f => f !== file && !f.startsWith('067_') && !f.startsWith('069_') && !f.startsWith('072_')) });
try {
  await seedFixture(db);
  const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const modules = (await db.query("select m.id, mp.position from modules m join module_paths mp on mp.module_id=m.id join paths p on p.id=mp.path_id where m.slug='agri-eng-workshop-technology' and p.slug='agri-eng-level-1'")).rows;
  assert.equal(modules.length, 1);
  assert.equal(modules[0].position, 3);
  const room = (await db.query("select id from rooms where slug='agri-eng-workshop-safety'")).rows[0];
  const tasks = (await db.query('select id, position, kind, lab_config from tasks where room_id=$1 order by position', [room.id])).rows;
  assert.deepEqual(tasks.map(t => t.position), [1,2,3,4,5]);
  assert.equal(tasks[4].lab_config.theme, 'workshop');
  const good = { raised:{x:60,y:12}, wires:{x:74,y:26}, sparks:{x:39,y:82}, eyes:{x:70,y:65} };
  async function check(uid, response) {
    return asUser(db, uid, async () => {
      await db.query('select join_room($1)', [room.id]);
      return (await db.query('select submit_lab($1,$2::jsonb) as v', [tasks[4].id, JSON.stringify(response)])).rows[0].v;
    });
  }
  assert.equal((await check(U(1), {})).correct, false);
  assert.equal((await check(U(2), {...good, eyes:{x:50,y:50}})).correct, false);
  const accepted = await check(U(3), good);
  assert.equal(accepted.correct, true);
  assert.equal(accepted.flag, 'QLX{WORKSHOP_SAFETY_INSPECTOR}');
  let blocked = false;
  try { await asAnon(db, () => db.query('select submit_lab($1,$2::jsonb)', [tasks[4].id, JSON.stringify(good)])); }
  catch (error) { blocked = error.code === '42501'; }
  assert.ok(blocked);
  console.log('ok 070: module, room, repeat migration and workshop hotspot validation');
} finally { await closeDb(db); }

