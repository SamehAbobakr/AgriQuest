import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '075_internet_task2_how_websites_work.sql' && !f.startsWith('067_') && !f.startsWith('069_')
);
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);

  // Use existing cf-internet-search room from baseline migrations
  let r = (await db.query("select id from rooms where slug = 'cf-internet-search'")).rows[0];
  if (!r) {
    r = (
      await db.query(
        `insert into rooms(slug, title, description, difficulty, est_minutes, completion_points, published)
         values ('cf-internet-search', 'الإنترنت والبحث', 'fixture', 'easy', 25, 20, true)
         returning id`
      )
    ).rows[0];
  } else {
    await db.query('update rooms set published = true where id = $1', [r.id]);
  }
  const hasT1 = (await db.query('select 1 from tasks where room_id=$1 and position=1', [r.id])).rows.length > 0;
  if (!hasT1) {
    await db.query(
      `insert into tasks(room_id, position, title, body, kind, points, main_answer)
       values ($1, 1, 'ما هو الإنترنت؟', 'محتوى المهمة 1', 'question', 10, false)`,
      [r.id]
    );
  }

  const sql75 = await readFile(path.join(MIGRATIONS_DIR, '075_internet_task2_how_websites_work.sql'), 'utf8');
  await db.exec(sql75);
  await db.exec(sql75); // idempotent

  const t2 = (
    await db.query('select id, title, body, points, main_answer from tasks where room_id=$1 and position=2', [r.id])
  ).rows[0];
  assert.equal(t2.title, 'كيف تعمل مواقع الويب؟');
  assert.equal(t2.points, 15);
  assert.equal(t2.main_answer, false);
  assert.ok(t2.body.includes('/labs/web-basics/client-server.webp'));
  assert.ok(t2.body.includes('/labs/web-basics/web-layers.webp'));
  assert.ok(t2.body.includes(':::animation'));
  assert.ok(t2.body.includes(':::cards'));

  // Extract animation JSON and validate it parses cleanly
  const m = t2.body.match(/:::animation\r?\n([\s\S]*?)\r?\n:::/);
  assert.ok(m, 'animation block must exist');
  const anim = JSON.parse(m[1]);
  assert.ok(anim.html.startsWith('<svg '));
  assert.ok(anim.css.includes('@keyframes'));
  assert.equal(anim.js, '');
  assert.equal(anim.loop, true);

  const qs = (
    await db.query('select id, position, prompt, kind from task_questions where task_id=$1 order by position', [t2.id])
  ).rows;
  assert.equal(qs.length, 3);

  // Verify answers work via submit_question and complete the task
  const res = await asUser(db, U(1), async () => {
    await db.query('select join_room($1)', [r.id]);
    const a1 = (await db.query("select submit_question($1, 'dns') as v", [qs[0].id])).rows[0].v;
    const a2 = (await db.query("select submit_question($1, '200') as v", [qs[1].id])).rows[0].v;
    const a3 = (await db.query("select submit_question($1, 'HTML') as v", [qs[2].id])).rows[0].v;
    return { a1, a2, a3 };
  });

  assert.equal(res.a1.correct, true);
  assert.equal(res.a2.correct, true);
  assert.equal(res.a3.correct, true);
  assert.equal(res.a3.task_completed, true);
  assert.equal(res.a3.points, 15);

  console.log('ok 075: Internet task 2 with 2 images, valid SVG animation, and 3 questions');
} finally {
  await closeDb(db);
}
