// 042 behavior: the juice factory tour lab validates the three modes (explore / trace / quiz),
// reveals the flag only for a complete correct response, and the task question completes the task afterwards.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);

const task = (await db.query(
  `select t.id, t.position, t.title, t.body, t.lab_type, t.lab_config, a.answer, a.lab_key
     from tasks t join task_answers a on a.task_id = t.id
    where t.title = 'جولة داخل مصنع العصائر' and t.lab_type = 'factory'`
)).rows[0];
assert.ok(task, 'factory task was created by 042');
assert.equal(task.lab_type, 'factory');
assert.equal(task.lab_config.flag, true, 'flag input is shown under the task');
// 045/048/052: the old hero image (which showed a woman) and its caption/source note are removed
// from the factory task body. The source attribution for the used photos lives in the Privacy page
// and public/labs/CREDITS.md instead.
{
  const body = task.body || '';
  assert.ok(!body.includes('![محطة معالجة'), 'hero caption is removed from the task body');
  assert.ok(!body.includes('/labs/factory-hero.jpg'), 'old factory hero image is removed from the task body by 052');
  assert.ok(!body.includes('مصدر الصورة'), 'image-source note is removed from the task body');
  assert.ok(!body.includes('USAID in Africa'), 'hero image-source attribution is not repeated inside the task');
  assert.ok(!body.includes('محطة معالجة مانجو'), 'hero image-source text is not repeated inside the task');
  assert.ok(body.includes('## من الشحنة إلى العبوة'), 'the rest of the factory task content stays intact');
}

// A database that ran the earlier 045 with the credit line is cleaned by 048.
{
  const legacy = '## من الشحنة إلى العبوة\n\n> **مصدر الصورة:** محطة معالجة مانجو ضمن سلسلة قيمة المانجو في مالي — USAID in Africa، ملكية عامة، ويكيميديا كومنز.\n\n![وصف](/labs/factory-hero.jpg)\n\nباقي الشرح.';
  await db.query('update tasks set body = $1 where id = $2', [legacy, task.id]);
  const cleanup = await readFile(path.join(MIGRATIONS_DIR, '048_remove_factory_credit_from_task.sql'), 'utf8');
  await db.exec(cleanup);
  const cleaned = (await db.query('select body from tasks where id = $1', [task.id])).rows[0].body;
  assert.ok(!cleaned.includes('مصدر الصورة') && !cleaned.includes('USAID in Africa'), '048 removes the credit line');
  assert.ok(cleaned.includes('![](/labs/factory-hero.jpg)'), '048 keeps the hero image without a caption');
  assert.ok(cleaned.includes('باقي الشرح.'), '048 keeps the rest of the task body');
  assert.ok(!cleaned.includes('\n\n\n'), '048 collapses extra blank lines');
  await db.exec(cleanup);
  const again = (await db.query('select body from tasks where id = $1', [task.id])).rows[0].body;
  assert.equal(again, cleaned, '048 is idempotent');
  // 052 removes the hero image altogether (the old asset showed a woman).
  const removeHero = await readFile(path.join(MIGRATIONS_DIR, '052_food_processing_careers_cards.sql'), 'utf8');
  await db.exec(removeHero);
  const noHero = (await db.query('select body from tasks where id = $1', [task.id])).rows[0].body;
  assert.ok(!noHero.includes('factory-hero.jpg'), '052 removes the old factory hero image');
  assert.ok(noHero.includes('باقي الشرح.'), '052 keeps the rest of the task body');
}

const room = (await db.query(`select id from rooms where slug = 'agri-eng-food-processing'`)).rows[0];
assert.ok(room, 'food-processing room exists');

const first = (await db.query(
  `select position from tasks where room_id = $1 and title = 'شحنة تحت الفحص'`, [room.id]
)).rows[0];
assert.equal(task.position, 2, 'factory task is positioned right after the receiving task');
assert.equal(first.position, 1, 'receiving task stays first');

const stations = task.lab_config.stations;
const faults = task.lab_config.faults;
assert.equal(stations.length, 5);
assert.equal(faults.length, 4);
assert.equal(new Set(stations.map((s) => s.id)).size, 5);
assert.deepEqual(stations.map((s) => s.id), ['washing', 'peeling', 'extraction', 'thermal', 'packaging']);
assert.ok(stations.every((s) => s.name && s.en && s.image_url && s.short && s.info));
assert.equal(task.answer, 'AQ{juice_factory_tour}');
assert.ok(!JSON.stringify(task.lab_config).includes('"step"'), 'stage order must stay hidden in lab_key');
assert.ok(!JSON.stringify(task.lab_config).includes('"station"'), 'fault answers must stay hidden in lab_key');
assert.deepEqual(task.lab_key.stations, {
  washing: { step: 1 }, peeling: { step: 2 }, extraction: { step: 3 }, thermal: { step: 4 }, packaging: { step: 5 },
});
assert.deepEqual(task.lab_key.faults, {
  f1: { station: 'washing' }, f2: { station: 'peeling' }, f3: { station: 'thermal' }, f4: { station: 'packaging' },
});

