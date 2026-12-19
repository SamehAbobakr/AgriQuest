import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, migrationFiles, MIGRATIONS_DIR, asUser, asAnon } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const db = await createAppDb({ only: (await migrationFiles()).filter((f) => !f.startsWith('049_') && !f.startsWith('050_') && !f.startsWith('051_')) });
await seedFixture(db);

const sql049 = await readFile(path.join(MIGRATIONS_DIR, '049_irrigation_water_sources.sql'), 'utf8');
await db.exec(sql049);

const room = (await db.query(`select id from rooms where slug = 'agri-eng-water-irrigation'`)).rows[0];
assert.ok(room, '049 created the irrigation room');

const loadTasks = async () => (await db.query(
  `select t.id, t.position, t.title, t.kind, t.lab_type, t.lab_config, t.points, t.hint,
          a.answer, a.lab_key, r.description
     from tasks t join task_answers a on a.task_id = t.id join rooms r on r.id = t.room_id
    where r.slug = 'agri-eng-water-irrigation'
    order by t.position`,
)).rows;

const tasks = await loadTasks();

assert.equal(tasks.length, 2, '049 created two tasks');
assert.equal(tasks[0].position, 1);
assert.equal(tasks[1].position, 2);
assert.equal(tasks[0].title, 'التحدي الأول: صورة البئر');
assert.equal(tasks[1].title, 'التحدي الثاني: المزرعة القريبة من الترعة');
assert.ok(!tasks.some((t) => t.title === 'التحدي الأول: اكتشف مصادر المياه'), 'old single-question task is replaced');

const t1 = tasks[0];
const t2 = tasks[1];
assert.equal(t1.kind, 'lab');
assert.equal(t1.lab_type, 'hotspots');
assert.equal(t1.points, 10);
assert.equal(t1.lab_config.image_url, '/labs/water-bore-well-pump.jpg');
assert.equal(t1.lab_config.prompts.length, 1);
assert.equal(t1.lab_config.prompts[0].id, 'groundwater');
assert.equal(t1.answer, 'AQ{water_source_01}');
const box = t1.lab_key.prompts.groundwater;
assert.ok(box.x < 50 && 50 < box.x + box.w && box.y < 50 && 50 < box.y + box.h, 'hotspot box contains the centre');
assert.match(t1.hint, /بئر|طلمبة/);
assert.match(t1.description, /مزرعة جديدة/);

assert.equal(t2.kind, 'lab');
assert.equal(t2.lab_type, 'multiple_choice');
assert.equal(t2.points, 10);
assert.equal(t2.lab_config.options.length, 3);
assert.equal(t2.lab_key.options.b.correct, true);
assert.equal(t2.lab_key.options.a.correct, false);
assert.equal(t2.lab_key.options.c.correct, false);
assert.equal(t2.answer, 'AQ{water_source_02}');
assert.match(t2.hint, /ترعة/);

await db.exec(sql049);
const again = await loadTasks();
assert.equal(again.length, 2, '049 is idempotent: no duplicate tasks');
assert.equal(again[0].id, t1.id);
assert.equal(again[1].id, t2.id);
assert.equal(again[0].position, 1);
assert.equal(again[1].position, 2);

const correct1 = await asUser(db, U(1), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [t1.id, JSON.stringify({ groundwater: { x: 50, y: 50 } })])).rows[0].v;
});
assert.equal(correct1.correct, true, 'tapping the centre groundwater hotspot is accepted');
assert.equal(correct1.flag, t1.answer);
assert.match(correct1.explanation, /جوفي|بئر/);

const wrong1 = await asUser(db, U(2), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [t1.id, JSON.stringify({ groundwater: { x: 5, y: 5 } })])).rows[0].v;
});
assert.equal(wrong1.correct, false, 'tapping outside the well hotspot is rejected');

