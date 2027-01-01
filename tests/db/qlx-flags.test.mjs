// 088: every flag uses the QLX{...} prefix, Arabic diacritics are stripped from flags,
// the normalisation is automatic on writes, and submit_answer / submit_question / submit_lab
// reveal and accept the canonical QLX flag (legacy AQ{...} input still matches).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U, T } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '088_qlx_flags.sql'
    && f !== '089_no_arabic_diacritics.sql'
    && !f.startsWith('067_') && !f.startsWith('069_')
    && !f.startsWith('084_') && !f.startsWith('085_')
);
const db = await createAppDb({ only: files });
const sql = await readFile(path.join(MIGRATIONS_DIR, '088_qlx_flags.sql'), 'utf8');
const marked = '\u0645\u064f\u0647\u064e\u0646\u0652\u062f\u0650\u0633'; // مُهَنْدِس
const plain = '\u0645\u0647\u0646\u062f\u0633'; // مهندس

try {
  await seedFixture(db);

  // Existing records created before 088: legacy prefixes + tashkeel in flags/completions.
  const flagTask = (await db.query(
    `insert into tasks(room_id, position, title, body, kind, points, main_answer)
     values ((select id from rooms where slug = 'room-1'), 9, 'flag task', 'body', 'flag', 5, true) returning id`
  )).rows[0];
  await db.query('insert into task_answers(task_id, answer) values ($1, $2)', [flagTask.id, `AQ{${marked}}`]);

  const lab = (await db.query(
    `insert into tasks(room_id, position, title, body, kind, points, main_answer, lab_type, lab_config)
     values ((select id from rooms where slug = 'room-1'), 10, 'lab task', 'body', 'lab', 10, true, 'multiple_choice',
             $1::jsonb) returning id`,
    [JSON.stringify({ flag: true, options: { a: { correct: true }, b: { correct: false } } })]
  )).rows[0];
  await db.query(
    'insert into task_answers(task_id, answer, lab_key) values ($1, $2, $3::jsonb)',
    [lab.id, 'AQ{LAB_FLAG}', JSON.stringify({ options: { a: { correct: true }, b: { correct: false } } })]
  );

  const q = (await db.query(
    `insert into task_questions(task_id, position, prompt, kind)
     values ($1, 5, 'ما العلم؟', 'flag') returning id`,
    [T(1)]
  )).rows[0];
  await db.query('insert into task_question_answers(question_id, answer) values ($1, $2)', [q.id, `AQ{${marked}}`]);
  await db.query(
    'insert into question_completions(user_id, question_id, answer) values ($1, $2, $3)',
    [U(5), q.id, `AQ{${marked}}`]
  );

  await db.exec(sql);
  await db.exec(sql); // idempotent

  // Stored flags are QLX{...} with no tashkeel.
  const answers = (await db.query('select task_id, answer from task_answers')).rows;
  const byTask = Object.fromEntries(answers.map((r) => [r.task_id, r.answer]));
  assert.equal(byTask[T(2)], 'QLX{fixture_two}', 'fixture flag 2 migrated');
  assert.equal(byTask[T(5)], 'QLX{fixture_five}', 'fixture flag 5 migrated');
  assert.equal(byTask[T(7)], 'QLX{fixture_seven}', 'fixture flag 7 migrated');
  assert.equal(byTask[flagTask.id], `QLX{${plain}}`, 'tashkeel stripped from task flag');
  assert.equal(byTask[lab.id], 'QLX{LAB_FLAG}', 'lab flag migrated');
  assert.ok(answers.every((r) => !/(^|[^A-Z])AQ\{/.test(r.answer)), 'no AQ{ flags remain');

  const qa = (await db.query(
    'select a.answer, q.letter_count from task_question_answers a join task_questions q on q.id = a.question_id where a.question_id = $1',
    [q.id]
  )).rows[0];
  assert.equal(qa.answer, `QLX{${plain}}`, 'flag question answer migrated without tashkeel');
  assert.equal(qa.letter_count, `QLX{${plain}}`.length, 'flag question letter count recomputed for QLX');
  const comp = (await db.query('select answer from question_completions where question_id = $1', [q.id])).rows[0];
  assert.equal(comp.answer, `QLX{${plain}}`, 'stored completion migrated');

  // Trigger keeps future writes canonical (legacy prefix, diacritics).
  const triggerTask = (await db.query(
    `insert into tasks(room_id, position, title, body, kind, points, main_answer)
     values ((select id from rooms where slug = 'room-1'), 11, 'trigger task', 'body', 'flag', 5, true) returning id`
  )).rows[0];
  await db.query('insert into task_answers(task_id, answer) values ($1, $2)', [triggerTask.id, 'AGRI{new_flag}']);
  assert.equal((await db.query('select answer from task_answers where task_id = $1', [triggerTask.id])).rows[0].answer, 'QLX{new_flag}');
  await db.query('update task_answers set answer = $2 where task_id = $1', [triggerTask.id, `AQ{\u0628\u0650\u0646\u064e\u0627\u0621}`]);
  assert.equal((await db.query('select answer from task_answers where task_id = $1', [triggerTask.id])).rows[0].answer, 'QLX{\u0628\u0646\u0627\u0621}');

  // submit_answer accepts canonical QLX, legacy AQ and diacritics for the same flag.
  const a1 = await asUser(db, U(2), async () => {
    const r = await db.query('select submit_answer($1, $2) as v', [flagTask.id, `QLX{${plain}}`]);
    return r.rows[0].v;
  });
  assert.equal(a1.correct, true, 'submit_answer accepts QLX{...}');
  const a2 = await asUser(db, U(6), async () => {
    const r = await db.query('select submit_answer($1, $2) as v', [flagTask.id, `AQ{${marked}}`]);
    return r.rows[0].v;
  });
  assert.equal(a2.correct, true, 'submit_answer normalises legacy prefix and tashkeel');
  const a3 = await asUser(db, U(5), async () => {
    const r = await db.query('select submit_answer($1, $2) as v', [flagTask.id, 'QLX{WRONG}']);
    return r.rows[0].v;
  });
  assert.equal(a3.correct, false, 'wrong flag rejected');

  // submit_lab reveals the migrated QLX flag, then submit_answer completes the task.
  const labRes = await asUser(db, U(5), async () => {
    const r = await db.query('select submit_lab($1, $2::jsonb) as v', [lab.id, JSON.stringify({ selected: ['a'] })]);
    return r.rows[0].v;
  });
  assert.equal(labRes.correct, true);
  assert.equal(labRes.flag, 'QLX{LAB_FLAG}', 'submit_lab reveals QLX flag');
  const labSubmit = await asUser(db, U(5), async () => {
    const r = await db.query('select submit_answer($1, $2) as v', [lab.id, 'QLX{LAB_FLAG}']);
    return r.rows[0].v;
  });
  assert.equal(labSubmit.correct, true, 'revealed QLX flag accepted by submit_answer');

  // submit_question accepts the canonical flag (and legacy / diacritics) after the letter-count gate.
  const q1 = await asUser(db, U(2), async () => {
    const r = await db.query('select submit_question($1, $2) as v', [q.id, `QLX{${plain}}`]);
    return r.rows[0].v;
  });
  assert.equal(q1.correct, true, 'submit_question accepts QLX flag question answer');
  const q2 = await asUser(db, U(6), async () => {
    const r = await db.query('select submit_question($1, $2) as v', [q.id, `AQ{${marked}}`]);
    return r.rows[0].v;
  });
  assert.equal(q2.correct, true, 'submit_question normalises legacy prefix + diacritics in the length gate');
  const qDone = (await db.query('select answer from question_completions where question_id = $1 and user_id = $2', [q.id, U(2)])).rows[0];
  assert.equal(qDone.answer, `QLX{${plain}}`, 'completion stores canonical flag');

  console.log('ok 088: flags migrated to QLX{...}, tashkeel stripped, trigger + submit_answer/submit_question/submit_lab canonical, idempotent');
} finally {
  await closeDb(db);
}
