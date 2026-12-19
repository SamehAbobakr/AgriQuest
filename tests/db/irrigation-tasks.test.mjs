// 051: Tasks 2 and 3 in the irrigation/water room.
//   * Task 2 «كيف تصل المياه إلى المزرعة؟» — pumps, pumping station, 2 short-answer questions
//     with a letter-count condition and secret accepted answers.
//   * Task 3 «ماذا يدرس مهندس نظم المياه والري وأين يعمل؟» — icon cards only (no photos), no
//     Lab, no graded questions; completion is a reading ack rendered as a single button.
//   * Task 1 (watercards) stays intact; all three tasks complete the room; idempotent.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, migrationFiles, asUser, asAnon, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);

const room = (await db.query(
  `select id, description, completion_points from rooms where slug = 'agri-eng-water-irrigation'`,
)).rows[0];
assert.ok(room, 'irrigation room exists');
assert.equal(room.completion_points, 20);

const loadTasks = async () => (await db.query(
  `select t.id, t.position, t.title, t.body, t.kind, t.points, t.hint, t.main_answer,
          t.lab_type, t.lab_config, t.image_url
     from tasks t
    where t.room_id = $1
    order by t.position, t.id`, [room.id],
)).rows;

const tasks = await loadTasks();
assert.equal(tasks.length, 3, 'room has three tasks after 051');
assert.deepEqual(tasks.map((t) => t.position), [1, 2, 3], 'tasks are ordered 1, 2, 3');
const [t1, t2, t3] = tasks;
assert.equal(t1.lab_type, 'watercards', 'task 1 stays the watercards lab');
assert.equal(t1.points, 20);
assert.equal(t2.title, 'كيف تصل المياه إلى المزرعة؟');
assert.equal(t3.title, 'ماذا يدرس مهندس نظم المياه والري وأين يعمل؟');

// --- Task 1 remains untouched: watercards config, flag, and its one content question.
const t1Answer = (await db.query(`select answer, lab_key from task_answers where task_id = $1`, [t1.id])).rows[0];
assert.equal(t1Answer.answer, 'AQ{water_source_rush}');
assert.equal(t1Answer.lab_key.rounds.r1.answer, 'surface');
assert.equal(t1.lab_config.flag, true);
assert.equal(t1.lab_config.rounds.length, 8);
const t1Questions = (await db.query(
  `select q.id, q.prompt, q.kind, q.letter_count, q.letter_counts, a.answer
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [t1.id],
)).rows;
assert.equal(t1Questions.length, 1, 'task 1 keeps its single content question');
assert.equal(t1Questions[0].kind, 'text');
assert.equal(t1Questions[0].answer, 'طلمبة', 'task 1 keeps one canonical answer after 054');
assert.equal(t1Questions[0].letter_count, 5, 'task 1 question letter count is derived from its single answer');
assert.deepEqual(t1Questions[0].letter_counts, [5], 'task 1 question allows only that one length');

// --- Task 2 content and questions.
assert.equal(t2.kind, 'question');
assert.equal(t2.points, 15);
assert.equal(t2.main_answer, false, 'task 2 has no main answer box');
assert.equal(t2.lab_type, null, 'task 2 has no lab');
assert.equal(t2.lab_config, null, 'task 2 has no lab config');
for (const needle of [
  'الطاقة الميكانيكية', 'طاقة هيدروليكية',
  'الضخ (Pumping)', 'الطلمبة الغاطسة (Submersible Pump)',
  'Centrifugal Pump', 'Submersible Pump',
  'الطلمبة الطاردة المركزية', 'الطلمبة الغاطسة',
  'مصدر المياه', 'ماسورة السحب', 'ماسورة الطرد',
  'محرك كهربائي', 'محرك احتراق داخلي',
  'كلمة واحدة',
  '/labs/water-pump-centrifugal.jpg',
  '/labs/water-pump-submersible.jpg',
  '/labs/water-pump-station-diagram.svg',
  '/labs/water-pump-station.jpg',
]) assert.ok(t2.body.includes(needle), `task 2 body mentions ${needle}`);

const q2s = (await db.query(
  `select q.id, q.position, q.prompt, q.hint, q.placeholder, q.kind, q.letter_count, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [t2.id],
)).rows;
assert.equal(q2s.length, 2, 'task 2 has exactly two questions');
assert.equal(q2s[0].prompt, 'ما الوظيفة الأساسية لطلمبة المياه في نظام الري؟');
assert.equal(q2s[1].prompt, 'ما اسم الطلمبة التي تُغمر داخل الماء في البئر أو الخزان؟');
assert.equal(q2s[0].placeholder, '____', 'placeholder shows the 4-letter count as underscores');
assert.equal(q2s[1].placeholder, '_______', 'placeholder shows the 7-letter count as underscores');
assert.equal(q2s[0].letter_count, 4);
assert.equal(q2s[1].letter_count, 7);
for (const q of q2s) {
  assert.equal(q.kind, 'text');
  assert.ok(q.hint, 'question has a hint');
  assert.match(q.hint, new RegExp(`${q.letter_count} حروف`), 'hint states the letter count');
  assert.equal(q.tolerance, null);
}
assert.ok(!q2s[0].answer.includes('|') && q2s[0].answer.replace(/[\u064B-\u065F\u0670\u0640]/g, '').length === 4, 'q1 stores one 4-letter answer');
assert.ok(!q2s[1].answer.includes('|') && q2s[1].answer.replace(/[\u064B-\u065F\u0670\u0640]/g, '').length === 7, 'q2 stores one 7-letter answer');
assert.ok(!t2.body.includes('الضخ|الضّخ') && !t2.body.includes('الغاطسة|الغاطسه'), 'secret multi-answer key list is not in the body');