const correct2 = await asUser(db, U(1), async () => {
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [t2.id, JSON.stringify({ selected: ['b'] })])).rows[0].v;
});
assert.equal(correct2.correct, true, 'surface water is accepted for the canal-side farm');
assert.equal(correct2.flag, t2.answer);
assert.match(correct2.explanation, /سطحي/);

const wrong2 = await asUser(db, U(2), async () => {
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [t2.id, JSON.stringify({ selected: ['a'] })])).rows[0].v;
});
assert.equal(wrong2.correct, false, 'groundwater is rejected for the canal-side farm');

let anonError;
try {
  await asAnon(db, async () => {
    await db.query('select submit_lab($1, $2::jsonb) as v', [t1.id, JSON.stringify({ groundwater: { x: 50, y: 50 } })]);
  });
} catch (error) {
  anonError = error;
}
assert.ok(anonError, 'anon is blocked from submitting the hotspot lab');
assert.equal(anonError.code, '42501', 'anon is blocked from submitting the hotspot lab');

const roomState = (await db.query(
  `select j.completed_at, coalesce(sum(l.points), 0) as ledger
     from room_joins j left join score_ledger l on l.user_id = j.user_id and l.room_id = j.room_id
    where j.user_id = $1 and j.room_id = $2
    group by j.completed_at`,
  [U(1), room.id],
)).rows[0];
assert.ok(roomState.completed_at, 'room is completed after both tasks');
assert.equal(Number(roomState.ledger), 40, 'two tasks (10 + 10) and room completion (20) are awarded once');

// Upgrade path: an existing single-question task (the old 049) is repurposed to task 2,
// and the new image-hotspot task is added as task 1.
{
  const db2 = await createAppDb({ only: (await migrationFiles()).filter((f) => !f.startsWith('049_') && !f.startsWith('050_') && !f.startsWith('051_')) });
  await seedFixture(db2);
  const room2 = (await db2.query(
    `insert into rooms(path_id, slug, title, description, difficulty, est_minutes, completion_points, position, published)
     values ((select id from paths where slug = 'agri-eng-level-1'), 'agri-eng-water-irrigation', 'هندسة نظم المياه والري', null, 'easy', 30, 20, 99, true)
     returning id`,
  )).rows[0];
  const oldTask = (await db2.query(
    `insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
     values ($1, 1, 'التحدي الأول: اكتشف مصادر المياه', 'قديم', 'lab', 10, 'قديم', 'multiple_choice',
       $2::jsonb)
     returning id`,
    [room2.id, JSON.stringify({ multiple: false, options: [
      { id: 'a', text: 'المياه الجوفية' },
      { id: 'b', text: 'المياه السطحية' },
      { id: 'c', text: 'مياه الأمطار' },
    ] })],
  )).rows[0];
  await db2.query(
    `insert into task_answers(task_id, answer, lab_key) values ($1, 'AQ{water_source_01}', $2::jsonb)`,
    [oldTask.id, JSON.stringify({
      options: { a: { correct: false }, b: { correct: true }, c: { correct: false } },
      explanation: 'قديم',
    })],
  );

  await db2.exec(sql049);
  const upgraded = (await db2.query(
    `select t.id, t.position, t.title, t.lab_type, a.answer
       from tasks t join task_answers a on a.task_id = t.id
      where t.room_id = $1
      order by t.position`,
    [room2.id],
  )).rows;
  assert.equal(upgraded.length, 2, 'upgrade keeps exactly two tasks');
  assert.equal(upgraded[0].lab_type, 'hotspots', 'upgrade adds the image-hotspot task first');
  assert.equal(upgraded[1].id, oldTask.id, 'upgrade repurposes the old MCQ task to second position');
  assert.equal(upgraded[1].lab_type, 'multiple_choice', 'repurposed task stays multiple choice');
  assert.equal(upgraded[1].answer, 'AQ{water_source_02}', 'repurposed task gets the new flag');
  await closeDb(db2);
}

console.log('ok   049 irrigation: hotspot task 1 (groundwater) + MCQ task 2 (surface water), flags, room completion');
await closeDb(db);