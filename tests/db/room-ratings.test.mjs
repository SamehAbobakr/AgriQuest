// 066: Room ratings (1–10 recommendation score) + learner "reset progress" for one room.
// Verifies: RLS/write path, admin report, reset scope (room only), XP/level/activity/badges/certificates,
// rating kept across reset, re-completion works, idempotent migration.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U, P, R, T } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => !f.startsWith('062_') && !f.startsWith('063_') && !f.startsWith('066_'),
);
const db = await createAppDb({ only: files });
await seedFixture(db);

const sql = await readFile(path.join(MIGRATIONS_DIR, '066_room_ratings_reset_progress.sql'), 'utf8');
await db.exec(sql);

const one = async (query, params) => (await db.query(query, params)).rows[0];
const asUserOne = (uid, fn) => asUser(db, uid, fn);

const u9 = U(9);
const u3 = U(3);
const u4 = U(4);
const u8 = U(8);
const admin = U(1);
const room1 = R(1);
const room2 = R(2);
const room3 = R(3);

// Clean slate for U(9): no initial ledger/activity, xp 0 level 1. Fixture completions/joins do not include U(9).
await db.query('delete from score_ledger where user_id = $1', [u9]);
await db.query('delete from activity_days where user_id = $1', [u9]);
await db.query('update profiles set xp = 0, level = 1 where id = $1', [u9]);

// ---------------------------------------------------------------------------
// Complete room 1 as U(9): T1 (question 10) + T2 (flag 15) + T11 (question 10) + room 1 bonus (20) = 55 XP
// ---------------------------------------------------------------------------
const joinRoom = (uid, room) => asUser(db, uid, () => db.query('select join_room($1)', [room]));
const answer = (uid, task, text) => asUser(db, uid, async () => (await db.query(
  'select submit_answer($1, $2) as v', [task, text],
)).rows[0].v);

await joinRoom(u9, room1);
const a1 = await answer(u9, T(1), 'answer1');
assert.equal(a1.correct, true);
assert.equal(a1.points, 10);
const a2 = await answer(u9, T(2), 'AQ{fixture_two}');
assert.equal(a2.points, 15);
const a3 = await answer(u9, T(11), 'answer11');
assert.equal(a3.points, 10);
assert.equal(a3.room_completed, true, 'last task completes the room');

let prof = await one('select xp, level from profiles where id = $1', [u9]);
assert.equal(prof.xp, 55);
assert.equal(prof.level, 1);
const joinedBefore = await one('select joined_at, completed_at from room_joins where user_id = $1 and room_id = $2', [u9, room1]);
assert.ok(joinedBefore.completed_at);
let act = await db.query('select day, actions, points from activity_days where user_id = $1', [u9]);
assert.equal(act.rows.length, 1);
assert.equal(act.rows[0].actions, 3);
assert.equal(act.rows[0].points, 55);

const badgesBefore = (await db.query(
  `select b.slug from user_badges ub join badges b on b.id = ub.badge_id where ub.user_id = $1 order by b.slug`, [u9],
)).rows.map((r) => r.slug);
assert.deepEqual(badgesBefore, ['first-flag', 'first-join', 'first-room', 'fixture-task-badge']);

// Certificates: one for path 1 (contains room 1 through module 1) and one for path 4 (unrelated).
await db.query(
  `insert into certificates(code, user_id, path_id, learner_name, path_name, est_minutes)
   values ('AGQ-RATE-0001', $1, $2, 'ibrahim full', 'مسار أ', 20),
          ('AGQ-RATE-0002', $1, $3, 'ibrahim full', 'مسار د', 20)`,
  [u9, P(1), P(4)],
);

// Snapshot other learner's data to prove resetting room 1 for U(9) never touches them.
const u3CompletionsBefore = (await one('select count(*)::int n from task_completions where user_id = $1', [u3])).n;
const u3JoinBefore = await one('select completed_at from room_joins where user_id = $1 and room_id = $2', [u3, room1]);

// ---------------------------------------------------------------------------
// Ratings: submit/update, validation, privileges, RLS and admin report
// ---------------------------------------------------------------------------
const rate = (uid, room, score) => asUser(db, uid, async () => (await db.query(
  'select rate_room($1, $2) as v', [room, score],
)).rows[0].v);

