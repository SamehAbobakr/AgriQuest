// 052 behavior: Task 3 in the food-processing room is replaced IN PLACE with
// «هتدرس إيه وهتشتغل إيه؟» (icon cards only, no photos/questions) and completes through the
// existing ack mechanism rendered as a single «إنهاء المهمة» button.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);

const room = (await db.query(`select id from rooms where slug = 'agri-eng-food-processing'`)).rows[0];
assert.ok(room, 'food-processing room exists');

const tasks = (await db.query(
  `select id, position, title, body, kind, points, main_answer, lab_type
     from tasks where room_id = $1 order by position, id`, [room.id],
)).rows;
assert.equal(tasks.length, 3, 'room keeps exactly three tasks');
assert.deepEqual(tasks.map((t) => t.position), [1, 2, 3], 'existing tasks keep positions 1, 2, 3');
assert.equal(tasks[0].lab_type, 'receiving', 'task 1 stays the receiving lab');
assert.equal(tasks[1].lab_type, 'factory', 'task 2 stays the factory tour lab');

const task3 = tasks[2];
assert.equal(task3.title, 'هتدرس إيه وهتشتغل إيه؟', 'Task 3 has the new title');
assert.equal(task3.kind, 'question', 'Task 3 is a question-type task');
assert.equal(task3.main_answer, false, 'Task 3 has no main answer');
assert.equal(task3.points, 5, 'Task 3 keeps its 5 XP');
assert.equal(task3.lab_type, null, 'Task 3 has no lab');

const body = task3.body;
assert.ok(!body.includes('/labs/'), 'Task 3 has no image/lab asset references');
assert.ok(!body.includes('!['), 'Task 3 has no markdown images');
assert.ok(body.includes('بعد ما تعرفنا على مفهوم التصنيع الزراعي'), 'intro is present');
assert.ok(body.includes('## أولًا: هتدرس إيه في القسم؟'), 'study section heading is present');
assert.ok(body.includes('## ثانيًا: هتشتغل إيه بعد التخرج؟'), 'careers section heading is present');
assert.ok(body.includes('## ثالثًا: كورسات تساعدك في التخصص'), 'courses section heading is present');
assert.ok((body.match(/:::cards/g) || []).length >= 3, 'study, career and course blocks are icon cards');
assert.ok((body.match(/^:::cards$/gm) || []).length === (body.match(/^:::$/gm) || []).length, 'every cards block is closed');

// Study subjects (8)
for (const topic of [
  'هندسة الصناعات الغذائية', 'عمليات التصنيع الغذائي', 'هندسة وحدات التشغيل', 'تصميم خطوط الإنتاج',
  'المضخات والمعدات', 'معالجة المخلفات وإعادة التدوير', 'دراسة الجدوى الاقتصادية', 'AutoCAD',
]) assert.ok(body.includes(topic), `study card exists: ${topic}`);
assert.equal((body.split('## أولًا:')[1].split('## ثانيًا:')[0].match(/^- /gm) || []).length, 8, 'exactly 8 study cards');

// Career paths (5) and the note.
const careersBlock = body.split('## ثانيًا:')[1].split('## ثالثًا:')[0];
for (const career of [
  'مهندس جودة (Quality Engineer)', 'مهندس إنتاج (Production Engineer)',
  'مهندس عمليات تصنيع (Process Engineer)', 'مهندس حفظ وتصنيع غذائي', 'مهندس تعبئة وتغليف (Packaging Engineer)',
]) assert.ok(careersBlock.includes(career), `career card exists: ${career}`);
assert.equal((careersBlock.match(/^- /gm) || []).length, 5, 'exactly 5 career cards');
assert.ok(body.includes('المسارات الوظيفية تختلف حسب المصنع') && body.includes('تدريب عملي وخبرة إضافية'), 'career disclaimer is present');

// Courses (7) and the note.
const coursesBlock = body.split('## ثالثًا:')[1].split('## الخاتمة')[0];
for (const course of ['HACCP', 'ISO 22000', 'GMP', 'Food Safety', 'FSSC 22000', 'AutoCAD', 'Occupational Health and Safety']) {
  assert.ok(coursesBlock.includes(`| ${course} |`), `course card exists: ${course}`);
}
assert.equal((coursesBlock.match(/^- /gm) || []).length, 7, 'exactly 7 course cards');
assert.ok(coursesBlock.includes('اختيار الكورسات') && coursesBlock.includes('المسار المهني'), 'course-choice note is present');

assert.ok(body.includes('قسم هندسة تصنيع المنتجات الزراعية يجمع بين الهندسة والتصنيع والتشغيل والجودة'), 'conclusion paragraph is present');
assert.ok(body.includes('إنهاء المهمة'), 'body mentions the finish button');

