// 058: room «اكتشف مسارك التعليمي» = two missions.
//   * Mission 1: reading-only intro, completed by a single 'ack' question (placeholder 'content_done').
//   * Mission 2: lab type 'pathfinder' — no right/wrong answers, no flag. submit_lab accepts the response only
//     when every scenario has a valid option index; the room completes after both missions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

// 062/063 add the newer 'pcbuild' lab type; left out because this test re-runs 058 below and 058
// re-creates the older lab_type check list without it.
const db = await createAppDb({ exclude: ['062_pc_build_lab.sql', '063_pc_lab_quiz.sql'] });
await seedFixture(db);

const room = (await db.query(`select id from rooms where slug = 'fixture-discover-path'`)).rows[0];
assert.ok(room, 'fixture discover-path room exists');
const load = async () => (await db.query(
  `select id, position, title, body, kind, points, main_answer, lab_type, lab_config
     from tasks where room_id = $1 order by position`, [room.id])).rows;

// ---- structure -------------------------------------------------------------------------------------
const tasks = await load();
assert.equal(tasks.length, 2, 'two missions');
const [t1, t2] = tasks;
assert.deepEqual(tasks.map((t) => t.position), [1, 2]);

assert.equal(t1.title, 'اكتشف أين تبدأ رحلتك!');
assert.equal(t1.kind, 'question');
assert.equal(t1.main_answer, false, 'no main answer box on the intro mission');
assert.equal(t1.points, 5);
assert.match(t1.body, /لقد خضت رحلة استكشافية بين أربعة من أهم مجالات الهندسة الزراعية/);
assert.match(t1.body, /استعد لاكتشاف مسارك!/);
const ack = (await db.query(`select q.id, q.kind, q.placeholder, qa.answer from task_questions q
                               left join task_question_answers qa on qa.question_id = q.id where q.task_id = $1`, [t1.id])).rows;
assert.equal(ack.length, 1);
assert.equal(ack[0].kind, 'ack');
assert.equal(ack[0].placeholder, 'content_done', 'rendered as one «أنهيت قراءة المهمة» button');
assert.equal(ack[0].answer, 'ack');

assert.equal(t2.title, 'مختبر اكتشاف المسار التعليمي');
assert.equal(t2.kind, 'lab');
assert.equal(t2.lab_type, 'pathfinder');
assert.equal(t2.points, 20);
assert.equal(t2.lab_config.flag, false, 'no flag input under the lab task');
assert.deepEqual(t2.lab_config.departments.map((d) => d.id), ['structures', 'power', 'processing', 'irrigation'], 'department order is kept (jsonb array)');
assert.ok(t2.lab_config.departments.every((d) => d.name && d.short && d.desc && d.why));
assert.ok(t2.lab_config.departments.every((d) => !('icon' in d)), 'no icons/emoji in this lab');
assert.equal(t2.lab_config.questions.length, 8);
const deptIds = new Set(t2.lab_config.departments.map((d) => d.id));
for (const q of t2.lab_config.questions) {
  assert.ok(q.text);
  assert.equal(q.options.length, 4);
  for (const o of q.options) {
    assert.ok(o.label && o.text);
    assert.ok(Object.keys(o.scores).length > 0 && Object.keys(o.scores).every((k) => deptIds.has(k)), 'scores only reference known departments');
  }
}
assert.equal((await db.query(`select count(*)::int c from task_answers where task_id = $1 and (answer is not null or lab_key is not null)`, [t2.id])).rows[0].c, 0,
  'no flag and no secret key for this lab');

// ---- submit_lab ------------------------------------------------------------------------------------
const lab = (u, resp) => asUser(db, u, async () => (await db.query('select submit_lab($1, $2::jsonb) as v', [t2.id, JSON.stringify(resp)])).rows[0].v);
const valid = [0, 1, 2, 3, 0, 1, 2, 3];

await assert.rejects(lab(U(1), { answers: valid }), /join required/, 'must join the room first');
for (const n of [1, 2, 3, 4]) await asUser(db, U(n), () => db.query('select join_room($1)', [room.id]));