const firstRate = await rate(u9, room1, 9);
assert.deepEqual(firstRate, { score: 9, updated: false });
const firstTimes = await one('select created_at, updated_at from room_ratings where user_id = $1 and room_id = $2', [u9, room1]);
await new Promise((r) => setTimeout(r, 20));
const secondRate = await rate(u9, room1, 10);
assert.deepEqual(secondRate, { score: 10, updated: true }, 'rating can be changed, reported as update');
const row = await one('select score, created_at, updated_at from room_ratings where user_id = $1 and room_id = $2', [u9, room1]);
assert.equal(row.score, 10);
assert.equal(new Date(row.created_at).getTime(), new Date(firstTimes.created_at).getTime(), 'created_at is preserved');
assert.ok(new Date(row.updated_at).getTime() > new Date(firstTimes.updated_at).getTime(), 'updated_at moves on update');
assert.equal((await one('select count(*)::int n from room_ratings where user_id = $1 and room_id = $2', [u9, room1])).n, 1);

await assert.rejects(() => rate(u9, room1, 0), /invalid score/);
await assert.rejects(() => rate(u9, room1, 11), /invalid score/);
await assert.rejects(() => rate(u9, room1, null), /invalid score/);
await assert.rejects(() => rate(u8, room1, 8), /room not completed/, 'learners cannot rate rooms they have not completed');
await assert.rejects(() => rate(u9, R(5), 8), /room unavailable/, 'unpublished rooms cannot be rated');

// Other learners rate too (for aggregates): U(3) completed rooms 1 & 2, U(4) completed room 2.
assert.deepEqual(await rate(u3, room1, 7), { score: 7, updated: false });
assert.deepEqual(await rate(u3, room2, 4), { score: 4, updated: false });
assert.deepEqual(await rate(u4, room2, 8), { score: 8, updated: false });

// RLS: U(9) sees only their own rating; direct writes are blocked (no grants).
await asUser(db, u9, async () => {
  const rows = (await db.query('select user_id, room_id, score from room_ratings order by room_id')).rows;
  assert.deepEqual(rows, [{ user_id: u9, room_id: room1, score: 10 }]);
});
await assert.rejects(
  () => asUser(db, u9, () => db.query('insert into room_ratings(user_id, room_id, score) values ($1, $2, 5)', [u9, room2])),
  /permission denied/i,
);
await assert.rejects(
  () => asUser(db, u9, () => db.query('update room_ratings set score = 1 where user_id = $1 and room_id = $2', [u9, room1])),
  /permission denied/i,
);
await assert.rejects(
  () => asUser(db, u9, () => db.query('delete from room_ratings where user_id = $1 and room_id = $2', [u9, room1])),
  /permission denied/i,
);
await assert.rejects(
  () => rate(u9, room1, 10).then(() => asUser(db, u9, () => db.query('truncate room_ratings'))),
  /permission denied/i,
);
await asUser(db, u3, async () => {
  const rows = (await db.query('select room_id, score from room_ratings order by room_id')).rows;
  assert.deepEqual(rows, [{ room_id: room1, score: 7 }, { room_id: room2, score: 4 }], 'learners only see their own ratings');
});

// Non-admin cannot read the admin report.
await assert.rejects(
  () => asUser(db, u9, () => db.query('select room_ratings_report()')),
  /forbidden/,
);

// Promote U(1) to admin: can read all ratings directly and open the report.
await db.query("update profiles set role = 'admin' where id = $1", [admin]);
await asUser(db, admin, async () => {
  assert.equal((await one('select count(*)::int n from room_ratings')).n, 4);
});
const rep = (await asUser(db, admin, async () => (await db.query('select room_ratings_report() as v')).rows[0].v));
assert.equal(rep.ratings.length, 4);
const repR1 = rep.summary.find((s) => s.room_id === room1);
const repR2 = rep.summary.find((s) => s.room_id === room2);
assert.ok(repR1 && repR2, 'summary has rows for both rated rooms');
assert.equal(repR1.count, 2);
assert.equal(Number(repR1.average), 8.5);
assert.equal(repR1.promoters, 1, 'score 10 is a promoter');
assert.equal(repR1.detractors, 0, 'scores 7 and 10 are neither detractors');
assert.deepEqual(repR1.distribution, { 7: 1, 10: 1 });
assert.equal(repR1.title, 'غرفة 1');
assert.equal(repR2.count, 2);
assert.equal(Number(repR2.average), 6);
assert.equal(repR2.promoters, 0);
assert.equal(repR2.detractors, 1, 'score 4 is a detractor');
assert.deepEqual(repR2.distribution, { 4: 1, 8: 1 });
const repU9 = rep.ratings.find((r) => r.user_id === u9 && r.room_id === room1);
assert.equal(repU9.score, 10);
assert.equal(repU9.username, 'ibrahim');
assert.equal(repU9.full_name, 'ibrahim full');
assert.equal(repU9.room_title, 'غرفة 1');
assert.ok(repU9.updated_at);

