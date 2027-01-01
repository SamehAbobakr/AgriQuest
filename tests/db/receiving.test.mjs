// 038 behavior: the mango receiving lab accepts exactly the four decisions and 720 kg.
import assert from 'node:assert/strict';
import { createAppDb, closeDb, asUser, asAnon } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);

const task = (await db.query(
  `select t.id, t.lab_type, t.lab_config, a.answer, a.lab_key
     from tasks t join task_answers a on a.task_id = t.id
    where t.title = 'شحنة تحت الفحص' and t.lab_type = 'receiving'`
)).rows[0];
assert.ok(task, 'receiving task was created by 038');
assert.equal(task.lab_type, 'receiving');
assert.equal(task.lab_config.groups.length, 4);
assert.equal(task.answer, 'QLX{mango_receiving_ok}');
assert.equal(task.lab_key.answer, 720);

const room = (await db.query(`select id from rooms where slug = 'agri-eng-food-processing'`)).rows[0];
assert.ok(room, 'food-processing room exists');

const correct = {
  decisions: { ripe: 'accept', unripe: 'hold', damaged: 'sort', moldy: 'reject' },
  value: '720',
};
const ok = await asUser(db, U(1), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify(correct)])).rows[0].v;
});
assert.equal(ok.correct, true, 'correct decisions + 720 kg are accepted');
assert.equal(ok.flag, task.answer);

const wrongDecision = await asUser(db, U(2), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify({
    decisions: { ...correct.decisions, moldy: 'wash' }, value: '720',
  })])).rows[0].v;
});
assert.equal(wrongDecision.correct, false, 'accepting moldy fruit is rejected');

const wrongAmount = await asUser(db, U(3), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify({
    decisions: correct.decisions, value: '600',
  })])).rows[0].v;
});
assert.equal(wrongAmount.correct, false, '600 kg ignores the 120 kg sorted damaged fruit');

let anonError;
try {
  await asAnon(db, async () => (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify(correct)])).rows[0].v);
} catch (error) {
  anonError = error;
}
assert.ok(anonError, 'anon is blocked from submitting');
assert.equal(anonError.code, '42501', 'anon is blocked from submitting');

console.log('ok   038 receiving lab: correct answer accepted, wrong decisions/amounts rejected, anon blocked');
await closeDb(db);