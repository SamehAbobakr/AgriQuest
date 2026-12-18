// 046 behavior: Task 3 in the food-processing room is an acknowledgement-only conclusion
// ("هذه بداية فقط...") — one 'ack' question needing no answer, completing the task on submit.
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
assert.equal(tasks.length, 3, 'room has three tasks after 046');
assert.deepEqual(tasks.map((t) => t.position), [1, 2, 3], 'existing tasks keep positions 1 and 2');
assert.equal(tasks[0].lab_type, 'receiving', 'task 1 stays the receiving lab');
assert.equal(tasks[1].lab_type, 'factory', 'task 2 stays the factory tour lab');

const conclusion = tasks[2];
assert.equal(conclusion.kind, 'question', 'conclusion is a question-type task');
assert.equal(conclusion.main_answer, false, 'conclusion has no main answer');
assert.equal(conclusion.points, 5, 'conclusion awards 5 XP');
assert.equal(conclusion.lab_type, null, 'conclusion has no lab');
assert.ok(conclusion.title.includes('الخاتمة'), 'conclusion title mentions the ending');
assert.ok(conclusion.body.includes('هذه بداية فقط'), 'body carries the conclusion');
assert.ok(conclusion.body.includes('استمر في التعلم ولا تتوقف'), 'body completes the sentence instead of leaving dots');
assert.ok(conclusion.body.includes('مهندسًا زراعيًا متميزًا'), 'body finishes the closing message');
assert.ok(!conclusion.body.includes('...........'), 'body has no unfinished placeholder dots');

const questions = (await db.query(
  `select q.id, q.position, q.prompt, q.placeholder, q.kind, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [conclusion.id],
)).rows;
assert.equal(questions.length, 1, 'conclusion has exactly one question');
const ack = questions[0];
assert.equal(ack.kind, 'ack', 'the question kind is ack (no answer needed)');
assert.equal(ack.answer, 'ack');
assert.equal(ack.tolerance, null);
assert.equal(ack.placeholder, 'لا إجابة مطلوبة');
assert.ok(ack.prompt.includes('هذه بداية فقط') && ack.prompt.includes('استمر في التعلم ولا تتوقف'), 'prompt carries the completed closing message');
assert.ok(ack.prompt.includes('أشياء كثيرة') && ack.prompt.includes('تقربك من هدفك'), 'prompt mentions there is much to learn and completes the sentence');
assert.ok(!ack.prompt.endsWith('...'), 'prompt does not trail off with dots');

// A joined learner completes the task by submitting an empty answer to the ack question.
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
const completions = (await db.query('select count(*)::int as n from task_completions where user_id = $1 and task_id = $2', [u, conclusion.id])).rows[0].n;
assert.equal(completions, 1, 'one task completion row');
const ledger = (await db.query("select count(*)::int as n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task' and points = 5", [u, conclusion.id])).rows[0].n;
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
assert.ok(anonError, 'anon is blocked from submitting the ack question');
assert.equal(anonError.code, '42501', 'anon is blocked by execute privilege');

// Simulate a database that applied the earlier 046 wording with unfinished dots, then run 047.
await db.query(`update tasks set body = $1 where id = $2`, [
  '## الخاتمة\n\n> **هذه بداية فقط تحتاج لتعلم أشياء كثيرة استمر فى التعلم ...........**',
  conclusion.id,
]);
await db.query(`update task_questions set prompt = $1 where id = $2`, [
  'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم...', ack.id,
]);
const fixSql = await readFile(path.join(MIGRATIONS_DIR, '047_complete_conclusion_sentence.sql'), 'utf8');
await db.exec(fixSql);
const fixedTask = (await db.query('select body, kind, points, main_answer from tasks where id = $1', [conclusion.id])).rows[0];
assert.ok(fixedTask.body.includes('استمر في التعلم ولا تتوقف') && fixedTask.body.includes('مهندسًا زراعيًا متميزًا'), '047 completes the body of an existing 046 conclusion');
assert.ok(!fixedTask.body.includes('...........'), '047 removes the unfinished dots from the body');
assert.equal(fixedTask.kind, 'question');
assert.equal(fixedTask.points, 5);
assert.equal(fixedTask.main_answer, false);
const fixedQ = (await db.query('select prompt, placeholder, kind from task_questions where id = $1', [ack.id])).rows[0];
assert.ok(fixedQ.prompt.includes('استمر في التعلم ولا تتوقف') && fixedQ.prompt.includes('تقربك من هدفك'), '047 completes the ack prompt');
assert.equal(fixedQ.kind, 'ack');
assert.equal(fixedQ.placeholder, 'لا إجابة مطلوبة');

// Re-applying 046 and 047 is idempotent: no duplicate task, question or answer, and positions stay intact.
const sql = await readFile(path.join(MIGRATIONS_DIR, '046_food_processing_conclusion.sql'), 'utf8');
await db.exec(sql);
const tasksAfter = (await db.query(`select id, position, title from tasks where room_id = $1 order by position, id`, [room.id])).rows;
assert.equal(tasksAfter.length, 3, 're-run does not duplicate the conclusion task');
assert.deepEqual(tasksAfter.map((t) => t.position), [1, 2, 3], 'positions remain 1, 2, 3');
assert.deepEqual(tasksAfter.map((t) => t.id), tasks.map((t) => t.id), 'task ids stay the same');
const qCount = (await db.query(`select count(*)::int as n from task_questions where task_id = $1`, [conclusion.id])).rows[0].n;
assert.equal(qCount, 1, 're-run does not duplicate the ack question');
const aCount = (await db.query(`select count(*)::int as n from task_question_answers where question_id = $1`, [ack.id])).rows[0].n;
assert.equal(aCount, 1, 're-run does not duplicate the ack answer row');

console.log('ok   046 conclusion task: ack-only question needs no answer, completes with 5 XP, idempotent, anon blocked');
await closeDb(db);