// Anon has no access to ratings, rating RPC, report or reset RPC.
let anonErr;
try {
  await asAnon(db, () => db.query('select count(*) from room_ratings'));
} catch (error) { anonErr = error; }
assert.equal(anonErr?.code, '42501', 'anon cannot select room_ratings');
for (const call of [
  ['select rate_room($1, 8)', [room1]],
  ['select room_ratings_report()', []],
  ['select reset_room_progress($1)', [room1]],
]) {
  let err;
  try {
    await asAnon(db, () => db.query(call[0], call[1]));
  } catch (e) { err = e; }
  assert.equal(err?.code, '42501', `anon is blocked from ${call[0]}`);
}

// ---------------------------------------------------------------------------
// reset_room_progress: scope, side effects, rating kept
// ---------------------------------------------------------------------------
const reset = (uid, room) => asUser(db, uid, async () => (await db.query(
  'select reset_room_progress($1) as v', [room],
)).rows[0].v);

await assert.rejects(() => reset(u9, '00000000-0000-4000-8000-000000000999'), /room not found/);

const res1 = await reset(u9, room1);
assert.equal(res1.tasks, 3);
assert.equal(res1.questions, 0);
assert.equal(res1.attempts, 3);
assert.equal(res1.ledger, 4);
assert.equal(res1.points, 55);
assert.equal(res1.badges, 3);
assert.equal(res1.certificates, 1);
assert.equal(res1.activity_days, 1);

assert.equal((await one('select count(*)::int n from task_completions where user_id = $1', [u9])).n, 0);
assert.equal((await one('select count(*)::int n from attempts where user_id = $1', [u9])).n, 0);
assert.equal((await one('select count(*)::int n from score_ledger where user_id = $1', [u9])).n, 0);
assert.equal((await one('select count(*)::int n from activity_days where user_id = $1', [u9])).n, 0);
prof = await one('select xp, level from profiles where id = $1', [u9]);
assert.equal(prof.xp, 0);
assert.equal(prof.level, 1);
const joinAfter = await one('select joined_at, completed_at from room_joins where user_id = $1 and room_id = $2', [u9, room1]);
assert.ok(joinAfter, 'learner stays enrolled in the room');
assert.equal(new Date(joinAfter.joined_at).getTime(), new Date(joinedBefore.joined_at).getTime(), 'join timestamp is preserved');
assert.equal(joinAfter.completed_at, null, 'room is back to in-progress');
assert.deepEqual(
  (await db.query('select b.slug from user_badges ub join badges b on b.id = ub.badge_id where ub.user_id = $1 order by b.slug', [u9])).rows.map((r) => r.slug),
  ['first-join'],
  'only the join badge remains; room/flag/task badges are taken back',
);
assert.deepEqual(
  (await db.query('select code from certificates where user_id = $1 order by code', [u9])).rows.map((r) => r.code),
  ['AGQ-RATE-0002'],
  'the certificate for the path containing the reset room is removed; unrelated certificate stays',
);
const ratingAfterReset = await one('select score from room_ratings where user_id = $1 and room_id = $2', [u9, room1]);
assert.equal(ratingAfterReset.score, 10, 'the learner rating is kept as feedback');

// Other learners are unaffected by U(9)'s reset.
assert.equal((await one('select count(*)::int n from task_completions where user_id = $1', [u3])).n, u3CompletionsBefore);
const u3JoinAfter = await one('select completed_at from room_joins where user_id = $1 and room_id = $2', [u3, room1]);
assert.equal(new Date(u3JoinAfter.completed_at).getTime(), new Date(u3JoinBefore.completed_at).getTime());
assert.equal((await one('select count(*)::int n from room_ratings where user_id = $1', [u3])).n, 2);

// A room that is no longer completed cannot be rated again until it is re-completed.
await assert.rejects(() => rate(u9, room1, 5), /room not completed/);

// Another learner resetting room 1 has no effect on U(9).
const u9BeforeOtherReset = await one('select xp from profiles where id = $1', [u9]);
const otherReset = await reset(u8, room1);
assert.equal(otherReset.tasks, 0);
assert.equal(otherReset.points, 0);
assert.equal((await one('select xp from profiles where id = $1', [u9])).xp, u9BeforeOtherReset.xp);

