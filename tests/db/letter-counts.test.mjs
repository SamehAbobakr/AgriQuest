// 053: letter-count checking is the standard for every non-ack question in every room.
//   * Every existing non-ack question gets allowed letter counts derived from its secret answer key
//     (all alternatives), while ack questions stay exempt. No question/task is removed or reordered.
//   * submit_question enforces the allowed count(s) for text, number and flag questions; a mismatch
//     returns length_mismatch + expected_lengths and does not consume an attempt.
//   * Triggers automatically derive/sync counts for every future admin-created or edited question.
//   * 053 is idempotent.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U, T } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);

const norm = (s) => String(s ?? '')
  .replace(/[\s\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱىة]/g, (c) => ({ 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه' }[c]));
const expectedCounts = (answer) => [...new Set(String(answer || '').split('|').map((a) => [...norm(a.toLowerCase())].length).filter((n) => n > 0))].sort((a, b) => a - b);

const loadQuestions = async () => (await db.query(
  `select q.id, q.task_id, q.kind, q.prompt, q.letter_count, q.letter_counts, a.answer, a.tolerance,
          t.position as task_pos, t.title as task_title, t.lab_type, r.slug as room_slug
     from task_questions q
     join tasks t on t.id = q.task_id
     join rooms r on r.id = t.room_id
     left join task_question_answers a on a.question_id = q.id
    order by r.slug, t.position, q.position, q.id`,
)).rows;

const all = await loadQuestions();
assert.equal(all.length, 12, 'all existing questions remain present (no question was removed)');
assert.equal(all.filter((q) => q.kind !== 'ack').length, 9, 'all 9 non-ack questions remain');
assert.equal(all.filter((q) => q.kind === 'ack').length, 3, 'all 3 ack questions remain');

// --- Every question is covered by the letter-count standard.
for (const q of all) {
  if (q.kind === 'ack') {
    assert.equal(q.letter_count, null, `ack ${q.id} has no letter_count`);
    assert.equal(q.letter_counts, null, `ack ${q.id} has no letter_counts`);
  } else {
    const want = expectedCounts(q.answer);
    assert.ok(want.length > 0, `non-ack ${q.id} has a usable answer key`);
    assert.deepEqual(q.letter_counts, want, `${q.room_slug}/${q.task_title}/${q.kind} letter_counts = all accepted answer lengths`);
    assert.equal(q.letter_count, want.length === 1 ? want[0] : null, `${q.room_slug}/${q.task_title}/${q.kind} letter_count = single length or null`);
  }
}

// Specific derived counts across the platform.
const byRoom = (slug) => all.filter((q) => q.room_slug === slug);
const irrigation = byRoom('agri-eng-water-irrigation');
assert.deepEqual(irrigation.find((q) => q.task_pos === 1).letter_counts, [4, 5, 6, 7, 8, 9, 11], 'task 1 question allows all answer alternatives (طلمبة/مضخة/... with prefixes and phrases)');
const irrigationT2 = irrigation.filter((q) => q.task_pos === 2).sort((a, b) => a.letter_count - b.letter_count);
assert.deepEqual(irrigationT2.map((q) => q.letter_counts), [[4], [7]], 'task 2 keeps 4 and 7 letters');
const factoryQ = byRoom('agri-eng-food-processing').find((q) => q.kind === 'number');
assert.deepEqual(factoryQ.letter_counts, [3], 'factory 504 question has 3 characters');
const power = byRoom('agri-eng-power-machinery');
assert.deepEqual(power.find((q) => q.kind === 'text' && q.prompt.includes('شوط السحب')).letter_counts, [3, 4, 6, 7, 9], 'air/هواء variants');
assert.deepEqual(power.find((q) => q.kind === 'text' && q.prompt.includes('السولار')).letter_counts, [5, 6, 8, 9, 11], 'power stroke variants');
assert.deepEqual(power.filter((q) => q.kind === 'number').map((q) => q.letter_count).sort((a, b) => a - b), [1, 1, 5], 'number questions get digit counts');

// Public questions expose letter counts (not the secret answers).
const anonView = await asAnon(db, async () => (await db.query('select id, letter_count, letter_counts from task_questions')).rows);
assert.equal(anonView.length, 12, 'anon can read question letter counts for published rooms');
assert.ok(anonView.every((q) => 'letter_counts' in q), 'letter_counts is publicly selectable alongside other question fields');
const leaked = await asUser(db, U(1), async () => (await db.query('select question_id from task_question_answers')).rows);
assert.equal(leaked.length, 0, 'secret answer key remains hidden');

const roomId = async (slug) => (await db.query('select id from rooms where slug = $1', [slug])).rows[0].id;
const ask = async (u, qid, answer) => asUser(db, U(u), async () => (await db.query('select submit_question($1, $2) as v', [qid, answer])).rows[0].v);
const join = async (u, room) => asUser(db, U(u), () => db.query('select join_room($1)', [room]));
const attempts = async (u, qid) => (await db.query('select count(*)::int n, count(*) filter (where correct)::int ok from question_attempts where user_id = $1 and question_id = $2', [U(u), qid])).rows[0];

// --- Task 1 question (multi-length key) enforces only the allowed lengths.
const irr = await roomId('agri-eng-water-irrigation');
const t1q = irrigation.find((q) => q.task_pos === 1);
await join(1, irr);
const mismatchT1 = await ask(1, t1q.id, 'ضخ'); // 2 letters
assert.equal(mismatchT1.correct, false);
assert.equal(mismatchT1.length_mismatch, true);
assert.equal(mismatchT1.expected_length, null, 'no single expected length for a multi-length key');
assert.deepEqual(mismatchT1.expected_lengths, [4, 5, 6, 7, 8, 9, 11]);
assert.deepEqual(await attempts(1, t1q.id), { n: 0, ok: 0 }, 'mismatch does not consume an attempt');
const wrongLenOk = await ask(1, t1q.id, 'كلمة'); // 4 letters (allowed length), wrong word
assert.equal(wrongLenOk.correct, false);
assert.equal(wrongLenOk.length_mismatch, undefined);
assert.deepEqual(await attempts(1, t1q.id), { n: 1, ok: 0 }, 'allowed length proceeds to answer matching');
const rightT1 = await ask(1, t1q.id, 'طلمبة'); // 5 letters
assert.equal(rightT1.correct, true, 'طلمبة (5 letters) accepted');
assert.equal((await db.query('select count(*)::int n from question_completions where user_id = $1 and question_id = $2', [U(1), t1q.id])).rows[0].n, 1);

// Another accepted alternative with a different length (مضخة = 4) also passes.
await join(2, irr);
assert.equal((await ask(2, t1q.id, 'مضخة')).correct, true, 'مضخة (4 letters) accepted');
await join(3, irr);
assert.equal((await ask(3, t1q.id, 'بالطلمبة')).correct, true, 'بالطلمبة (7 letters) accepted');

// --- Task 2 questions (single count) keep the strict existing behavior.
const t2q1 = irrigationT2.find((q) => q.letter_count === 4);
const t2q2 = irrigationT2.find((q) => q.letter_count === 7);
await join(4, irr);
const m4 = await ask(4, t2q1.id, 'الدفع'); // 5 letters
assert.equal(m4.length_mismatch, true);
assert.equal(m4.expected_length, 4);
assert.deepEqual(m4.expected_lengths, [4]);
assert.equal((await ask(4, t2q1.id, 'ضخ')).length_mismatch, true, '2 letters rejected');
assert.equal((await ask(4, t2q2.id, 'غاطسة')).length_mismatch, true, '6 letters rejected for 7-letter answer');
assert.equal((await ask(4, t2q1.id, 'الضخ')).correct, true);

// --- Number questions enforce their digit/character count.
const factory = await roomId('agri-eng-food-processing');
await join(5, factory);
assert.equal((await ask(5, factoryQ.id, '50')).length_mismatch, true, '2 digits rejected for 3-character answer');
assert.equal((await ask(5, factoryQ.id, '504.0')).length_mismatch, true, 'extra decimal characters rejected');
const mFactory = await ask(5, factoryQ.id, '50');
assert.equal(mFactory.expected_length, 3);
assert.equal((await ask(5, factoryQ.id, '504')).correct, true, '504 accepted (3 digits)');

// --- Power machinery text/number questions follow the same rule.
const powerRoom = await roomId('agri-eng-power-machinery');
const airQ = power.find((q) => q.kind === 'text' && q.prompt.includes('شوط السحب'));
const powerQ = power.find((q) => q.kind === 'text' && q.prompt.includes('السولار'));
const calcQ = power.find((q) => q.kind === 'number' && Number(q.tolerance) > 0);
assert.ok(calcQ && calcQ.prompt.includes('300 N') && calcQ.answer === '62.83', 'calculation question is the engine power problem');
await join(6, powerRoom);
assert.equal((await ask(6, airQ.id, 'هواءو')).length_mismatch, true, '5 letters rejected for air question');
assert.deepEqual((await ask(6, airQ.id, 'هواءو')).expected_lengths, [3, 4, 6, 7, 9]);
assert.equal((await ask(6, airQ.id, 'air')).correct, true, 'air (3 letters) accepted');
await join(7, powerRoom);
assert.equal((await ask(7, airQ.id, 'الهواء')).correct, true, 'الهواء (6 letters) accepted');
assert.equal((await ask(7, powerQ.id, 'شوط القدرة')).correct, true, 'شوط القدرة (9 letters) accepted');
await join(8, powerRoom);
assert.equal((await ask(8, calcQ.id, '62.8')).length_mismatch, true, '4 characters rejected for 62.83 (5)');
assert.equal((await ask(8, calcQ.id, '62.83')).correct, true, '62.83 accepted');
// Same length and inside tolerance is still accepted (62.80 = 5 chars, within ±0.3).
await join(9, powerRoom);
assert.equal((await ask(9, calcQ.id, '62.80')).correct, true, 'same letter count within tolerance accepted');

// --- Automatic standard for future questions via triggers (no manual letter-count input).
{
  const fixtureTask = T(1); // published room-1 task from fixture
  const nq = (await db.query(
    `insert into task_questions(task_id, position, prompt, placeholder, kind)
     values ($1, 90, 'سؤال جديد للاختبار', 'اكتب الإجابة', 'text') returning id`,
    [fixtureTask],
  )).rows[0].id;
  let row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.equal(row.letter_counts, null, 'new question without answer has no counts yet');

  await db.query(`insert into task_question_answers(question_id, answer) values ($1, 'اختبار|تجربة')`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.deepEqual(row.letter_counts, [5, 6], 'trigger derives counts when the answer is inserted');
  assert.equal(row.letter_count, null, 'multi-length answer keeps single letter_count null');

  await db.query(`update task_question_answers set answer = 'اختبار' where question_id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.deepEqual(row.letter_counts, [6]);
  assert.equal(row.letter_count, 6, 'single-length answer syncs letter_count too');

  // The new question works immediately through submit_question (allowed length/answer enforced).
  const m = await ask(1, nq, 'تجربة'); // 5, now not allowed
  assert.equal(m.length_mismatch, true);
  assert.deepEqual(m.expected_lengths, [6]);
  assert.equal((await ask(1, nq, 'اختبار')).correct, true);

  await db.query(`update task_questions set kind = 'ack' where id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.equal(row.letter_count, null, 'switching to ack clears letter_count');
  assert.equal(row.letter_counts, null, 'switching to ack clears letter_counts');

  await db.query(`update task_questions set kind = 'text' where id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.deepEqual(row.letter_counts, [6], 'switching back to text re-derives from the answer row');
  assert.equal(row.letter_count, 6);

  await db.query(`delete from task_question_answers where question_id = $1`, [nq]);
  row = (await db.query('select letter_count, letter_counts from task_questions where id = $1', [nq])).rows[0];
  assert.equal(row.letter_count, null, 'deleting the answer clears letter_count');
  assert.equal(row.letter_counts, null, 'deleting the answer clears letter_counts');
  await db.query(`delete from task_questions where id = $1`, [nq]);
}

// --- Idempotency: rerunning 053 does not duplicate triggers, alter questions or break the gate.
const beforeRerun = await loadQuestions();
const sql053 = await readFile(path.join(MIGRATIONS_DIR, '053_question_letter_counts_standard.sql'), 'utf8');
await db.exec(sql053);
await db.exec(sql053);
const afterRerun = await loadQuestions();
assert.equal(afterRerun.length, beforeRerun.length, '053 rerun adds no questions');
assert.deepEqual(afterRerun.map((q) => ({ id: q.id, letter_counts: q.letter_counts, letter_count: q.letter_count })),
  beforeRerun.map((q) => ({ id: q.id, letter_counts: q.letter_counts, letter_count: q.letter_count })), 'counts unchanged after rerun');
const triggerCount = (await db.query(
  `select count(*)::int n from pg_trigger where tgname in ('trg_task_question_letter_counts', 'trg_task_question_answer_letter_counts') and not tgisinternal`,
)).rows[0].n;
assert.equal(triggerCount, 2, 'exactly the two counting triggers exist after reruns');
assert.equal((await ask(4, t2q1.id, 'الضخ')).already, true, 'completed question unaffected by rerun');
const newUser = await asUser(db, U(1), async () => (await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp);
assert.equal((await ask(2, t1q.id, 'طلمبة')).already, true, 'completed task1 question unaffected by rerun');
assert.equal((await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp, newUser, 'rerun changes no XP');

console.log('ok   053 letter-count standard: all 9 non-ack questions derive/enforce counts (multi & single length), ack exempt, future questions automatic, idempotent');
await closeDb(db);
