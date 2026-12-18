import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, migrationFiles, MIGRATIONS_DIR, asUser, asAnon } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const db = await createAppDb({ only: (await migrationFiles()).filter((f) => f !== '049_irrigation_water_sources.sql') });
await seedFixture(db);

await db.exec(await readFile(path.join(MIGRATIONS_DIR, '049_irrigation_water_sources.sql'), 'utf8'));

const room = (await db.query(`select id from rooms where slug = 'agri-eng-water-irrigation'`)).rows[0];
assert.ok(room, '049 created the irrigation room');

const task = (await db.query(
  `select t.id, t.position, t.kind, t.lab_type, t.lab_config, t.points, t.hint,
          a.answer, a.lab_key, r.description
     from tasks t join task_answers a on a.task_id = t.id join rooms r on r.id = t.room_id
    where r.slug = 'agri-eng-water-irrigation'
    order by t.position`,
)).rows[0];

assert.ok(task, '049 created task 1');
assert.equal(task.position, 1);
assert.equal(task.kind, 'lab');
assert.equal(task.lab_type, 'multiple_choice');
assert.equal(task.points, 10);
assert.equal(task.answer, 'AQ{water_source_01}');
assert.equal(task.lab_config.options.length, 3);
assert.equal(task.lab_key.options.b.correct, true);
assert.equal(task.lab_key.options.a.correct, false);
assert.equal(task.lab_key.options.c.correct, false);
assert.match(task.description, /مزرعة جديدة/);

const correct = await asUser(db, U(1), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify({ selected: ['b'] })])).rows[0].v;
});
assert.equal(correct.correct, true, 'surface water is accepted');
assert.equal(correct.flag, task.answer);
assert.match(correct.explanation, /سطحي/);

const wrong = await asUser(db, U(2), async () => {
  await db.query('select join_room($1)', [room.id]);
  return (await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify({ selected: ['a'] })])).rows[0].v;
});
assert.equal(wrong.correct, false, 'groundwater is rejected for a canal-side farm');

let anonError;
try {
  await asAnon(db, async () => {
    await db.query('select submit_lab($1, $2::jsonb) as v', [task.id, JSON.stringify({ selected: ['b'] })]);
  });
} catch (error) {
  anonError = error;
}
assert.ok(anonError, 'anon is blocked from submitting the lab');
assert.equal(anonError.code, '42501', 'anon is blocked from submitting the lab');

const roomState = (await db.query(
  `select j.completed_at, coalesce(sum(l.points), 0) as ledger
     from room_joins j left join score_ledger l on l.user_id = j.user_id and l.room_id = j.room_id
    where j.user_id = $1 and j.room_id = $2
    group by j.completed_at`,
  [U(1), room.id],
)).rows[0];
assert.ok(roomState.completed_at, 'room is completed after the only task');
assert.equal(Number(roomState.ledger), 30, 'task 10 + room completion 20 are awarded once');

console.log('ok   049 irrigation task 1: content, correct/incorrect lab answers, anon blocked, room completion');
await closeDb(db);