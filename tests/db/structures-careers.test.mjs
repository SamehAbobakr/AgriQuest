// 065: A fifth (final) reading task is appended to the agricultural structures & environmental
// control room with «ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي وأين يعمل؟» (icon cards only,
// no photos/lab/graded questions), completed through the ack mechanism rendered as a
// reading-complete button. The four existing tasks stay untouched.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U, T } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => !f.startsWith('062_') && !f.startsWith('063_') && !f.startsWith('065_'),
);
const db = await createAppDb({ only: files });
await seedFixture(db);

// In the fixture DB the structures room is the single room matched by 023-025 (title like '%منش%').
const rooms = (await db.query(`select id, slug, title from rooms where title like '%منش%' order by id`)).rows;
assert.equal(rooms.length, 1, 'one structures room exists in the fixture');
const room = rooms[0];

// Simulate production state before 065: the room already has four tasks (positions 1..4).
const syntheticId = T(12);
await db.query(
  `insert into tasks(id, room_id, position, title, body, kind, points, main_answer)
   values ($1, $2, 1, 'مهمة تمهيدية للمنشآت', 'نص المهمة التمهيدية', 'question', 5, false)`,
  [syntheticId, room.id],
);
await db.query(`insert into task_answers(task_id, answer) values ($1, 'تمهيدي')`, [syntheticId]);

const selectTasks = () => db.query(
  `select id, position, title, body, kind, points, main_answer, lab_type, lab_config, image_url
     from tasks where room_id = $1 order by position, id`, [room.id],
);
const before = (await selectTasks()).rows;
assert.deepEqual(before.map((t) => t.position), [1, 2, 3, 4], 'four tasks exist before 065');
assert.equal(before[1].title, 'الشمس تتحول إلى طاقة');
assert.equal(before[2].title, 'أين يختبئ المحصول بعد الحصاد؟');
assert.equal(before[3].title, 'وراء أبواب مزارع الإنتاج الحيواني');

const sql = await readFile(path.join(MIGRATIONS_DIR, '065_structures_env_control_careers_cards.sql'), 'utf8');
await db.exec(sql);

const rows = (await selectTasks()).rows;
assert.equal(rows.length, 5, '065 adds one task (the fifth) without duplicating');
assert.deepEqual(rows.map((t) => t.position), [1, 2, 3, 4, 5], 'the new task is position 5');
assert.deepEqual(rows.slice(0, 4), before, 'the four existing tasks are untouched');
const t5 = rows[4];

assert.equal(t5.title, 'ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي وأين يعمل؟');
assert.equal(t5.kind, 'question');
assert.equal(t5.main_answer, false);
assert.equal(t5.points, 10, 'the final task mirrors the irrigation/power-machinery careers task (10 XP)');
assert.equal(t5.lab_type, null, 'the new task has no lab');
assert.equal(t5.lab_config, null);
assert.equal(t5.image_url, null);

const body = t5.body;
assert.ok(!body.includes('/labs/'), 'task 5 has no image/lab asset references');
assert.ok(!body.includes('!['), 'task 5 has no markdown images');
assert.ok(body.includes('## ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي؟'), 'intro heading present');
assert.ok(body.includes('## أولًا: المواد التي يدرسها (ماذا يدرس؟)'), 'study section present');
assert.ok(body.includes('## ثانيًا: الكورسات المطلوبة'), 'courses section present');
assert.ok(body.includes('## ثالثًا: أين يعمل الخريج؟ (المسارات المهنية)'), 'careers section present');
assert.ok(body.includes('## رابعًا: الدول المهتمة بالمجال'), 'countries section present');
assert.ok(body.includes('## الخلاصة'), 'conclusion section present');
assert.ok(body.includes('زر **«أنهيت قراءة المهمة»**'), 'body mentions the reading-complete button');
assert.equal((body.match(/^:::cards$/gm) || []).length, 3, 'three icon-card blocks (study, courses, careers)');
assert.equal((body.match(/^:::cards$/gm) || []).length, (body.match(/^:::$/gm) || []).length, 'every cards block is closed');
assert.equal((body.match(/^---$/gm) || []).length, 0, 'no stray horizontal rules inside card blocks');