const questions = (await db.query(
  `select q.id, q.position, q.prompt, q.placeholder, q.kind, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [task3.id],
)).rows;
assert.equal(questions.length, 1, 'Task 3 has exactly one question (ack only)');
const ack = questions[0];
assert.equal(ack.kind, 'ack', 'the question kind is ack (no graded answer)');
assert.equal(ack.placeholder, 'finish_task', 'placeholder selects the «إنهاء المهمة» button label');
assert.equal(ack.answer, 'ack');
assert.equal(ack.tolerance, null);

// A joined learner completes the task by clicking the ack button (empty answer).
const u = U(6);
const before = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
const done = await asUser(db, u, async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_question($1, $2) as v', [ack.id, ''])).rows[0].v;
});
assert.equal(done.correct, true, 'empty answer is accepted for ack');
assert.equal(done.task_completed, true, 'task completes right after the ack question');
assert.equal(done.points, 5, 'task completion awards 5 XP');
assert.equal(done.room_completed, false, 'room is not completed while tasks 1 and 2 remain');

const after = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
assert.equal(after - before, 5, 'profile XP increases once by 5');
const completions = (await db.query('select count(*)::int as n from task_completions where user_id = $1 and task_id = $2', [u, task3.id])).rows[0].n;
assert.equal(completions, 1, 'one task completion row');
const ledger = (await db.query("select count(*)::int as n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task' and points = 5", [u, task3.id])).rows[0].n;
assert.equal(ledger, 1, 'one score ledger row for the task');

// Re-submitting does not double-award.
const again = await asUser(db, u, async () => (await db.query('select submit_question($1, $2) as v', [ack.id, ''])).rows[0].v);
assert.equal(again.already, true, 'repeat submit reports already completed');
const afterAgain = (await db.query('select xp from profiles where id = $1', [u])).rows[0].xp;
assert.equal(afterAgain, after, 'XP does not change on repeat submit');

// Anonymous cannot submit.
let anonError;
try {
  await asAnon(db, async () => (await db.query('select submit_question($1, $2) as v', [ack.id, ''])).rows[0].v);
} catch (error) {
  anonError = error;
}
assert.ok(anonError, 'anon is blocked from submitting the finish ack');
assert.equal(anonError.code, '42501', 'anon is blocked by execute privilege');

// Re-running 052 on an old conclusion task (title/body/placeholder from 046) replaces it in place
// without creating a new task, changing its id/position or duplicating the question.
const beforeId = task3.id;
await db.query(`update tasks set title = 'الخاتمة: هذه بداية فقط', body = $1 where id = $2`, [
  '## الخاتمة: هذه بداية فقط\n\n> **هذه بداية فقط...**\n\nاضغط على زر **تحقق**',
  beforeId,
]);
await db.query(`update task_questions set placeholder = 'لا إجابة مطلوبة' where id = $1`, [ack.id]);
const sql = await readFile(path.join(MIGRATIONS_DIR, '052_food_processing_careers_cards.sql'), 'utf8');
await db.exec(sql);
const migrated = (await db.query(`select id, position, title, body, kind, points, main_answer, lab_type from tasks where room_id = $1 order by position, id`, [room.id])).rows;
assert.equal(migrated.length, 3, '052 does not duplicate Task 3');
assert.deepEqual(migrated.map((t) => t.position), [1, 2, 3], 'positions remain 1, 2, 3');
assert.deepEqual(migrated.map((t) => t.id), tasks.map((t) => t.id), 'task ids stay the same');
assert.equal(migrated[2].title, 'هتدرس إيه وهتشتغل إيه؟', 'old conclusion is replaced by the new title');
assert.ok(migrated[2].body.includes(':::cards') && !migrated[2].body.includes('هذه بداية فقط'), 'old conclusion body is replaced');
const ackAfter = (await db.query(`select prompt, placeholder, kind, count(*) over ()::int as n from task_questions where task_id = $1 order by position, id`, [task3.id])).rows;
assert.equal(ackAfter.length, 1, 'still exactly one question after re-run');
assert.equal(ackAfter[0].placeholder, 'finish_task');
assert.equal(ackAfter[0].kind, 'ack');
const answersAfter = (await db.query(`select count(*)::int as n from task_question_answers where question_id = $1`, [ack.id])).rows[0].n;
assert.equal(answersAfter, 1, 'still one answer row after re-run');

// Old Task 3 body carries no removed factory hero image.
const legacy = '## من الشحنة إلى العبوة\n\n![](/labs/factory-hero.jpg)\n\n> **مصدر الصورة:** محطة معالجة مانجو — USAID in Africa\n\nباقي الشرح.';
await db.query('update tasks set body = $1 where id = $2', [legacy, tasks[1].id]);
await db.exec(sql);
const cleaned = (await db.query('select body from tasks where id = $1', [tasks[1].id])).rows[0].body;
assert.ok(!cleaned.includes('factory-hero.jpg'), '052 removes the factory hero image from Task 2');
assert.ok(!cleaned.includes('USAID in Africa'), '052 removes the hero source line from Task 2');
assert.ok(cleaned.includes('باقي الشرح.'), '052 keeps the rest of Task 2 body');
await db.exec(sql);
const cleanedAgain = (await db.query('select body from tasks where id = $1', [tasks[1].id])).rows[0].body;
assert.equal(cleanedAgain, cleaned, '052 is idempotent for the factory hero cleanup');

console.log('ok   052 food-processing career cards task: old conclusion replaced in place, cards only, finish ack completes with 5 XP, idempotent, anon blocked');
await closeDb(db);