// Each user may send at most 10 attempts a minute, so the invalid shapes are spread over three users.
const invalid = [
  [U(2), {}, 'missing answers'],
  [U(2), { answers: [] }, 'empty answers'],
  [U(2), { answers: valid.slice(0, 7) }, 'only 7 scenarios answered'],
  [U(2), { answers: [...valid, 0] }, 'one answer too many'],
  [U(3), { answers: [0, 1, 2, null, 0, 1, 2, 3] }, 'null answer'],
  [U(3), { answers: ['0', '1', '2', '3', '0', '1', '2', '3'] }, 'strings instead of numbers'],
  [U(3), { answers: [0, 1, 2, 4, 0, 1, 2, 3] }, 'option index out of range'],
  [U(4), { answers: [0, 1, 2, -1, 0, 1, 2, 3] }, 'negative option index'],
  [U(4), { answers: [0, 1, 2, 1.5, 0, 1, 2, 3] }, 'fractional option index'],
  [U(4), { answers: { a: 1 } }, 'answers is not an array'],
];
for (const [u, resp, why] of invalid) {
  const r = await lab(u, resp);
  assert.equal(r.correct, false, `rejected: ${why}`);
  assert.equal(r.points, 0);
}
assert.equal((await db.query(`select count(*)::int c from task_completions where task_id = $1`, [t2.id])).rows[0].c, 0, 'invalid responses never complete the lab');

// No "correct" combination: every valid combination is accepted, so the result is only the learner's own interests.
const first = await lab(U(1), { answers: valid });
assert.equal(first.correct, true);
assert.equal(first.points, 20);
assert.equal(first.room_completed, false, 'intro mission is still open');
assert.ok(!first.flag, 'no flag is revealed');
const other = await lab(U(2), { answers: [3, 3, 3, 3, 3, 3, 3, 3] });
assert.equal(other.correct, true, 'any complete set of choices is accepted');
assert.equal(other.points, 20);
const again = await lab(U(1), { answers: valid });
assert.equal(again.correct, true);
assert.equal(again.points, 0, 'XP is granted once per mission');

// ---- mission 1 (ack) -------------------------------------------------------------------------------
const doAck = (u) => asUser(db, u, async () => (await db.query('select submit_question($1, $2) as v', [ack[0].id, ''])).rows[0].v);
const done = await doAck(U(1));
assert.equal(done.correct, true);
assert.equal(done.task_completed, true, 'the single ack button completes the intro mission');
assert.equal(done.room_completed, true, 'both missions done -> room completed');
const sum = (u) => db.query(`select coalesce(sum(points),0)::int s from score_ledger where user_id = $1 and room_id = $2`, [u, room.id]).then((r) => r.rows[0].s);
assert.equal(await sum(U(1)), 5 + 20 + 20, 'intro 5 + lab 20 + room completion 20');
await doAck(U(1));
await lab(U(1), { answers: valid });
assert.equal(await sum(U(1)), 45, 'no duplicate points');
assert.equal(await sum(U(2)), 20, 'lab only (intro not read yet) -> room not complete');

// order does not matter: reading first and the lab second also completes the room
await doAck(U(3));
const third = await lab(U(3), { answers: valid });
assert.equal(third.room_completed, true);

// ---- migration behaviour ---------------------------------------------------------------------------
const sql058 = await readFile(path.join(MIGRATIONS_DIR, '058_discover_path_missions.sql'), 'utf8');
await db.exec(sql058);
assert.equal((await load()).length, 2, 'running 058 again does not duplicate the missions');
assert.equal((await db.query(`select count(*)::int c from task_questions where task_id = $1`, [t1.id])).rows[0].c, 1);
assert.equal((await db.query(`select count(*)::int c from task_completions where user_id = $1 and task_id in ($2, $3)`, [U(1), t1.id, t2.id])).rows[0].c, 2, 'progress is kept');

await db.query(`insert into rooms(slug, title, description, published, position) values ('fixture-discover-copy', 'اكتشف مسارك (نسخة)', 'x', true, 99)`);
await assert.rejects(db.exec(sql058), /أكتر من غرفة/, 'ambiguous room title asks for room_slug');
await db.query(`delete from rooms where slug = 'fixture-discover-copy'`);
await db.query(`update rooms set title = 'غرفة أخرى' where id = $1`, [room.id]);
await assert.rejects(db.exec(sql058), /مش لاقي غرفة/, 'missing room fails loudly instead of silently skipping');
await db.query(`update rooms set title = 'اكتشف مسارك التعليمي' where id = $1`, [room.id]);

console.log('ok   058 discover-path: intro (ack) + pathfinder lab validation, XP once, room completion, idempotent, loud failures');
await closeDb(db);