// --- Task 3 content: card grids, no photos, no Lab and no graded questions.
assert.equal(t3.kind, 'question');
assert.equal(t3.points, 10);
assert.equal(t3.main_answer, false);
assert.equal(t3.lab_type, null, 'task 3 has no lab');
assert.equal(t3.lab_config, null, 'task 3 has no lab config');
for (const needle of [
  'الري السطحي (Surface Irrigation)',
  'الري بالرش (Sprinkler Irrigation)',
  'الري بالتنقيط (Drip Irrigation)',
  'الصرف الزراعي (Agricultural Drainage)',
  'الطلمبات (Pumps)',
  'محركات الاحتراق الداخلي (Internal Combustion Engines)',
  'استصلاح الأراضي والمساحة (Land Reclamation & Surveying)',
  'التصميم باستخدام AutoCAD',
  'مهندس ري الموقع (Site Irrigation Engineer)',
  'مهندس المكتب الفني (Technical Office Engineer)',
  'مهندس المساحة (Surveying Engineer)',
  'مهندس اللاندسكيب الناعم (Softscape Engineer)',
  'مهندس اللاندسكيب الصلب (Hardscape Engineer)',
  'مهندس اللاندسكيب (Landscape Engineer)',
  'الزراعة المائية والأكوابونيك (Hydroponics & Aquaponics)',
  'تخصصك الأساسي',
  'مجالات إضافية ممكنة',
  'ليست ضمانًا لوظيفة',
  ':::cards',
  'مسار أساسي',
  'مسار إضافي',
]) assert.ok(t3.body.includes(needle), `task 3 body mentions ${needle}`);
assert.ok(!t3.body.includes('/labs/'), 'task 3 uses no photos');
assert.ok(!/!\[[^\]]*\]\(/.test(t3.body), 'task 3 has no markdown images');
const cardLines = t3.body.split('\n').filter((l) => l.startsWith('- ') && l.includes('|'));
assert.equal(cardLines.length, 15, '8 subject cards + 2 core career cards + 5 additional career cards');

const t3Questions = (await db.query(
  `select q.id, q.prompt, q.placeholder, q.kind, q.letter_count, q.letter_counts, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1 order by q.position, q.id`, [t3.id],
)).rows;
assert.equal(t3Questions.length, 1, 'task 3 has only the ack row');
assert.equal(t3Questions[0].kind, 'ack');
assert.equal(t3Questions[0].placeholder, 'content_done', 'Room.jsx renders this as a reading-complete button, not a question');
assert.equal(t3Questions[0].letter_count, null);
assert.equal(t3Questions[0].letter_counts, null, 'ack questions are exempt from letter-count');
assert.equal(t3Questions[0].answer, 'ack');
assert.equal(t3Questions[0].tolerance, null);
assert.equal((await db.query(`select count(*)::int n from task_questions where task_id = $1 and kind <> 'ack'`, [t3.id])).rows[0].n, 0, 'task 3 has no graded questions');