// Re-completing room 1 after reset works fully: XP, completion, badges and rating update.
await answer(u9, T(1), 'answer1');
await answer(u9, T(2), 'AQ{fixture_two}');
const again = await answer(u9, T(11), 'answer11');
assert.equal(again.room_completed, true);
prof = await one('select xp, level from profiles where id = $1', [u9]);
assert.equal(prof.xp, 55);
assert.ok((await one('select completed_at from room_joins where user_id = $1 and room_id = $2', [u9, room1])).completed_at);
assert.equal((await one('select count(*)::int n from task_completions where user_id = $1', [u9])).n, 3);
assert.equal((await one('select count(*)::int n from score_ledger where user_id = $1', [u9])).n, 4);
const ratedAgain = await rate(u9, room1, 8);
assert.deepEqual(ratedAgain, { score: 8, updated: true }, 'existing rating is updated after re-completion');

// Complete another room (room 3, unlocked by room 1; flag 30 + room bonus 40 = 70 XP) so we can prove
// a second reset of room 1 keeps room 3's progress, XP, activity and badges.
await joinRoom(u9, room3);
const r3 = await answer(u9, T(5), 'AQ{fixture_five}');
assert.equal(r3.correct, true);
assert.equal(r3.room_completed, true);
prof = await one('select xp from profiles where id = $1', [u9]);
assert.equal(prof.xp, 125);
act = await db.query('select actions, points from activity_days where user_id = $1', [u9]);
assert.equal(act.rows.length, 1);
assert.equal(act.rows[0].actions, 4);
assert.equal(act.rows[0].points, 125);

const res2 = await reset(u9, room1);
assert.equal(res2.tasks, 3);
assert.equal(res2.points, 55);
assert.equal(res2.ledger, 4);
assert.equal(res2.badges, 1, 'only the task-title badge is taken back; room/flag/hard-room badges still hold through room 3');
assert.equal(res2.certificates, 0);
assert.equal(res2.activity_days, 0, 'the activity day still has room 3 work');

prof = await one('select xp, level from profiles where id = $1', [u9]);
assert.equal(prof.xp, 70, 'room 3 XP is preserved');
assert.equal(prof.level, 1);
assert.deepEqual(
  (await db.query('select t.room_id, t.id from task_completions c join tasks t on t.id = c.task_id where c.user_id = $1', [u9])).rows,
  [{ room_id: room3, id: T(5) }],
);
const ledgerAfter = await db.query(
  'select room_id, reason, points from score_ledger where user_id = $1 order by points', [u9],
);
assert.deepEqual(ledgerAfter.rows, [
  { room_id: room3, reason: 'task', points: 30 },
  { room_id: room3, reason: 'room_complete', points: 40 },
]);
assert.ok((await one('select completed_at from room_joins where user_id = $1 and room_id = $2', [u9, room3])).completed_at);
act = await db.query('select actions, points from activity_days where user_id = $1', [u9]);
assert.equal(act.rows.length, 1);
assert.equal(act.rows[0].actions, 1);
assert.equal(act.rows[0].points, 70);
assert.equal((await one('select score from room_ratings where user_id = $1 and room_id = $2', [u9, room1])).score, 8, 'rating still kept after reset');
assert.deepEqual(
  (await db.query('select b.slug from user_badges ub join badges b on b.id = ub.badge_id where ub.user_id = $1 order by b.slug', [u9])).rows.map((r) => r.slug),
  ['first-flag', 'first-join', 'first-room', 'hard-room'],
);

// ---------------------------------------------------------------------------
// Migration is idempotent: re-running keeps the table, rows, policies and functions working.
// ---------------------------------------------------------------------------
await db.exec(sql);
await asUser(db, admin, async () => {
  const rep2 = (await db.query('select room_ratings_report() as v')).rows[0].v;
  assert.equal(rep2.ratings.length, 4);
  const r1 = rep2.summary.find((s) => s.room_id === room1);
  assert.equal(r1.count, 2);
  assert.equal(Number(r1.average), 7.5);
});
assert.equal((await one('select score from room_ratings where user_id = $1 and room_id = $2', [u9, room1])).score, 8);

console.log('ok   066 room ratings + reset room progress: completion-gated rating, RLS/admin report, scoped reset keeps other rooms + rating, idempotent');
await closeDb(db);