// Study subjects (exactly 8 cards) - only facts from the video summary.
const studyBlock = body.split('## أولًا:')[1].split('## ثانيًا:')[0];
for (const topic of [
  'نظريات الإنشاءات', 'هندسة المنشآت الزراعية', 'البناء والتخطيط العمراني', 'المفاعلات الحيوية',
  'المخلفات الزراعية', 'الصوب الزراعية', 'الطاقة الشمسية', 'الاقتصاد',
]) assert.ok(studyBlock.includes(topic), `study card exists: ${topic}`);
assert.equal((studyBlock.match(/^- /gm) || []).length, 8, 'exactly 8 study cards');

// Courses (exactly 4 cards, including the 3D tools listed in the summary).
const coursesBlock = body.split('## ثانيًا:')[1].split('## ثالثًا:')[0];
for (const course of ['AutoCAD 2D', 'التصميم ثلاثي الأبعاد 3D', 'Revit', 'SketchUp', '3D Max', 'الصوب الزراعية', 'Solar Energy']) {
  assert.ok(coursesBlock.includes(course), `course card/tool exists: ${course}`);
}
assert.equal((coursesBlock.match(/^- /gm) || []).length, 4, 'exactly 4 course cards');

// Career paths (exactly 5 cards, the last one after experience/qualification).
const careersBlock = body.split('## ثالثًا:')[1].split('## رابعًا:')[0];
for (const career of [
  'مهندس مكتب فني للمنشآت الزراعية', 'مهندس موقع للمنشآت الزراعية',
  'مهندس تصميم وتنفيذ الصوب الزراعية', 'مهندس في مجال الطاقة الشمسية', 'مدرب في المجالات المتخصصة',
]) assert.ok(careersBlock.includes(career), `career card exists: ${career}`);
assert.equal((careersBlock.match(/^- /gm) || []).length, 5, 'exactly 5 career cards');
assert.ok(careersBlock.includes('بعد اكتساب الخبرة والتأهيل'), 'trainer card mentions experience and qualification');

// Countries table - Arab and global lists exactly as in the summary.
const countriesBlock = body.split('## رابعًا:')[1].split('## الخلاصة')[0];
for (const country of ['السعودية', 'السودان', 'المغرب', 'الجزائر', 'مصر', 'الإمارات']) {
  assert.ok(countriesBlock.includes(country), `Arab country mentioned: ${country}`);
}
for (const country of [
  'جنوب أفريقيا', 'الصين', 'الهند', 'فرنسا', 'تركيا', 'البرازيل',
  'كوريا الجنوبية', 'إندونيسيا', 'اليابان', 'روسيا', 'ألمانيا', 'أمريكا',
]) assert.ok(countriesBlock.includes(country), `global country mentioned: ${country}`);
// The old power-machinery countries must not leak into this summary (Iraq is not in this list).
assert.ok(!countriesBlock.includes('العراق'), 'Iraq is not in the structures summary');

// Conclusion repeats the summary's definition of the specialization.
assert.ok(body.includes('المخازن ومزارع الدواجن والمواشي والصوب'), 'conclusion mentions the structures');
assert.ok(body.includes('الهندسة الإنشائية والتصميم والطاقة المتجددة والتحكم البيئي'), 'conclusion names the fields combined');