const q1 = q2s[0].id;
const q2 = q2s[1].id;
const qack = t3Questions[0].id;

// --- Answers are secret: a regular authenticated user cannot read task_question_answers.
const leaked = await asUser(db, U(4), async () => (await db.query(
  `select question_id, answer from task_question_answers where question_id in ($1, $2, $3)`, [q1, q2, qack],
)).rows);
assert.equal(leaked.length, 0, 'correct answers are not exposed through RLS');

// --- Submitting requires joining the room, and anon is blocked.
const ask = (u, qid, answer) => asUser(db, U(u), async () => (await db.query(
  'select submit_question($1, $2) as v', [qid, answer],
)).rows[0].v);
const join = (u) => asUser(db, U(u), () => db.query('select join_room($1)', [room.id]));
await assert.rejects(ask(5, q1, 'الضخ'), /join required/);
let anonError;
try {
  await asAnon(db, () => db.query('select submit_question($1, $2)', [q1, 'الضخ']));
} catch (error) { anonError = error; }
assert.equal(anonError?.code, '42501', 'anon cannot submit task questions');

// --- User 1 completes Task 1 (kept intact), then Task 2, then Task 3 -> room completes.
await join(1);
const key = t1Answer.lab_key.rounds;
const firsts = Object.fromEntries(Object.keys(key).map((id) => [id, key[id].answer]));
const labDone = await asUser(db, U(1), async () => (await db.query(
  'select submit_lab($1, $2::jsonb) as v', [t1.id, JSON.stringify({ firsts })],
)).rows[0].v);
assert.equal(labDone.correct, true);
assert.equal(labDone.pending_questions, true);
const t1QuestionDone = await ask(1, t1Questions[0].id, 'طلمبة');
assert.equal(t1QuestionDone.correct, true);
assert.equal(t1QuestionDone.task_completed, true);
assert.equal(t1QuestionDone.points, 20, 'task 1 keeps its 20 XP');

// Letter-count condition: an answer with the wrong letter count is rejected before matching
// and does not consume an attempt or complete the question.
const shortQ1 = await ask(1, q1, 'ضخ');
assert.equal(shortQ1.correct, false);
assert.equal(shortQ1.length_mismatch, true);
assert.equal(shortQ1.expected_length, 4);
assert.equal((await db.query('select count(*)::int n from question_attempts where user_id = $1 and question_id = $2', [U(1), q1])).rows[0].n, 0, 'length mismatch does not consume an attempt');
assert.equal((await db.query('select count(*)::int n from question_completions where user_id = $1 and question_id = $2', [U(1), q1])).rows[0].n, 0);
const longQ1 = await ask(1, q1, 'الضخ.');
assert.equal(longQ1.correct, false);
assert.equal(longQ1.length_mismatch, true, 'punctuation makes the letter count wrong and is rejected');
assert.equal((await db.query('select count(*)::int n from question_attempts where user_id = $1 and question_id = $2', [U(1), q1])).rows[0].n, 0);

const t2First = await ask(1, q1, 'الضخ');
assert.equal(t2First.correct, true);
assert.equal(t2First.task_completed, false, 'task 2 needs both questions');
assert.equal(t2First.remaining, 1);

const shortQ2 = await ask(1, q2, 'غاطسة');
assert.equal(shortQ2.correct, false);
assert.equal(shortQ2.length_mismatch, true);
assert.equal(shortQ2.expected_length, 7);
const wrongQ2 = await ask(1, q2, 'الطلمبة');
assert.equal(wrongQ2.correct, false, 'right letter count but wrong word is rejected');
assert.equal(wrongQ2.length_mismatch, undefined);
const t2Second = await ask(1, q2, 'الغاطسة');
assert.equal(t2Second.correct, true);
assert.equal(t2Second.task_completed, true);
assert.equal(t2Second.points, 15);
assert.equal(t2Second.room_completed, false, 'task 3 is still remaining');
const roomAfterT2 = (await db.query(`select completed_at from room_joins where user_id = $1 and room_id = $2`, [U(1), room.id])).rows[0];
assert.equal(roomAfterT2.completed_at, null);

