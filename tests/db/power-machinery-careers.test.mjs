// 064: The final conclusion task in the power-machinery room is replaced in place with
// «ماذا يدرس مهندس القوى والآلات الزراعية وأين يعمل؟» (icon cards only, no photos/lab/graded
// questions), completed through the existing ack mechanism rendered as a reading-complete button.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter((f) => !f.startsWith('062_') && !f.startsWith('063_'));
const db = await createAppDb({ only: files });
await seedFixture(db);

const room = (await db.query(`select id from rooms where slug = 'agri-eng-power-machinery'`)).rows[0];
assert.ok(room, 'power-machinery room exists');

const tasks = (await db.query(
  `select id, position, title, body, kind, points, main_answer, lab_type, lab_config, image_url
     from tasks where room_id = $1 order by position, id`, [room.id],
)).rows;
assert.deepEqual(tasks.map((t) => t.position), [1, 2, 3], 'the room keeps its three tasks in order');
const [t1, t2, t3] = tasks;
assert.equal(t1.lab_type, 'tractor', 'task 1 stays the tractor lab');
assert.equal(t2.lab_type, 'engine', 'task 2 stays the engine lab');

assert.equal(t3.title, 'ماذا يدرس مهندس القوى والآلات الزراعية وأين يعمل؟');
assert.equal(t3.kind, 'question');
assert.equal(t3.main_answer, false);
assert.equal(t3.points, 10, 'the final task mirrors the irrigation careers task (10 XP)');
assert.equal(t3.lab_type, null, 'task 3 has no lab');
assert.equal(t3.lab_config, null);
assert.equal(t3.image_url, null);

const body = t3.body;
assert.ok(!body.includes('/labs/'), 'task 3 has no image/lab asset references');
assert.ok(!body.includes('!['), 'task 3 has no markdown images');
assert.ok(!body.includes('هذه مجرد البداية'), 'the old conclusion text is gone');
assert.ok(!body.includes('ماذا أنجزت في هذه الغرفة'), 'the old conclusion summary is gone');
assert.ok(body.includes('## ماذا يدرس مهندس القوى والآلات الزراعية؟'), 'intro heading present');
assert.ok(body.includes('## أولًا: المواد التي يدرسها (ماذا يدرس؟)'), 'study section present');
assert.ok(body.includes('## ثانيًا: أين يعمل مهندس القوى والآلات الزراعية؟ (المسارات المهنية)'), 'careers section present');
assert.ok(body.includes('## الخلاصة'), 'conclusion section present');
assert.ok(body.includes('زر **«أنهيت قراءة المهمة»**'), 'body mentions the reading-complete button');
assert.equal((body.match(/^:::cards$/gm) || []).length, 3, 'three icon-card blocks');
assert.equal((body.match(/^:::cards$/gm) || []).length, (body.match(/^:::$/gm) || []).length, 'every cards block is closed');
assert.equal((body.match(/^---$/gm) || []).length, 0, 'no stray horizontal rules inside card blocks (would break parsing)');

// Study subjects (exactly 5 cards).
const studyBlock = body.split('## أولًا:')[1].split('## ثانيًا:')[0];
for (const topic of [
  'محركات الاحتراق الداخلي', 'التصميم الهندسي', 'الجرارات الزراعية', 'الآلات الزراعية', 'الهيدروليك',
]) assert.ok(studyBlock.includes(topic), `study card exists: ${topic}`);
assert.equal((studyBlock.match(/^- /gm) || []).length, 5, 'exactly 5 study cards');

// Career paths (exactly 7 cards) + the companies cards (2).
const careersBlock = body.split('## ثانيًا:')[1].split('## الخلاصة')[0];
for (const career of [
  'مهندس ميكنة زراعية', 'مهندس معدات ثقيلة', 'مهندس صيانة جرارات', 'مهندس آلات زراعية',
  'مهندس صيانة وتشغيل', 'مهندس خدمة فنية', 'مشرف على أعمال الميكنة والصيانة',
]) assert.ok(careersBlock.includes(career), `career card exists: ${career}`);
for (const company of ['طنطا موتورز', 'مصانع الإنتاج الحربي']) {
  assert.ok(careersBlock.includes(company), `company card exists: ${company}`);
}
for (const country of ['مصر', 'السعودية', 'السودان', 'المغرب', 'الجزائر', 'الإمارات', 'العراق',
  'ألمانيا', 'فرنسا', 'الصين', 'الهند', 'اليابان', 'البرازيل', 'تركيا', 'روسيا']) {
  assert.ok(body.includes(country), `country mentioned: ${country}`);
}
assert.equal((careersBlock.match(/^- /gm) || []).length, 9, '7 career cards + 2 company cards');

