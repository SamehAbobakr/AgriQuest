import assert from 'node:assert/strict';
import { createAppDb, closeDb, migrationFiles, asUser, asAnon } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

// 050: irrigation room = one task, a timed card game ('watercards') + flag + one content question.
// This test exercises 050 on its own (up to 050); migration 051 adds tasks 2 and 3 afterwards.
// 058 (another room's missions) is also left out: this test re-runs 050 below, and 050 re-creates the older lab_type list.
const db = await createAppDb({ only: (await migrationFiles()).filter((f) => !f.startsWith('051_') && !f.startsWith('058_')) });
await seedFixture(db);

const room = (await db.query(`select id, description, completion_points from rooms where slug = 'agri-eng-water-irrigation'`)).rows[0];
assert.ok(room, 'irrigation room exists');
const load = async () => (await db.query(
  `select t.id, t.position, t.title, t.body, t.kind, t.lab_type, t.lab_config, t.points, a.answer, a.lab_key
     from tasks t join task_answers a on a.task_id = t.id where t.room_id = $1 order by t.position`, [room.id])).rows;

const tasks = await load();
assert.equal(tasks.length, 1, 'task 2 is removed');
const t = tasks[0];
assert.equal(t.lab_type, 'watercards');
assert.equal(t.answer, 'AQ{water_source_rush}');
assert.equal(t.lab_config.flag, true);
assert.equal(t.lab_config.rounds.length, 8);
assert.ok(!JSON.stringify(t.lab_config).includes('"answer"'), 'public config carries no answers');
assert.match(t.body, /المياه السطحية/, 'content of task 1 is kept');
assert.ok(!/التحدي الأول: صورة البئر/.test(t.body) && !/التحدي الثاني/.test(t.body), 'old challenges are gone from the body');
assert.match(room.description, /مدير مياه المزرعة/);

const questions = (await db.query(`select q.id, q.kind from task_questions q where q.task_id = $1`, [t.id])).rows;
assert.equal(questions.length, 1, 'one content question');

// idempotent
const sql = (await import('node:fs/promises')).readFile;
const { MIGRATIONS_DIR } = await import('./harness.mjs');
const path = (await import('node:path')).default;
const sql050 = await sql(path.join(MIGRATIONS_DIR, '050_irrigation_card_challenge.sql'), 'utf8');
await db.exec(sql050);
assert.equal((await load()).length, 1, '050 is idempotent');
assert.equal((await db.query(`select count(*)::int c from task_questions where task_id = $1`, [t.id])).rows[0].c, 1);

const key = t.lab_key.rounds;
const ids = Object.keys(key);
const call = (u, resp) => asUser(db, u, async () => (await db.query('select submit_lab($1, $2::jsonb) as v', [t.id, JSON.stringify(resp)])).rows[0].v);

// not joined -> blocked (check and final)
await assert.rejects(call(U(1), { check: { round: 'r1', pick: 'surface' } }), /join required/);

await asUser(db, U(1), () => db.query('select join_room($1)', [room.id]));
await asUser(db, U(2), () => db.query('select join_room($1)', [room.id]));

// per-round check
const ok1 = await call(U(1), { check: { round: 'r1', pick: key.r1.answer } });
assert.equal(ok1.round_ok, true);
const bad1 = await call(U(1), { check: { round: 'r1', pick: 'none' } });
assert.equal(bad1.round_ok, false);
assert.equal(bad1.answer, key.r1.answer);
assert.ok(bad1.explanation);
assert.equal((await db.query(`select count(*)::int c from attempts where task_id = $1`, [t.id])).rows[0].c, 0, 'checks are not recorded as attempts');

const firstsAll = Object.fromEntries(ids.map((i) => [i, key[i].answer]));

// 2 mistakes allowed, 3 are not; missing rounds are rejected
const twoWrong = { ...firstsAll, r1: 'none', r2: 'none' };
const threeWrong = { ...twoWrong, r3: 'none' };
const missing = { ...firstsAll }; delete missing.r8;

const wrongRes = await call(U(2), { firsts: threeWrong });
assert.equal(wrongRes.correct, false);
assert.equal((await call(U(2), { firsts: missing })).correct, false, 'missing round is rejected');
assert.equal((await call(U(2), {})).correct, false, 'empty response is rejected');

const pass = await call(U(1), { firsts: twoWrong });
assert.equal(pass.correct, true, 'two first-try mistakes still pass');
assert.equal(pass.flag, 'AQ{water_source_rush}');
assert.equal(pass.pending_questions, true, 'content question still pending');

// answer the content question, then the room completes
const qid = questions[0].id;
const wrongQ = await asUser(db, U(1), async () => (await db.query('select submit_question($1, $2) as v', [qid, 'محرك'])).rows[0].v);
assert.equal(wrongQ.correct, false);
for (const good of ['طلمبة', 'مضخة', 'بمضخة']) {
  const u = good === 'طلمبة' ? U(1) : null;
  if (!u) continue;
  const res = await asUser(db, u, async () => (await db.query('select submit_question($1, $2) as v', [qid, good])).rows[0].v);
  assert.equal(res.correct, true);
}
const st = (await db.query(`select j.completed_at from room_joins j where j.user_id = $1 and j.room_id = $2`, [U(1), room.id])).rows[0];
assert.ok(st.completed_at, 'room completes after flag + question');

let anonError;
try { await asAnon(db, () => db.query('select submit_lab($1, $2::jsonb)', [t.id, JSON.stringify({ check: { round: 'r1', pick: 'x' } })])); } catch (e) { anonError = e; }
assert.equal(anonError?.code, '42501', 'anon is blocked');

console.log('ok   050 irrigation: card challenge, per-round check, mistakes limit, flag + content question, room completion');
await closeDb(db);