const xpBeforeT3 = (await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp;
const t3Done = await ask(1, qack, '');
assert.equal(t3Done.correct, true);
assert.equal(t3Done.task_completed, true, 'reading ack completes task 3');
assert.equal(t3Done.points, 10, 'task 3 awards 10 XP');
assert.equal(t3Done.room_completed, true, 'completing all three tasks completes the room');
const xpAfterT3 = (await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp;
assert.equal(xpAfterT3 - xpBeforeT3, 30, 'task 3 awards 10 XP and the room completion awards 20 XP once');
const roomDone = (await db.query(`select completed_at from room_joins where user_id = $1 and room_id = $2`, [U(1), room.id])).rows[0];
assert.ok(roomDone.completed_at, 'room join is marked completed');
const ledger = (await db.query(
  `select coalesce(sum(points), 0)::int total, count(*) filter (where reason = 'room_complete')::int room_rows
     from score_ledger where user_id = $1 and room_id = $2`, [U(1), room.id],
)).rows[0];
assert.equal(ledger.total, 65, 'task 1 (20) + task 2 (15) + task 3 (10) + room (20)');
assert.equal(ledger.room_rows, 1);
const repeatAck = await ask(1, qack, '');
assert.equal(repeatAck.already, true, 'repeat ack does not double-award');
assert.equal((await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp, xpAfterT3);

// --- Other learners: orthographic variants accepted; only matching letters complete.
await join(2);
assert.equal((await ask(2, q1, 'الدفع')).length_mismatch, true, '5 letters rejected for a 4-letter answer');
assert.equal((await ask(2, q1, 'الضّخ')).correct, true, 'diacritics are ignored by the letter count and match');
assert.equal((await ask(2, q2, 'الغاطسه')).correct, true, 'ta marbuta/ha variant normalizes and has 7 letters');
const q2DoneBy2 = await ask(2, q2, 'الغاطسه');
assert.equal(q2DoneBy2.already, true);
const room2 = (await db.query(`select completed_at from room_joins where user_id = $1 and room_id = $2`, [U(2), room.id])).rows[0];
assert.equal(room2.completed_at, null, 'task 2 alone does not complete the room');
const cc2 = (await db.query(`select count(*)::int n from question_completions where user_id = $1 and question_id in ($2, $3)`, [U(2), q1, q2])).rows[0].n;
assert.equal(cc2, 2, 'both short answers are recorded as completed');

await join(3);
assert.equal((await ask(3, q1, 'الضخ')).correct, true);
assert.equal((await ask(3, q2, 'الغاطسة')).correct, true);
const task2_3 = await asUser(db, U(3), async () => (await db.query(
  `select completed_at from task_completions where user_id = $1 and task_id = $2`, [U(3), t2.id],
)).rows[0]);
assert.ok(task2_3.completed_at, 'both short answers complete task 2');

// --- Idempotency: re-running 051 leaves ids, counts, answer keys and task 1 untouched.
const sql051 = await readFile(path.join(MIGRATIONS_DIR, '051_irrigation_pumps_and_careers.sql'), 'utf8');
const beforeRerun = await loadTasks();
await db.exec(sql051);
const afterRerun = await loadTasks();
assert.equal(afterRerun.length, 3, '051 rerun does not duplicate tasks');
assert.deepEqual(afterRerun.map((t) => t.id), beforeRerun.map((t) => t.id), 'task ids stay the same');
assert.deepEqual(afterRerun.map((t) => t.position), [1, 2, 3]);
assert.deepEqual({ ...afterRerun[0] }, { ...beforeRerun[0] }, 'task 1 row is unchanged by 051 (including rerun)');
assert.equal((await db.query(`select count(*)::int n from task_questions where task_id = $1`, [t2.id])).rows[0].n, 2, 'task 2 still has two questions');
assert.equal((await db.query(`select count(*)::int n from task_questions where task_id = $1`, [t3.id])).rows[0].n, 1, 'task 3 still has one ack row');
assert.equal((await db.query(`select count(*)::int n from task_question_answers where question_id in ($1, $2, $3)`, [q1, q2, qack])).rows[0].n, 3, 'no duplicate answer rows');
const rerunQs = (await db.query(
  `select id, prompt, placeholder, letter_count, letter_counts from task_questions where task_id = $1 order by position`, [t2.id],
)).rows;
assert.equal(rerunQs[0].letter_count, 4);
assert.equal(rerunQs[1].letter_count, 7);
assert.deepEqual(rerunQs[0].letter_counts, [4]);
assert.deepEqual(rerunQs[1].letter_counts, [7]);
const rerunKeys = (await db.query(
  `select answer from task_question_answers where question_id in ($1, $2) order by question_id`, [q1, q2],
)).rows;
assert.ok(rerunKeys.every((r) => !r.answer.includes('|')), 'rerunning 051 still stores single answers (trigger normalizes)');
assert.equal(rerunQs[0].placeholder, '____');
assert.equal(rerunQs[1].placeholder, '_______');
assert.equal((await db.query(`select count(*)::int n from task_completions where user_id = $1 and task_id = $2`, [U(1), t3.id])).rows[0].n, 1, 'rerun keeps completions');
assert.equal((await db.query('select xp from profiles where id = $1', [U(1)])).rows[0].xp, xpAfterT3, 'rerun changes no XP');
// Letter-count gate still active after rerun.
await assert.rejects(ask(4, q1, 'الضخ'), /join required/);
await join(4);
assert.equal((await ask(4, q1, 'ضخ')).length_mismatch, true, 'letter-count gate still rejects after rerun');

// --- Upgrade path: a database stopped at 050 gets tasks 2 and 3 without changing task 1.
{
  const files = (await migrationFiles()).filter((f) => ![
    '051_irrigation_pumps_and_careers.sql',
    '052_food_processing_careers_cards.sql',
    '053_question_letter_counts_standard.sql',
    '054_single_answer_and_letter_limit.sql',
  ].includes(f));
  const db2 = await createAppDb({ only: files });
  const before = (await db2.query(
    `select t.id, t.position, t.title, t.body, t.kind, t.points, t.hint, t.main_answer, t.lab_type, t.lab_config,
            a.answer, a.lab_key
       from tasks t join task_answers a on a.task_id = t.id
       join rooms r on r.id = t.room_id
      where r.slug = 'agri-eng-water-irrigation'`,
  )).rows;
  assert.equal(before.length, 1, '050 room has one task');
  await db2.exec(sql051);
  const after = (await db2.query(
    `select t.id, t.position, t.title, t.body, t.kind, t.points, t.hint, t.main_answer, t.lab_type, t.lab_config,
            a.answer, a.lab_key
       from tasks t join task_answers a on a.task_id = t.id
       join rooms r on r.id = t.room_id
      where r.slug = 'agri-eng-water-irrigation'`,
  )).rows;
  assert.equal(after.length, 1, 'task 1 with its answer row is preserved');
  assert.deepEqual({ ...after[0] }, { ...before[0] }, '050 task 1 is byte-for-byte unchanged by 051');
  const all = (await db2.query(
    `select t.position, t.title, t.kind, t.lab_type, t.main_answer
       from tasks t join rooms r on r.id = t.room_id
      where r.slug = 'agri-eng-water-irrigation' order by t.position`,
  )).rows;
  assert.deepEqual(all.map((x) => x.position), [1, 2, 3]);
  assert.equal(all[1].title, 'كيف تصل المياه إلى المزرعة؟');
  assert.equal(all[2].title, 'ماذا يدرس مهندس نظم المياه والري وأين يعمل؟');
  assert.equal(all[1].lab_type, null);
  assert.equal(all[2].lab_type, null);
  await closeDb(db2);
}

console.log('ok   051 irrigation tasks 2 & 3: pumps + short letter-count answers, cards without photos, reading ack, room completion, idempotent');
await closeDb(db);
