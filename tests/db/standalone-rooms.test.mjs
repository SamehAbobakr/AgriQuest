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
  const sql74 = await readFile(path.join(MIGRATIONS_DIR, '074_standalone_rooms.sql'), 'utf8');
  await db.exec(sql74);

  const dom = (await db.query("insert into domains(slug, name_ar, position, published) values ('agri-eng-standalone-test', 'الهندسة الزراعية', 9, true) returning id")).rows[0];
  const beforeOverview = (await asUser(db, U(1), async () => (await db.query('select * from paths_overview()')).rows));

  // Create a standalone room directly under the domain (path_id = null, module_id = null)
  const room = (await db.query(
    `insert into rooms(domain_id, path_id, module_id, slug, title, description, difficulty, est_minutes, completion_points, published)
     values ($1, null, null, 'standalone-tractor-basics', 'أساسيات الجرار الزراعي', 'غرفة مستقلة', 'easy', 20, 25, true)
     returning id, domain_id, path_id, module_id`,
    [dom.id]
  )).rows[0];

  assert.equal(room.domain_id, dom.id);
  assert.equal(room.path_id, null);
  assert.equal(room.module_id, null);

  const task = (await db.query(
    `insert into tasks(room_id, position, title, body, kind, points, main_answer)
     values ($1, 1, 'سؤال سريع', 'نص', 'question', 10, true) returning id`,
    [room.id]
  )).rows[0];
  await db.query(`insert into task_answers(task_id, answer) values ($1, 'ديزل')`, [task.id]);

  // Public (anon) can read published standalone room with its domain
  const pubRoom = (await asAnon(db, async () =>
    (await db.query('select r.slug, r.path_id, r.module_id, d.name_ar as domain_name from rooms r left join domains d on d.id = r.domain_id where r.id = $1', [room.id])).rows[0]
  ));
  assert.equal(pubRoom.slug, 'standalone-tractor-basics');
  assert.equal(pubRoom.path_id, null);
  assert.equal(pubRoom.domain_name, 'الهندسة الزراعية');

  // Learner can join, solve, complete room, and earn XP without affecting any path overview
  const res = await asUser(db, U(1), async () => {
    await db.query('select join_room($1)', [room.id]);
    const sub = (await db.query("select submit_answer($1, 'ديزل') as v", [task.id])).rows[0].v;
    const afterOverview = (await db.query('select * from paths_overview()')).rows;
    return { sub, afterOverview };
  });

  assert.equal(res.sub.correct, true);
  assert.equal(res.sub.room_completed, true);
  assert.equal(res.sub.points, 10);
  assert.deepEqual(res.afterOverview, beforeOverview, 'standalone room must not change path totals or progress');

  console.log('ok 074: standalone rooms under domain work cleanly without affecting paths');
} finally {
  await closeDb(db);
}