// One ack row, reading-complete placeholder.
const questions = (await db.query(
  `select q.id, q.position, q.prompt, q.placeholder, q.kind, q.letter_count, q.letter_counts, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [t3.id],
)).rows;
assert.equal(questions.length, 1, 'task 3 has only the ack row');
const ack = questions[0];
assert.equal(ack.kind, 'ack');
assert.equal(ack.placeholder, 'content_done', 'placeholder selects the reading-complete button');
assert.equal(ack.letter_count, null);
assert.equal(ack.letter_counts, null, 'ack questions are exempt from letter counts');
assert.equal(ack.answer, 'ack');
assert.equal(ack.tolerance, null);

// A joined learner completes the task by clicking the reading-complete button (empty answer).
const u = U(9);
const join = () => asUser(db, u, () => db.query('select join_room($1)', [room.id]));
const ask = (qid, answer) => asUser(db, u, async () => (await db.query(
  'select submit_question($1, $2) as v', [qid, answer],
)).rows[0].v);
await join();
const before = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
const done = await ask(ack.id, '');
assert.equal(done.correct, true, 'empty answer is accepted for ack');
assert.equal(done.task_completed, true, 'task completes right after the ack question');
assert.equal(done.points, 10, 'task completion awards 10 XP');
assert.equal(done.room_completed, false, 'room is not completed while the two lab tasks remain');
const after = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
assert.equal(after - before, 10, 'profile XP increases once by 10');
const ledger = (await db.query(
  `select count(*)::int n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task' and points = 10`,
  [u, t3.id],
)).rows[0].n;
assert.equal(ledger, 1, 'one score ledger row for the task');

// Re-submitting does not double-award.
const again = await ask(ack.id, '');
assert.equal(again.already, true, 'repeat submit reports already completed');
assert.equal((await db.query('select xp from profiles where id = $1', [u])).rows[0].xp, after);

// Anonymous cannot submit.
let anonError;
try {
  await asAnon(db, () => db.query('select submit_question($1, $2)', [ack.id, '']));
} catch (error) { anonError = error; }
assert.equal(anonError?.code, '42501', 'anon is blocked by execute privilege');

// Re-running 064 on the old conclusion replaces it in place (same id/position), removes extra
// questions and does not touch the two lab tasks.
const beforeId = t3.id;
await db.query(`update tasks set title = 'الخاتمة: هذه مجرد البداية', body = $1, points = 5 where id = $2`, [
  '## ماذا أنجزت في هذه الغرفة؟\n\n## هذه مجرد البداية\n\nاضغط **إرسال** في الأسفل لتؤكد أنك أنهيت الرحلة.',
  beforeId,
]);
await db.query(`update task_questions set prompt = 'أفهم أن ما تعلمته بداية رحلتي', placeholder = 'لا إجابة مطلوبة', kind = 'ack' where id = $1`, [ack.id]);
const extra = (await db.query(
  `insert into task_questions(task_id, position, prompt, placeholder, kind)
   values ($1, 2, 'سؤال إضافي قديم', '____', 'text') returning id`, [beforeId],
)).rows[0].id;
await db.query(`insert into task_question_answers(question_id, answer) values ($1, 'قديم')`, [extra]);

const sql = await readFile(path.join(MIGRATIONS_DIR, '064_power_machinery_careers_cards.sql'), 'utf8');
await db.exec(sql);
const migrated = (await db.query(
  `select id, position, title, body, kind, points, main_answer, lab_type, lab_config, image_url
     from tasks where room_id = $1 order by position, id`, [room.id],
)).rows;
assert.equal(migrated.length, 3, '064 does not duplicate tasks');
assert.deepEqual(migrated.map((t) => t.id), tasks.map((t) => t.id), 'task ids stay the same');
assert.deepEqual(migrated.map((t) => t.position), [1, 2, 3]);
assert.equal(migrated[2].title, 'ماذا يدرس مهندس القوى والآلات الزراعية وأين يعمل؟');
assert.equal(migrated[2].points, 10);
assert.ok(migrated[2].body.includes(':::cards') && !migrated[2].body.includes('هذه مجرد البداية'));
assert.deepEqual(migrated[0], t1, 'task 1 is untouched');
assert.deepEqual(migrated[1], t2, 'task 2 is untouched');
const afterQs = (await db.query(
  `select id, position, prompt, placeholder, kind from task_questions where task_id = $1 order by position, id`, [t3.id],
)).rows;
assert.equal(afterQs.length, 1, 'the old extra question is removed: task is reading-only');
assert.equal(afterQs[0].placeholder, 'content_done');
assert.equal(afterQs[0].kind, 'ack');
assert.equal((await db.query('select count(*)::int n from task_question_answers where question_id = $1', [ack.id])).rows[0].n, 1);

// Idempotent backend: a second run leaves the task byte-for-byte identical.
const once = migrated[2].body;
await db.exec(sql);
const twice = (await db.query('select body from tasks where id = $1', [t3.id])).rows[0].body;
assert.equal(twice, once, '064 is idempotent');

console.log('ok   064 power-machinery careers cards task: conclusion replaced in place, cards only, reading ack completes with 10 XP, idempotent, anon blocked');
await closeDb(db);