// One ack row only, with the reading-complete placeholder.
const questions = (await db.query(
  `select q.id, q.position, q.prompt, q.placeholder, q.kind, q.letter_count, q.letter_counts, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [t5.id],
)).rows;
assert.equal(questions.length, 1, 'task 5 has only the ack row (no graded questions)');
const ack = questions[0];
assert.equal(ack.kind, 'ack');
assert.equal(ack.placeholder, 'content_done', 'placeholder selects the reading-complete button');
assert.equal(ack.letter_count, null);
assert.equal(ack.letter_counts, null, 'ack questions are exempt from letter counts');
assert.equal(ack.answer, 'ack');
assert.equal(ack.tolerance, null);

// A joined learner completes task 5 by pressing the reading-complete button (empty answer).
const u = U(9);
const join = () => asUser(db, u, () => db.query('select join_room($1)', [room.id]));
const ask = (qid, answer) => asUser(db, u, async () => (await db.query(
  'select submit_question($1, $2) as v', [qid, answer],
)).rows[0].v);
await join();
const beforeXp = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
const done = await ask(ack.id, '');
assert.equal(done.correct, true, 'empty answer is accepted for ack');
assert.equal(done.task_completed, true, 'task completes right after the ack question');
assert.equal(done.points, 10, 'task completion awards 10 XP');
assert.equal(done.room_completed, false, 'room is not completed while the first four tasks remain');
const afterXp = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
assert.equal(afterXp - beforeXp, 10, 'profile XP increases once by 10');
const ledger = (await db.query(
  `select count(*)::int n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task' and points = 10`,
  [u, t5.id],
)).rows[0].n;
assert.equal(ledger, 1, 'one score ledger row for task 5');

// Re-submitting does not double-award.
const again = await ask(ack.id, '');
assert.equal(again.already, true, 'repeat submit reports already completed');
assert.equal((await db.query('select xp from profiles where id = $1', [u])).rows[0].xp, afterXp);

// Anonymous cannot submit.
let anonError;
try {
  await asAnon(db, () => db.query('select submit_question($1, $2)', [ack.id, '']));
} catch (error) { anonError = error; }
assert.equal(anonError?.code, '42501', 'anon is blocked by execute privilege');

// Re-running 065 is idempotent: no new task, same id/position/body and a single ack question.
const bodyOnce = t5.body;
await db.query(
  `insert into task_questions(task_id, position, prompt, placeholder, kind)
   values ($1, 2, 'سؤال إضافي قديم', '____', 'text')`, [t5.id],
);
await db.exec(sql);
const rowsAgain = (await selectTasks()).rows;
assert.equal(rowsAgain.length, 5, '065 does not duplicate tasks on re-run');
assert.deepEqual(rowsAgain.map((t) => t.id), rows.map((t) => t.id), 'task ids stay the same');
assert.deepEqual(rowsAgain.map((t) => t.position), [1, 2, 3, 4, 5]);
assert.equal(rowsAgain[4].body, bodyOnce, 're-run keeps the same body');
const afterQs = (await db.query(
  `select q.id, q.placeholder, q.kind, a.answer from task_questions q
     join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [t5.id],
)).rows;
assert.equal(afterQs.length, 1, 're-run removes extra questions: task stays reading-only');
assert.equal(afterQs[0].placeholder, 'content_done');
assert.equal(afterQs[0].kind, 'ack');
assert.equal(afterQs[0].answer, 'ack');

// Re-running after an admin edit of the title still finds the task by its intro heading.
await db.query(`update tasks set title = 'عنوان مؤقت', body = $1 where id = $2`, [bodyOnce, t5.id]);
await db.exec(sql);
const rowsEdited = (await selectTasks()).rows;
assert.equal(rowsEdited.length, 5, 'selector falls back to the intro heading without duplicating');
assert.equal(rowsEdited[4].id, t5.id);
assert.equal(rowsEdited[4].title, 'ماذا يدرس مهندس المنشآت الزراعية والتحكم البيئي وأين يعمل؟');

console.log('ok   065 structures & environmental-control careers cards task: appended as task 5, cards only, reading ack completes with 10 XP, idempotent, anon blocked');
await closeDb(db);
