// 060: publish/unpublish for domains and specializations — backfill, defaults, RLS and RPC visibility.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAppDb, closeDb, asAnon, asUser, migrationFiles } from './harness.mjs';
import { seedFixture, U, P, R, id } from './fixture.mjs';

const D = (n) => id('f', n);
const S = (n) => id('9', n);
const db = await createAppDb();
await seedFixture(db);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const col = async (sql, params) => (await db.query(sql, params)).rows.map((r) => r.id);

// 1) New rows default to draft, like paths/modules/rooms.
const draftDom = await one("insert into domains(slug, name_ar) values ('draft-domain', 'مجال مسودة') returning id, published");
assert.equal(draftDom.published, false, 'new domains must start as drafts');
await db.query('delete from domains where id = $1', [draftDom.id]);

// 2) Catalogue tree:
//    d1 (pub) -> s1 (pub) -> p5 (pub)
//             -> s2 (draft) -> p6 (pub)
//    d2 (pub) -> s3 (pub) -> p7 (pub, with a completed room for U(1))
//    d3 (draft) -> s4 (pub) -> p9 (pub)
await db.query(
  `insert into domains(id, slug, name_ar, position, published) values
   ($1, 'd1', 'مجال 1', 1, true), ($2, 'd2', 'مجال 2', 2, true), ($3, 'd3', 'مجال 3', 3, false)`,
  [D(1), D(2), D(3)],
);
await db.query(
  `insert into specializations(id, domain_id, slug, name_ar, published) values
   ($1, $5, 's1', 'تخصص 1', true), ($2, $5, 's2', 'تخصص 2', false),
   ($3, $6, 's3', 'تخصص 3', true), ($4, $7, 's4', 'تخصص 4', true)`,
  [S(1), S(2), S(3), S(4), D(1), D(2), D(3)],
);
const extraPaths = [
  [5, 'pub-path-5', S(1), true],
  [6, 'pub-path-6', S(2), true],
  [7, 'pub-path-7', S(3), true],
  [8, 'pub-path-8', S(1), false],
  [9, 'pub-path-9', S(4), true],
];
for (const [n, slug, spec, pub] of extraPaths) {
  await db.query(
    `insert into paths(id, slug, name_ar, description, published, access_status, position, difficulty, specialization_id)
     values ($1, $2, $3, 'وصف', $4, 'open', $5, 'easy', $6)`,
    [P(n), slug, `مسار ${n}`, pub, n, spec],
  );
}
await db.query(
  `insert into rooms(id, path_id, module_id, slug, title, description, difficulty, est_minutes, completion_points, position, published, access_status)
   values ($1, $2, null, 'room-10', 'غرفة 10', 'وصف', 'easy', 20, 20, 1, true, 'open')`,
  [R(10), P(7)],
);
await db.query(
  `insert into room_joins(user_id, room_id, joined_at, completed_at) values ($1, $2, now() - interval '2 days', now() - interval '1 day')`,
  [U(1), R(10)],
);

const extraIds = [P(5), P(6), P(7), P(8), P(9)];
const visiblePaths = async () => col('select id from paths where id = any($1::uuid[]) order by id', [extraIds]);
const overviewIds = async () => {
  const res = await one('select paths_overview() as v');
  return (res.v || []).map((x) => x.path_id);
};

// 3) Anonymous visitors only see publishable rows from the tree.
await asAnon(db, async () => {
  assert.deepEqual(await col('select id from domains order by position'), [D(1), D(2)]);
  assert.deepEqual(await col('select id from specializations order by slug'), [S(1), S(3)]);
  assert.deepEqual(await visiblePaths(), [P(5), P(7)]);

  assert.ok((await one('select path_map($1) as v', ['pub-path-5'])).v, 'path under a published spec+domain is visible');
  assert.equal((await one('select path_map($1) as v', ['pub-path-6'])).v, null, 'path under a draft spec is hidden');
  assert.equal((await one('select path_map($1) as v', ['pub-path-8'])).v, null, 'draft path is hidden');
  assert.equal((await one('select path_map($1) as v', ['pub-path-9'])).v, null, 'path under a draft domain is hidden');

  const ov = await overviewIds();
  assert.ok(ov.includes(P(5)) && ov.includes(P(7)) && ov.includes(P(1)) && ov.includes(P(2)) && ov.includes(P(4)));
  assert.ok(!ov.includes(P(6)) && !ov.includes(P(8)) && !ov.includes(P(9)) && !ov.includes(P(3)));
});

const badgeBefore = await one("select _badge_value($1, 'paths_completed') as n", [U(1)]);
assert.equal(badgeBefore.n, 1, 'completed path under a published domain counts for badges');

