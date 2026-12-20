// 059: room-release notifications — rooms.published_at trigger + per-user notification_reads RLS.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAppDb, closeDb, asAnon, asUser } from './harness.mjs';
import { seedFixture, U, R } from './fixture.mjs';

const db = await createAppDb();
await seedFixture(db);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const time = (v) => new Date(v).getTime();

// 1) Published rooms carry a release timestamp; drafts do not.
const pub = await one('select published_at from rooms where id = $1', [R(1)]);
assert.ok(pub.published_at, 'published fixture room must have published_at');
const draft = await one('select published_at from rooms where id = $1', [R(5)]);
assert.equal(draft.published_at, null, 'draft room must not have published_at');

// 2) Publishing a draft stamps published_at; editing while published keeps the stamp.
await db.query('update rooms set published = true where id = $1', [R(5)]);
const t1 = (await one('select published_at from rooms where id = $1', [R(5)])).published_at;
assert.ok(t1, 'publishing must stamp published_at');

await db.query("update rooms set title = 'غرفة 5 معدلة' where id = $1", [R(5)]);
const same1 = (await one('select published_at from rooms where id = $1', [R(5)])).published_at;
assert.equal(time(same1), time(t1), 'editing a published room must not bump published_at');

// Saving the admin form again with published=true must not re-announce the room.
await db.query("update rooms set published = true, title = 'غرفة 5' where id = $1", [R(5)]);
const same2 = (await one('select published_at from rooms where id = $1', [R(5)])).published_at;
assert.equal(time(same2), time(t1), 're-saving an already published room must keep published_at');

// 3) Unpublishing clears the stamp; republishing announces it again with a fresh time.
await db.query('update rooms set published = false where id = $1', [R(5)]);
assert.equal((await one('select published_at from rooms where id = $1', [R(5)])).published_at, null);
await new Promise((r) => setTimeout(r, 20));
await db.query('update rooms set published = true where id = $1', [R(5)]);
const t2 = (await one('select published_at from rooms where id = $1', [R(5)])).published_at;
assert.ok(t2 && time(t2) >= time(t1), 'republishing must stamp a new release time');

// 4) Direct inserts are stamped when already published, and drafts stay null.
const ins = (await db.query("insert into rooms(slug, title, published) values ('notif-new', 'غرفة جديدة', true) returning published_at")).rows[0];
assert.ok(ins.published_at, 'inserting a published room must stamp published_at');
const insDraft = (await db.query("insert into rooms(slug, title, published) values ('notif-draft', 'مسودة', false) returning published_at")).rows[0];
assert.equal(insDraft.published_at, null, 'inserting a draft must leave published_at null');

// 5) notification_reads: a learner can only read/write their own marks.
const roomIds = (await db.query('select id from rooms where published order by id limit 2')).rows.map((r) => r.id);
const [a, b] = roomIds;
await asUser(db, U(1), async () => {
  await db.query('insert into notification_reads(user_id, room_id) values ($1, $2)', [U(1), a]);
  const rows = (await db.query('select room_id from notification_reads')).rows;
  assert.deepEqual(rows.map((r) => r.room_id), [a]);
});
const readAt1 = (await one('select read_at from notification_reads where user_id = $1 and room_id = $2', [U(1), a])).read_at;
await new Promise((r) => setTimeout(r, 20));
await asUser(db, U(1), async () => {
  // upsert with ignoreDuplicates uses ON CONFLICT DO NOTHING and preserves the original read_at
  await db.query('insert into notification_reads(user_id, room_id) values ($1, $2) on conflict (user_id, room_id) do nothing', [U(1), a]);
});
const readAt2 = (await one('select read_at from notification_reads where user_id = $1 and room_id = $2', [U(1), a])).read_at;
assert.equal(time(readAt2), time(readAt1), 'duplicate read marks must keep the first read_at');

// A learner cannot mark a room read on behalf of another learner.
await assert.rejects(
  () => asUser(db, U(1), () => db.query('insert into notification_reads(user_id, room_id) values ($1, $2)', [U(2), a])),
  /row-level security|violates|permission denied/i,
);

// Another learner sees only their own rows.
await asUser(db, U(2), async () => {
  assert.equal((await db.query('select room_id from notification_reads')).rows.length, 0);
  await db.query('insert into notification_reads(user_id, room_id) values ($1, $2)', [U(2), b]);
  const rows = (await db.query('select user_id, room_id from notification_reads')).rows;
  assert.deepEqual(rows, [{ user_id: U(2), room_id: b }]);
});

// A learner cannot delete another learner's marks; deleting their own works.
await asUser(db, U(1), async () => {
  await db.query('delete from notification_reads where user_id = $2 or (user_id = $1 and room_id = $3)', [U(1), U(2), a]);
  // RLS limits the select to U(1)'s own rows, so only the other learner's row remains outside their view.
  const rows = (await db.query('select user_id, room_id from notification_reads')).rows;
  assert.deepEqual(rows, []);
});
const remaining = (await db.query('select user_id, room_id from notification_reads')).rows;
assert.deepEqual(remaining, [{ user_id: U(2), room_id: b }], 'U(1) must not delete U(2) mark');

// 6) Visitors can still read published rooms + release times, but have no access to notification_reads.
await asAnon(db, async () => {
  const rows = (await db.query('select id, published_at from rooms where published')).rows;
  assert.ok(rows.length > 0);
  assert.ok(rows.every((r) => r.published_at), 'every published room exposes published_at to visitors');
  await assert.rejects(() => db.query('select * from notification_reads'), /permission denied/i);
  await assert.rejects(
    () => db.query('insert into notification_reads(user_id, room_id) values ($1, $2)', [U(1), a]),
    /permission denied/i,
  );
});

// 7) The trigger helper is not callable by clients.
for (const role of ['anon', 'authenticated']) {
  const ok = (await one("select has_function_privilege($1, 'rooms_track_published_at()', 'execute') as ok", [role])).ok;
  assert.equal(ok, false, `${role} must not execute the trigger function directly`);
}

// 8) Re-applying the migration is safe and keeps existing release times and read marks.
const sql = await readFile(new URL('../../supabase/migrations/059_room_notifications.sql', import.meta.url), 'utf8');
const before = (await one('select published_at from rooms where id = $1', [R(5)])).published_at;
await db.exec(sql);
const after = (await one('select published_at from rooms where id = $1', [R(5)])).published_at;
assert.equal(time(after), time(before), 're-running 059 must not rewrite release times');
const kept = await one('select count(*)::int n from notification_reads');
assert.equal(kept.n, 1, 're-running 059 must not drop read marks');

console.log('notifications ok');
await closeDb(db);
