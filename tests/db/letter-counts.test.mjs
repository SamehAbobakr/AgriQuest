// 054: Every question accepts one single answer and is limited to that answer's letter count.
//   * Legacy multi-alternative keys (text separated by |) are collapsed to the first canonical answer;
//     a BEFORE trigger keeps all future writes single and the DB rejects | in stored answers.
//   * letter_count / letter_counts are derived automatically from that one answer for every non-ack
//     question (text, number, flag); ack questions stay exempt.
//   * submit_question enforces the single letter count (mismatch does not consume an attempt) and
//     compares only against the single stored answer.
//   * The student UI removes the «عدد الحروف» line and caps input at that count (unit-tested).
import assert from 'node:assert/strict';
import { createAppDb, closeDb, asUser, asAnon, migrationSql } from './harness.mjs';
import { seedFixture, U, T } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);

const norm = (s) => String(s ?? '')
  .replace(/[\s\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱىة]/g, (c) => ({ 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه' }[c]));
const expectedCount = (answer) => [...norm(answer.toLowerCase())].length;

const loadQuestions = async () => (await db.query(
  `select q.id, q.task_id, q.position, q.kind, q.prompt, q.letter_count, q.letter_counts, a.answer, a.tolerance,
          t.position as task_pos, t.title as task_title, r.slug as room_slug
     from task_questions q
     join tasks t on t.id = q.task_id
     join rooms r on r.id = t.room_id
     left join task_question_answers a on a.question_id = q.id
    order by r.slug, t.position, q.position, q.id`,
)).rows;

const all = await loadQuestions();
// 12 questions existed at 054 (9 non-ack + 3 ack); 058 adds one ack question (intro mission of «اكتشف مسارك التعليمي»)
// and 065 adds one ack question for the new structures careers reading task (064 replaces its task's question in place).
assert.equal(all.length, 14, 'all existing questions remain present (no question was removed)');
assert.equal(all.filter((q) => q.kind !== 'ack').length, 9, 'all 9 non-ack questions remain');
assert.equal(all.filter((q) => q.kind === 'ack').length, 5, 'all 3 earlier ack questions remain, plus the 058 intro ack and 065 structures careers ack');

// --- Every stored answer is a single canonical answer and every non-ack question has its count.
for (const q of all) {
  if (q.kind === 'ack') {
    assert.equal(q.letter_count, null, `ack ${q.id} has no letter_count`);
    assert.equal(q.letter_counts, null, `ack ${q.id} has no letter_counts`);
  } else {
    assert.ok(!q.answer.includes('|'), `question ${q.id} (${q.room_slug}) stores a single answer without |`);
    assert.ok(norm(q.answer).length > 0, `question ${q.id} has a usable answer`);
    const n = expectedCount(q.answer);
    assert.equal(q.letter_count, n, `${q.room_slug}/${q.kind} letter_count = answer length`);
    assert.deepEqual(q.letter_counts, [n], `${q.room_slug}/${q.kind} letter_counts = [answer length]`);
  }
}

// Specific canonical answers derived from the old multi-alternative keys (first alternative wins).
const byRoom = (slug) => all.filter((q) => q.room_slug === slug);
const irrigation = byRoom('agri-eng-water-irrigation');
const irrT1 = irrigation.find((q) => q.task_pos === 1);
assert.equal(irrT1.answer, 'طلمبة', 'irrigation task 1 keeps one answer (first alternative)');
assert.equal(irrT1.letter_count, 5);
assert.deepEqual(irrT1.letter_counts, [5]);
const irrigationT2 = irrigation.filter((q) => q.task_pos === 2);
assert.deepEqual(irrigationT2.map((q) => q.answer), ['الضخ', 'الغاطسة'], 'task 2 keeps one answer per question');
assert.deepEqual(irrigationT2.map((q) => q.letter_counts), [[4], [7]], 'task 2 keeps 4 and 7 letters');

const factoryQ = byRoom('agri-eng-food-processing').find((q) => q.kind === 'number');
assert.equal(factoryQ.answer, '504');
assert.deepEqual(factoryQ.letter_counts, [3], 'factory number question has 3 characters');

const power = byRoom('agri-eng-power-machinery');
const airQ = power.find((q) => q.kind === 'text' && q.answer === 'هواء');
const powerQ = power.find((q) => q.kind === 'text' && q.answer === 'القدرة');
const calcQ = power.find((q) => q.kind === 'number' && q.answer === '62.83');
assert.ok(airQ && powerQ && calcQ, 'power-machinery text/number questions exist with single answers');
assert.deepEqual(airQ.letter_counts, [4]);
assert.deepEqual(powerQ.letter_counts, [6]);
assert.deepEqual(calcQ.letter_counts, [5]);
assert.deepEqual(power.filter((q) => q.kind === 'number').map((q) => q.letter_count).sort((a, b) => a - b), [1, 1, 5]);

// --- Public questions expose letter counts (not the secret answers).
const anonView = await asAnon(db, async () => (await db.query(
  'select id, letter_count, letter_counts from task_questions',
)).rows);
assert.equal(anonView.length, 14, 'anon can read question letter counts for published rooms (12 + the 058 intro ack + the 065 structures careers ack)');
assert.ok(anonView.every((q) => 'letter_counts' in q), 'letter_counts is publicly selectable alongside other question fields');
const leaked = await asUser(db, U(1), async () => (await db.query('select question_id from task_question_answers')).rows);
assert.equal(leaked.length, 0, 'secret answer key remains hidden');

const roomId = async (slug) => (await db.query('select id from rooms where slug = $1', [slug])).rows[0].id;
const ask = async (u, qid, answer) => asUser(db, U(u), async () => (await db.query(
  'select submit_question($1, $2) as v', [qid, answer],
)).rows[0].v);
const join = async (u, room) => asUser(db, U(u), () => db.query('select join_room($1)', [room]));
const attempts = async (u, qid) => (await db.query(
  'select count(*)::int n, count(*) filter (where correct)::int ok from question_attempts where user_id = $1 and question_id = $2',
  [U(u), qid],
)).rows[0];

// --- Irrigation Task 1 now allows only its single answer length (5) and single answer (طلمبة).
const irr = await roomId('agri-eng-water-irrigation');
await join(1, irr);
const rejectedAlt = await ask(1, irrT1.id, 'مضخة'); // old alternative, 4 letters -> not allowed now
assert.equal(rejectedAlt.correct, false);
assert.equal(rejectedAlt.length_mismatch, true);
assert.equal(rejectedAlt.expected_length, 5);
assert.deepEqual(rejectedAlt.expected_lengths, [5]);
assert.deepEqual(await attempts(1, irrT1.id), { n: 0, ok: 0 }, 'mismatch does not consume an attempt');
const tooLongT1 = await ask(1, irrT1.id, 'بالطلمبة'); // old alternative, 7 letters
assert.equal(tooLongT1.length_mismatch, true, 'another old alternative length is rejected');
assert.deepEqual(await attempts(1, irrT1.id), { n: 0, ok: 0 });
const wrongWordT1 = await ask(1, irrT1.id, 'محطات'); // 5 letters, wrong word
assert.equal(wrongWordT1.correct, false);
assert.equal(wrongWordT1.length_mismatch, undefined);
assert.deepEqual(await attempts(1, irrT1.id), { n: 1, ok: 0 }, 'allowed length proceeds to answering');
const rightT1 = await ask(1, irrT1.id, 'طلمبة');
assert.equal(rightT1.correct, true, 'طلمبة (5 letters) accepted');
assert.equal((await db.query('select count(*)::int n from question_completions where user_id = $1 and question_id = $2', [U(1), irrT1.id])).rows[0].n, 1);

// --- Task 2 questions (4 and 7 letters) keep strict behavior.
const t2q1 = irrigationT2.find((q) => q.letter_count === 4);
const t2q2 = irrigationT2.find((q) => q.letter_count === 7);
await join(4, irr);
const m4 = await ask(4, t2q1.id, 'الدفع'); // 5 letters
assert.equal(m4.length_mismatch, true);
assert.equal(m4.expected_length, 4);
assert.deepEqual(m4.expected_lengths, [4]);
assert.equal((await ask(4, t2q1.id, 'ضخ')).length_mismatch, true, '2 letters rejected');
assert.equal((await ask(4, t2q2.id, 'غاطسة')).length_mismatch, true, '6 letters rejected for 7-letter answer');
assert.equal((await ask(4, t2q2.id, 'الغاطسه')).correct, true, 'ة/ه orthographic variant on the single answer is accepted');
assert.equal((await db.query('select count(*)::int n from question_attempts where user_id = $1 and question_id = $2', [U(4), t2q1.id])).rows[0].n, 0);
assert.equal((await ask(4, t2q1.id, 'الضّخ')).correct, true, 'diacritics are ignored when matching the single answer');
await join(3, irr);
assert.equal((await ask(3, t2q1.id, 'الضخ')).correct, true);
assert.equal((await ask(3, t2q2.id, 'الغاطسة')).correct, true);

const taskCompletion = async (u, taskId) => (await db.query(
  'select count(*)::int n from task_completions where user_id = $1 and task_id = $2', [U(u), taskId],
)).rows[0].n;
assert.equal(await taskCompletion(3, t2q1.task_id), 1, 'both single answers complete task 2');

// --- Number question: count is the number of typed characters (digits + decimal point).
const factory = await roomId('agri-eng-food-processing');
await join(5, factory);
const mFactory = await ask(5, factoryQ.id, '50');
assert.equal(mFactory.length_mismatch, true, '2 characters rejected for 3-character answer');
assert.equal(mFactory.expected_length, 3);
assert.deepEqual(await attempts(5, factoryQ.id), { n: 0, ok: 0 });
assert.equal((await ask(5, factoryQ.id, '504.0')).length_mismatch, true, '5 characters rejected');
assert.equal((await ask(5, factoryQ.id, '504')).correct, true, '504 accepted');

// --- Power-machinery text/number questions follow the same single-answer rule.
const powerRoom = await roomId('agri-eng-power-machinery');
await join(6, powerRoom);
const airMismatch = await ask(6, airQ.id, 'air');
assert.equal(airMismatch.length_mismatch, true, 'old English alternative is not accepted anymore');
assert.equal(airMismatch.expected_length, 4);
assert.equal((await ask(6, airQ.id, 'الهواء')).length_mismatch, true, 'old الهواء alternative (6) rejected');
assert.equal((await ask(6, airQ.id, 'هواء')).correct, true, 'single answer هواء (4) accepted');
await join(7, powerRoom);
const powerMismatch = await ask(7, powerQ.id, 'شوط القدرة');
assert.equal(powerMismatch.length_mismatch, true, 'old longer alternative rejected');
assert.equal(powerMismatch.expected_length, 6);
assert.equal((await ask(7, powerQ.id, 'القدرة')).correct, true, 'single answer القدرة (6) accepted');
await join(8, powerRoom);
const calcMismatch = await ask(8, calcQ.id, '62.8');
assert.equal(calcMismatch.length_mismatch, true, '4 characters rejected for 62.83 (5)');
assert.equal(calcMismatch.expected_length, 5);
await join(9, powerRoom);
assert.equal((await ask(9, calcQ.id, '62.80')).correct, true, 'same length (5) within tolerance accepted');

// --- Automatic standard for future questions via triggers + single-answer normalization.
{
  const fixtureTask = T(1); // fixture task in a published room
  const nq = (await db.query(
    `insert into task_questions(task_id, position, prompt, placeholder, kind)
     values ($1, 90, 'سؤال جديد للاختبار', 'اكتب الإجابة', 'text') returning id`,
    [fixtureTask],
  )).rows[0].id;
  let row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.equal(row.letter_counts, null, 'new question without answer has no counts yet');

  // Writing a legacy multi-answer key is normalized by the BEFORE trigger to one answer.
  await db.query(`insert into task_question_answers(question_id, answer) values ($1, 'اختبار|تجربة')`, [nq]);
  let arow = (await db.query('select answer from task_question_answers where question_id = $1', [nq])).rows[0];
  assert.equal(arow.answer, 'اختبار', 'trigger collapses multi-answer to the first alternative on insert');
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.deepEqual(row.letter_counts, [6], 'trigger derives the single count from that answer');
  assert.equal(row.letter_count, 6);

  // Updating with alternatives is collapsed too, and the count follows the stored answer.
  await db.query(`update task_question_answers set answer = 'تجربة|اختبار' where question_id = $1`, [nq]);
  arow = (await db.query('select answer from task_question_answers where question_id = $1', [nq])).rows[0];
  assert.equal(arow.answer, 'تجربة');
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.deepEqual(row.letter_counts, [5]);
  assert.equal(row.letter_count, 5);

  // Works immediately through submit_question.
  const m = await ask(1, nq, 'اختبار'); // 6, old answer now not allowed
  assert.equal(m.length_mismatch, true);
  assert.equal(m.expected_length, 5);
  assert.equal((await ask(1, nq, 'تجربة')).correct, true, 'new single answer accepted');

  await db.query(`update task_questions set kind = 'ack' where id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.equal(row.letter_count, null, 'switching to ack clears letter_count');
  assert.equal(row.letter_counts, null, 'switching to ack clears letter_counts');

  await db.query(`update task_questions set kind = 'text' where id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.deepEqual(row.letter_counts, [5], 'switching back to text re-derives from the answer row');
  assert.equal(row.letter_count, 5);

  await db.query(`delete from task_question_answers where question_id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.equal(row.letter_count, null, 'deleting the answer clears letter_count');
  assert.equal(row.letter_counts, null, 'deleting the answer clears letter_counts');
  await db.query(`delete from task_questions where id = $1`, [nq]);
}

// --- No stored answer can contain | (constraint + trigger keep the single-answer invariant).
const pipeRows = (await db.query(`select count(*)::int n from task_question_answers where position('|' in answer) > 0`)).rows[0].n;
assert.equal(pipeRows, 0, 'no answer row contains a | separator');
const constraint = (await db.query(
  `select count(*)::int n from pg_constraint where conname = 'task_question_answers_single_answer_check'`,
)).rows[0].n;
assert.equal(constraint, 1, 'single-answer check constraint exists');
const normalizedWrite = await db.query(
  `update task_question_answers set answer = answer || '|بديل' where question_id = $1 returning answer`, [t2q1.id],
);
assert.equal(normalizedWrite.rows[0].answer, 'الضخ', 'attempt to store an alternative is normalized to the single answer');
assert.equal((await db.query('select letter_count from task_questions where id = $1', [t2q1.id])).rows[0].letter_count, 4);

// --- Idempotency: rerunning 054 does not duplicate triggers, alter questions or break the gate.
const beforeRerun = await loadQuestions();
const sql054 = await migrationSql('054_single_answer_and_letter_limit.sql');
await db.exec(sql054);
await db.exec(sql054);
const afterRerun = await loadQuestions();
assert.equal(afterRerun.length, beforeRerun.length, '054 rerun adds no questions');
assert.deepEqual(afterRerun.map((q) => ({ id: q.id, answer: q.answer, letter_counts: q.letter_counts, letter_count: q.letter_count })),
  beforeRerun.map((q) => ({ id: q.id, answer: q.answer, letter_counts: q.letter_counts, letter_count: q.letter_count })), 'answers and counts unchanged after rerun');
const triggerCount = (await db.query(
  `select count(*)::int n from pg_trigger
    where tgname in ('trg_task_question_letter_counts', 'trg_task_question_answer_letter_counts', 'trg_task_question_answer_single')
      and not tgisinternal`,
)).rows[0].n;
assert.equal(triggerCount, 3, 'exactly the three question/answer triggers exist after reruns');
assert.equal((await ask(3, t2q1.id, 'الضخ')).already, true, 'completed question unaffected by rerun');
assert.equal((await ask(1, irrT1.id, 'طلمبة')).already, true, 'completed task 1 question unaffected by rerun');
const xpNow = (await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp;
await db.exec(sql054);
assert.equal((await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp, xpNow, 'rerun changes no XP');

console.log('ok   054 single-answer standard: all 9 non-ack questions derive one count, mismatch guarded, ack exempt, future questions automatic, idempotent');
await closeDb(db);
