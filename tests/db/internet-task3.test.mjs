import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '076_internet_task3_browsers_search.sql' && !f.startsWith('067_') && !f.startsWith('069_')
);
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);

  const r = (await db.query("select id from rooms where slug = 'cf-internet-search'")).rows[0];
  await db.query('update rooms set published = true where id = $1', [r.id]);

  const sql76 = await readFile(path.join(MIGRATIONS_DIR, '076_internet_task3_browsers_search.sql'), 'utf8');
  await db.exec(sql76);
  await db.exec(sql76); // idempotent

  const t3 = (
    await db.query('select id, title, body, points, main_answer from tasks where room_id=$1 and position=3', [r.id])
  ).rows[0];
  assert.equal(t3.title, 'المتصفحات ومحركات البحث');
  assert.equal(t3.points, 15);
  assert.equal(t3.main_answer, false);
  assert.ok(t3.body.includes('/labs/web-basics/browser-ui.webp'));
  assert.ok(t3.body.includes('/labs/web-basics/search-engine.webp'));
  assert.ok(t3.body.includes(':::animation'));
  assert.ok(t3.body.includes(':::cards'));

  const m = t3.body.match(/:::animation\r?\n([\s\S]*?)\r?\n:::/);
  assert.ok(m, 'animation block must exist');
  const anim = JSON.parse(m[1]);
  assert.ok(anim.html.startsWith('<svg '));
  assert.ok(anim.css.includes('@keyframes'));
  assert.equal(anim.js, '');
  assert.equal(anim.loop, true);

  const qs = (
    await db.query('select id, position, prompt, kind from task_questions where task_id=$1 order by position', [t3.id])
  ).rows;
  assert.equal(qs.length, 3);

  const res = await asUser(db, U(1), async () => {
    await db.query('select join_room($1)', [r.id]);
    const a1 = (await db.query("select submit_question($1, 'المتصفح') as v", [qs[0].id])).rows[0].v;
    const a2 = (await db.query("select submit_question($1, 'الزحف') as v", [qs[1].id])).rows[0].v;
    const a3 = (await db.query("select submit_question($1, 'الفهرسة') as v", [qs[2].id])).rows[0].v;
    return { a1, a2, a3 };
  });

  assert.equal(res.a1.correct, true);
  assert.equal(res.a2.correct, true);
  assert.equal(res.a3.correct, true);
  assert.equal(res.a3.task_completed, true);
  assert.equal(res.a3.points, 15);

  console.log('ok 076: Internet task 3 with 2 images, valid SVG animation, and 3 questions');
} finally {
  await closeDb(db);
}