// 4) An admin can unpublish a domain (admin_all policy); a regular learner cannot.
await db.query("update profiles set role = 'admin' where id = $1", [U(1)]);
const denied = await asUser(db, U(2), async () =>
  (await db.query('update domains set published = false where id = $1 returning id', [D(2)])).rows);
assert.equal(denied.length, 0, 'non-admin must not be able to unpublish a domain');
const changed = await asUser(db, U(1), async () =>
  (await db.query('update domains set published = false where id = $1 returning id, published', [D(2)])).rows);
assert.deepEqual(changed, [{ id: D(2), published: false }]);

// 5) Unpublishing the domain hides it, its specializations and its paths from every public surface.
await asAnon(db, async () => {
  assert.deepEqual(await col('select id from domains order by position'), [D(1)]);
  assert.deepEqual(await col('select id from specializations order by slug'), [S(1)]);
  assert.deepEqual(await visiblePaths(), [P(5)]);
  assert.equal((await one('select path_map($1) as v', ['pub-path-7'])).v, null);
  const ov = await overviewIds();
  assert.ok(!ov.includes(P(7)) && ov.includes(P(5)));
  // Rooms keep following their own published flag (same as an unpublished path).
  assert.ok((await col('select id from rooms where id = $1', [R(10)])).length === 1);
});
assert.equal((await one("select _badge_value($1, 'paths_completed') as n", [U(1)])).n, 0,
  'path under an unpublished domain no longer counts for badges');
await assert.rejects(
  () => asUser(db, U(1), () => db.query('select issue_certificate($1)', [P(7)])),
  /path unavailable/,
  'certificates must be refused for a path under an unpublished domain',
);

// 6) Republishing restores visibility without touching the paths' own flags.
await asUser(db, U(1), () => db.query('update domains set published = true where id = $1', [D(2)]));
await asAnon(db, async () => {
  assert.deepEqual(await visiblePaths(), [P(5), P(7)]);
  assert.ok((await one('select path_map($1) as v', ['pub-path-7'])).v);
});
assert.equal((await one("select _badge_value($1, 'paths_completed') as n", [U(1)])).n, 1);

// 7) Unpublishing a specialization hides its paths while other specializations stay visible.
await db.query('update specializations set published = false where id = $1', [S(1)]);
await asAnon(db, async () => {
  assert.deepEqual(await col('select id from specializations order by slug'), [S(3)]);
  assert.deepEqual(await visiblePaths(), [P(7)]);
});
await db.query('update specializations set published = true where id = $1', [S(1)]);

// 8) Re-applying 060 is safe and preserves publish state.
const sql = await readFile(new URL('../../supabase/migrations/060_publish_domains_specializations.sql', import.meta.url), 'utf8');
await db.exec(sql);
await asAnon(db, async () => {
  assert.deepEqual(await visiblePaths(), [P(5), P(7)]);
});
assert.equal((await one('select count(*)::int n from domains where id = any($1::uuid[])', [[D(1), D(2), D(3)]])).n, 3);
const afterRerun = await one("insert into domains(slug, name_ar) values ('draft-after-rerun', 'مسودة') returning published");
assert.equal(afterRerun.published, false, 'default stays draft after re-running 060');
await closeDb(db);

// 9) Upgrade path: rows that existed before 060 are backfilled as published, new rows stay drafts.
const before = (await migrationFiles()).filter((f) => f < '060');
const oldDb = await createAppDb({ only: before });
await oldDb.query("insert into domains(id, slug, name_ar) values ($1, 'old-d', 'مجال قديم')", [D(1)]);
await oldDb.query("insert into specializations(id, domain_id, slug, name_ar) values ($1, $2, 'old-s', 'تخصص قديم')", [S(1), D(1)]);
await oldDb.query(
  `insert into paths(id, slug, name_ar, description, published, access_status, position, difficulty, specialization_id)
   values ($1, 'old-path', 'مسار قديم', 'وصف', true, 'open', 1, 'easy', $2)`,
  [P(1), S(1)],
);
await oldDb.exec(sql);
const oldDomain = (await oldDb.query('select published from domains where id = $1', [D(1)])).rows[0];
const oldSpec = (await oldDb.query('select published from specializations where id = $1', [S(1)])).rows[0];
const oldPath = (await oldDb.query('select published from paths where id = $1', [P(1)])).rows[0];
assert.equal(oldDomain.published, true, 'existing domains must be backfilled as published');
assert.equal(oldSpec.published, true, 'existing specializations must be backfilled as published');
assert.equal(oldPath.published, true, 'existing paths must keep their published flag');
const newDom = (await oldDb.query("insert into domains(slug, name_ar) values ('new-d', 'جديد') returning published")).rows[0];
assert.equal(newDom.published, false, 'rows created after 060 start as drafts');
await closeDb(oldDb);

console.log('publish ok');
