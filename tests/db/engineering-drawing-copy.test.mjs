// 087: refreshes task 4 copy in engineering-drawing-tools (concise body, clearer hints,
// set-square description) without touching tasks 1-3, the flag or the answer key.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '086_engineering_drawing_lab.sql'
    && f !== '087_engineering_drawing_copy.sql'
    && !f.startsWith('067_') && !f.startsWith('069_')
    && !f.startsWith('084_') && !f.startsWith('085_')
);
const db = await createAppDb({ only: files });
const sql86 = await readFile(path.join(MIGRATIONS_DIR, '086_engineering_drawing_lab.sql'), 'utf8');
const sql87 = await readFile(path.join(MIGRATIONS_DIR, '087_engineering_drawing_copy.sql'), 'utf8');

try {
  await seedFixture(db);

  // No-op on a clean DB without the room.
  await db.exec(sql87);

  const room = (await db.query(
    `insert into rooms(slug, title, description, difficulty, est_minutes, completion_points, published, position, access_status)
     values ('engineering-drawing-tools', 'أدوات ومبادئ الرسم الهندسي', 'وصف', 'easy', 30, 20, true, 1, 'open') returning id`
  )).rows[0];
  const legacy = [];
  for (const [pos, title, kind, points] of [[1, 'مقدمة', 'question', 5], [2, 'أدوات الرسم الهندسي', 'question', 20], [3, 'أساسيات اللوحة الهندسية', 'question', 10]]) {
    const t = (await db.query(
      'insert into tasks(room_id, position, title, body, hint, kind, points, main_answer) values ($1,$2,$3,$4,$5,$6,$7,false) returning id',
      [room.id, pos, title, `متن ${pos}`, `تلميح ${pos}`, kind, points]
    )).rows[0];
    await db.query('insert into task_answers(task_id, answer) values ($1,$2)', [t.id, `ans${pos}`]);
    legacy.push(t.id);
  }

  // Room exists but no task 4 yet: 087 must no-op, not fail.
  await db.exec(sql87);

  await db.exec(sql86);
  const before = {
    legacy: (await db.query('select id, position, title, body, hint, kind, points, lab_type, lab_config from tasks where room_id=$1 and position<=3 order by position', [room.id])).rows,
    task4: (await db.query('select id, title, kind, points, main_answer, lab_type, answer, lab_key from tasks t join task_answers a on a.task_id=t.id where t.room_id=$1 and t.position=4', [room.id])).rows[0],
  };

  await db.exec(sql87);
  await db.exec(sql87); // idempotent

  const afterLegacy = (await db.query('select id, position, title, body, hint, kind, points, lab_type, lab_config from tasks where room_id=$1 and position<=3 order by position', [room.id])).rows;
  assert.deepEqual(afterLegacy, before.legacy, 'tasks 1-3 must remain untouched');

  const t4 = (await db.query('select * from tasks where room_id=$1 and position=4', [room.id])).rows;
  assert.equal(t4.length, 1, 'no duplicate task 4');
  const t = t4[0];
  assert.equal(t.title, before.task4.title);
  assert.equal(t.kind, 'lab');
  assert.equal(t.points, 100);
  assert.equal(t.main_answer, true);
  assert.equal(t.lab_type, 'engineering_drawing');
  assert.equal(t.lab_config.flag, true);
  assert.ok(t.body.includes('التحقق النهائي وإصدار العلم'), 'body keeps only the completion step');
  assert.ok(!t.body.includes('مراحل اللاب'), 'duplicated stage list removed from task body');
  assert.ok(!t.body.includes('كيف تنجز المهمة'), 'duplicated how-to removed from task body');
  assert.equal(t.lab_config.stages.find((s) => s.id === 'lines').intro, 'اختر الأداة المطلوبة لكل خط، ثم ارسمه على الورقة بالسحب.');
  assert.equal(t.lab_config.stages.find((s) => s.id === 'shapes').intro, 'اختر الأداة المطلوبة لكل شكل، ثم ارسمه على الورقة بالسحب.');
  assert.ok(t.lab_config.tools.find((x) => x.id === 'set_square').desc.includes('90°'), 'set square description mentions standard angles');
  assert.ok(t.lab_config.line_tasks.find((x) => x.id === 'vertical').hint.includes('بالمثلث'));
  assert.ok(t.lab_config.shape_tasks.find((x) => x.id === 'circle').hint.includes('بالفرجار'));
  assert.ok(!JSON.stringify(t.lab_config).includes('DRAWING_BOARD_READY'), 'flag must not leak into lab_config');

  const key = (await db.query('select answer, lab_key from task_answers where task_id=$1', [t.id])).rows[0];
  assert.equal(key.answer, 'QLX{DRAWING_BOARD_READY}');
  assert.deepEqual(key.lab_key, before.task4.lab_key, 'answer key and flag untouched');

  console.log('ok 087: task 4 copy refreshed, hints clarified, flag/key and tasks 1-3 untouched, idempotent, clean no-op');
} finally {
  await closeDb(db);
}
