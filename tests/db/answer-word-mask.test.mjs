// 068: Word-aware answer masks.
//   * task_questions.word_lengths exposes the normalized letter length of each word in the single stored
//     answer, so the student UI can render a spaced underscore mask (e.g. {6,7} -> "______ _______").
//   * The sum stays equal to letter_counts / letter_count, follows answer edits through the existing
//     triggers, and is cleared for ack questions or missing answers.
//   * The secret answer key stays hidden; anon can only read the derived lengths.
import assert from 'node:assert/strict';
import { createAppDb, closeDb, asAnon, migrationSql } from './harness.mjs';

// 067 is production content that expects the live room's three admin-authored tasks; the clean harness
// fixture only has two, so skip it here (068 does not depend on it).
const db = await createAppDb({ exclude: ['067_software_task_lab.sql'] });
const fixtureTask = (await db.query('select id from tasks order by id limit 1')).rows[0].id;

const addQuestion = async (answer, kind = 'text') => {
  const id = (await db.query(
    `insert into task_questions(task_id, position, prompt, placeholder, kind)
     values ($1, 95, 'سؤال اختبار قناع الكلمات', '', $2) returning id`,
    [fixtureTask, kind],
  )).rows[0].id;
  await db.query('insert into task_question_answers(question_id, answer) values ($1, $2)', [id, answer]);
  return (await db.query(
    `select id, kind, letter_count, letter_counts, answer_case, word_lengths
       from task_questions where id = $1`,
    [id],
  )).rows[0];
};

// Existing single-word answers get their word length backfilled.
const all = (await db.query(
  `select q.id, q.kind, q.letter_count, q.letter_counts, q.word_lengths, a.answer
     from task_questions q left join task_question_answers a on a.question_id = q.id`,
)).rows;
for (const q of all) {
  if (q.kind === 'ack' || q.answer == null || q.answer.trim() === '') {
    assert.equal(q.word_lengths, null, 'ack / unanswered question has no word_lengths');
  } else {
    assert.ok(Array.isArray(q.word_lengths), 'non-ack question exposes word_lengths');
    assert.equal(q.word_lengths.reduce((a, b) => a + b, 0), q.letter_count, 'word lengths sum to letter_count');
  }
}
const irrigationT1 = all.find((q) => q.answer === 'طلمبة');
assert.deepEqual(irrigationT1.word_lengths, [5], 'طلمبة is one 5-letter word');
const waterQ = all.find((q) => q.answer === 'الضخ');
assert.deepEqual(waterQ.word_lengths, [4], 'الضخ is one 4-letter word');

// Multi-word answer: groups per word, including diacritics/extra spaces/hamza normalization.
const multi = await addQuestion('مستكشف الملفات');
assert.deepEqual(multi.word_lengths, [6, 7], 'مستكشف الملفات -> [6, 7]');
assert.deepEqual(multi.letter_counts, [13]);
assert.equal(multi.letter_count, 13);

const messy = await addQuestion('  مستكشِف   الملفــات  ');
assert.deepEqual(messy.word_lengths, [6, 7], 'extra spaces, tashkeel and tatweel are normalized away');
assert.equal(messy.letter_count, 13);

const latin = await addQuestion('Operating System');
assert.deepEqual(latin.word_lengths, [9, 6], 'Latin multi-word answer keeps word boundaries');
assert.equal(latin.letter_count, 15);

const number = await addQuestion('62.83', 'number');
assert.deepEqual(number.word_lengths, [5], 'number answer is one 5-character word');
assert.equal(number.letter_count, 5);

const flag = await addQuestion('QLX{test_flag}', 'flag');
assert.deepEqual(flag.word_lengths, [13], 'flag answer is one 13-character group');
assert.equal(flag.letter_count, 13);

// Legacy multi-alternative write still collapses to the single answer before deriving lengths.
const legacy = await addQuestion('اختبار|تجربة');
assert.deepEqual(legacy.word_lengths, [6], 'only the single canonical answer is measured');

// Updating the secret answer refreshes word_lengths automatically.
await db.query(`update task_question_answers set answer = 'كلمة ثانية' where question_id = $1`, [multi.id]);
let row = (await db.query('select word_lengths, letter_counts, letter_count from task_questions where id = $1', [multi.id])).rows[0];
assert.deepEqual(row.word_lengths, [4, 5], 'word_lengths follows an answer update');
assert.deepEqual(row.letter_counts, [9]);
assert.equal(row.letter_count, 9);

// ack clears it; switching back re-derives it.
await db.query(`update task_questions set kind = 'ack' where id = $1`, [multi.id]);
row = (await db.query('select word_lengths, letter_counts, letter_count from task_questions where id = $1', [multi.id])).rows[0];
assert.equal(row.word_lengths, null, 'ack clears word_lengths');
assert.equal(row.letter_counts, null);
await db.query(`update task_questions set kind = 'text' where id = $1`, [multi.id]);
row = (await db.query('select word_lengths, letter_counts, letter_count from task_questions where id = $1', [multi.id])).rows[0];
assert.deepEqual(row.word_lengths, [4, 5], 'switching back to text restores word_lengths');

// Deleting the answer clears it.
await db.query('delete from task_question_answers where question_id = $1', [multi.id]);
row = (await db.query('select word_lengths, letter_counts, letter_count from task_questions where id = $1', [multi.id])).rows[0];
assert.equal(row.word_lengths, null, 'deleting the answer clears word_lengths');
assert.equal(row.letter_counts, null);

// Public read: anon can select word_lengths together with letter counts; secret key table stays hidden.
const anonView = await asAnon(db, async () => (await db.query(
  'select id, word_lengths, letter_count, letter_counts from task_questions where id = $1',
  [waterQ.id],
)).rows);
assert.deepEqual(anonView, [{ id: waterQ.id, word_lengths: [4], letter_count: 4, letter_counts: [4] }]);

// Idempotent re-run: no duplicate rows, columns/trigger behavior unchanged.
const before = (await db.query('select count(*)::int n from task_questions')).rows[0].n;
const sql = await migrationSql('068_answer_word_mask.sql');
await db.exec(sql);
await db.exec(sql);
assert.equal((await db.query('select count(*)::int n from task_questions')).rows[0].n, before, '068 rerun adds no rows');
const rerunRow = (await db.query('select word_lengths from task_questions where id = $1', [messy.id])).rows[0];
assert.deepEqual(rerunRow.word_lengths, [6, 7], 'existing word_lengths preserved after rerun');
await db.query(`update task_question_answers set answer = 'سطر واحد' where question_id = $1`, [messy.id]);
assert.deepEqual(
  (await db.query('select word_lengths from task_questions where id = $1', [messy.id])).rows[0].word_lengths,
  [3, 4],
  'triggers still update word_lengths after rerun',
);

await closeDb(db);
console.log('answer-word-mask: ok');