const questions = (await db.query(
  `select q.id, q.kind, q.prompt, q.hint, a.answer, a.tolerance
     from task_questions q join task_question_answers a on a.question_id = q.id
    where q.task_id = $1`, [task.id]
)).rows;
assert.equal(questions.length, 1, 'one calculation question lives under the task');
assert.equal(questions[0].kind, 'number');
assert.equal(questions[0].answer, '504');
assert.equal(Number(questions[0].tolerance), 1);

const ids = stations.map((s) => s.id);
const submitted = (extra = {}) => ({
  visited: ids,
  mini: Object.fromEntries(ids.map((id) => [id, id])),
  order: ['washing', 'peeling', 'extraction', 'thermal', 'packaging'],
  faults: { f1: 'washing', f2: 'peeling', f3: 'thermal', f4: 'packaging' },
  ...extra,
});
const submitAs = (n, response) => asUser(db, U(n), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify(response)])).rows[0].v;
});

// 1) Complete correct response: explore + trace + fault quiz -> flag.
const ok = await submitAs(6, submitted());
assert.equal(ok.correct, true, 'complete correct tour is accepted');
assert.equal(ok.flag, task.answer, 'correct tour reveals the flag');
assert.ok(String(ok.explanation || '').length > 0, 'explanation is returned with the flag');

// Shuffled order of visited stations in explore mode is still fine.
const shuffledVisits = await submitAs(7, submitted({ visited: [ids[4], ids[0], ids[3], ids[1], ids[2]] }));
assert.equal(shuffledVisits.correct, true, 'explore visit order does not matter');

// 2) Wrong answers are rejected in each mode.
const wrongOrder = await submitAs(8, submitted({ order: ['peeling', 'washing', 'extraction', 'thermal', 'packaging'] }));
assert.equal(wrongOrder.correct, false, 'swapped trace order is rejected');
const wrongFault = await submitAs(9, submitted({ faults: { f1: 'washing', f2: 'peeling', f3: 'packaging', f4: 'packaging' } }));
assert.equal(wrongFault.correct, false, 'misdiagnosed fault is rejected');
const missingVisit = await submitAs(1, submitted({ visited: ids.slice(0, 4) }));
assert.equal(missingVisit.correct, false, 'unvisited station is rejected');
const wrongMini = await submitAs(2, submitted({ mini: { ...submitted().mini, extraction: 'thermal' } }));
assert.equal(wrongMini.correct, false, 'wrong mini-challenge function is rejected');
const incomplete = await submitAs(3, { visited: ids, mini: {}, order: [], faults: {} });
assert.equal(incomplete.correct, false, 'empty modes are rejected');
const garbage = await submitAs(4, null);
assert.equal(garbage.correct, false, 'missing response is rejected');

let anonError;
try {
  await asAnon(db, async () => (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify(submitted())])).rows[0].v);
} catch (error) {
  anonError = error;
}
assert.ok(anonError, 'anon is blocked from submitting');
assert.equal(anonError.code, '42501', 'anon is blocked by execute privilege');

// 3) The flag is submitted as the task main answer, then the question under the task completes it.
const u5 = U(5);
const flow = await asUser(db, u5, async () => {
  await db.query('select join_room($1)', [room.id]);
  const lab = (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify(submitted())])).rows[0].v;
  const flag = (await db.query('select submit_answer($1, $2) as v', [task.id, lab.flag])).rows[0].v;
  const mine = (await db.query('select my_answers($1) as v', [room.id])).rows[0].v;
  const wrongQ = (await db.query('select submit_question($1, $2) as v', [questions[0].id, '600'])).rows[0].v;
  const okQ = (await db.query('select submit_question($1, $2) as v', [questions[0].id, '504'])).rows[0].v;
  return { lab, flag, mine, wrongQ, okQ };
});
assert.equal(flow.lab.flag, task.answer);
assert.equal(flow.flag.correct, true, 'flag is accepted as the task main answer');
assert.equal(flow.flag.pending_questions, true, 'task waits for its question after the flag');
assert.equal(flow.mine[task.id], task.answer, 'accepted flag is persisted for the learner');
assert.equal(flow.wrongQ.correct, false, 'wrong calculation is rejected');
assert.equal(flow.okQ.correct, true, '504 kg (720 x 0.70) is accepted');
assert.equal(flow.okQ.task_completed, true, 'task completes after flag + question');
assert.ok(flow.okQ.points > 0, 'task completion awards points');

console.log('ok   042 factory tour lab: correct modes accepted, wrong answers rejected, flag + question complete the task, anon blocked');
await closeDb(db);
