// 043/044 behavior: one shared computer-fundamentals module linked to both target paths at position 2,
// identical content/progress from either path, no duplicate XP/badges, RLS/grants intact, other content untouched.
import assert from 'node:assert/strict';
import {
  createAppDb, closeDb, migrationFiles, migrationSql, consolidatedSqlThrough, asAnon, asUser,
} from './harness.mjs';
import { seedFixture, U, P, M, R } from './fixture.mjs';

const one = async (db, sql, params) => (await db.query(sql, params)).rows[0];
const canon = (v) => JSON.stringify(v);
const TITLE = 'أساسيات الكمبيوتر';
const DESC = 'يهدف هذا الموديول إلى تعريف طالب الزراعة والهندسة الزراعية بأساسيات استخدام الكمبيوتر، وإدارة الملفات، والتعامل مع البيانات والمعلومات الرقمية، واستخدام الأدوات المكتبية والتقنية التي يحتاجها في دراسته وعمله.';
const COVER = '/modules/computer-fundamentals.jpg';
const SLUGS = ['agriculture-level-1', 'agri-eng-level-1'];
const ROOM_SLUGS = [
  'cf-computer-components', 'cf-operating-systems-windows', 'cf-files-folders', 'cf-internet-search',
  'cf-word-excel', 'cf-digital-files-cloud', 'cf-digital-security',
];

// ---------------------------------------------------------------------------------------------
// 1) Migrating two paths that already have modules: shared module goes to position 2 on both,
//    existing modules keep their relative order, and re-running 044 changes nothing.
// ---------------------------------------------------------------------------------------------
{
  const baseline = (await migrationFiles()).filter((f) => f.startsWith('000_baseline_'));
  assert.equal(baseline.length, 1, 'single squashed baseline file');
  const db = await createAppDb({ only: baseline });
  await db.exec(await consolidatedSqlThrough('043_module_paths.sql')); // through 043
  await seedFixture(db);
  const sql044 = await migrationSql('044_computer_fundamentals_module.sql');

  const targets = (await db.query('select id, slug from paths where slug in ($1, $2)', SLUGS)).rows;
  assert.equal(targets.length, 2, 'fixture target paths exist');
  for (const p of targets) {
    for (const pos of [1, 2, 3]) {
      await db.query(
        `insert into modules(path_id, slug, title, description, published, position)
         values ($1, $2, $3, 'desc', true, $4)`,
        [p.id, `pre-${p.slug}-${pos}`, `سابق ${p.slug} ${pos}`, pos],
      );
    }
  }

  await db.exec(sql044);

  const mods = (await db.query("select id, path_id, title, description, cover_url, published from modules where slug = 'computer-fundamentals'")).rows;
  assert.equal(mods.length, 1, 'exactly one shared module record');
  assert.equal(mods[0].title, TITLE);
  assert.equal(mods[0].description, DESC);
  assert.equal(mods[0].cover_url, COVER);
  assert.equal(mods[0].published, true);

  for (const p of targets) {
    const links = (await db.query(
      `select m.slug, mp.position from module_paths mp join modules m on m.id = mp.module_id
       where mp.path_id = $1 order by mp.position, m.title`, [p.id],
    )).rows;
    assert.deepEqual(links.map((x) => [x.slug, x.position]), [
      [`pre-${p.slug}-1`, 1],
      ['computer-fundamentals', 2],
      [`pre-${p.slug}-2`, 3],
      [`pre-${p.slug}-3`, 4],
    ], `relative order after linking ${p.slug}`);
    const map = (await db.query('select path_map($1) as v', [p.slug])).rows[0].v;
    assert.deepEqual(map.modules.map((m) => m.slug), [
      `pre-${p.slug}-1`, 'computer-fundamentals', `pre-${p.slug}-2`, `pre-${p.slug}-3`,
    ]);
    assert.equal(map.modules[1].id, mods[0].id);
    assert.equal(map.modules[1].upcoming_rooms, 7);
  }

  const rooms = (await db.query(
    `select slug, published, description from rooms where module_id = $1 order by position`, [mods[0].id],
  )).rows;
  assert.deepEqual(rooms.map((r) => r.slug), ROOM_SLUGS);
  assert.ok(rooms.every((r) => r.published === false && r.description.includes('الأهداف')), 'all seven units are draft outlines with objectives');
  assert.equal((await one(db, 'select count(*)::int n from tasks t join rooms r on r.id = t.room_id where r.module_id = $1', [mods[0].id])).n, 0);

  // Re-run: no duplicate module/rooms, no extra shift.
  await db.exec(sql044);
  assert.equal((await one(db, "select count(*)::int n from modules where slug = 'computer-fundamentals'")).n, 1);
  assert.equal((await one(db, 'select count(*)::int n from rooms where module_id = $1', [mods[0].id])).n, 7);
  for (const p of targets) {
    const links = (await db.query(
      `select m.slug, mp.position from module_paths mp join modules m on m.id = mp.module_id
       where mp.path_id = $1 order by mp.position, m.title`, [p.id],
    )).rows;
    assert.deepEqual(links.map((x) => [x.slug, x.position]), [
      [`pre-${p.slug}-1`, 1],
      ['computer-fundamentals', 2],
      [`pre-${p.slug}-2`, 3],
      [`pre-${p.slug}-3`, 4],
    ], `relative order after re-running 044 on ${p.slug}`);
  }
  await closeDb(db);
}

// ---------------------------------------------------------------------------------------------
// 1b) A database that already ran the original supplied 042/043 SQL (module exists without cover,
//     already linked but maybe at the wrong position, one draft unit may exist): 044 fills the
//     cover, corrects the link position to 2 without duplicates, and keeps relative order.
// ---------------------------------------------------------------------------------------------
{
  const baseline = (await migrationFiles()).filter((f) => f.startsWith('000_baseline_'));
  const db2 = await createAppDb({ only: baseline });
  await db2.exec(await consolidatedSqlThrough('043_module_paths.sql'));
  await seedFixture(db2);
  const sql044 = await migrationSql('044_computer_fundamentals_module.sql');
  const t = (await db2.query('select id, slug from paths where slug in ($1, $2)', SLUGS)).rows;
  const pa2 = t.find((p) => p.slug === 'agriculture-level-1').id;
  const pb2 = t.find((p) => p.slug === 'agri-eng-level-1').id;
  for (const [slug, pos, pathId] of [['old-a1', 2, pa2], ['old-a2', 3, pa2], ['old-b1', 1, pb2], ['old-b2', 3, pb2]]) {
    await db2.query(
      "insert into modules(path_id, slug, title, description, published, position) values ($1,$2,$3,'d',true,$4)",
      [pathId, slug, slug, pos],
    );
  }
  const sharedId = (await db2.query(
    "insert into modules(path_id, slug, title, description, published, position) values ($1,'computer-fundamentals','أساسيات الكمبيوتر','old desc',true,2) returning id",
    [pa2],
  )).rows[0].id;
  // Trigger created the pa link at 2; put it at 1 (what the original 043 did with no earlier published module)
  // while pa's other modules were pushed to 2,3. pb was already correct (1, 2, 3).
  await db2.query('update module_paths set position = 1 where module_id = $1 and path_id = $2', [sharedId, pa2]);
  await db2.query('insert into module_paths(module_id, path_id, position) values ($1,$2,2)', [sharedId, pb2]);
  await db2.query(
    "insert into rooms(module_id, slug, title, description, difficulty, est_minutes, position, published) values ($1,'cf-computer-components','x','y','easy',30,1,false)",
    [sharedId],
  );

  await db2.exec(sql044);
  const sm = (await db2.query("select id, cover_url from modules where slug = 'computer-fundamentals'")).rows;
  assert.equal(sm.length, 1, 'still one module record');
  assert.equal(sm[0].cover_url, COVER, 'blank cover filled with the module image');
  for (const [pathId, a, b] of [[pa2, 'old-a1', 'old-a2'], [pb2, 'old-b1', 'old-b2']]) {
    const links = (await db2.query(
      `select m.slug, mp.position from module_paths mp join modules m on m.id = mp.module_id
       where mp.path_id = $1 order by mp.position, m.slug`, [pathId],
    )).rows;
    assert.deepEqual(links, [
      { slug: a, position: 1 }, { slug: 'computer-fundamentals', position: 2 }, { slug: b, position: 3 },
    ], 'shared module at position 2 with relative order preserved');
  }
  assert.equal((await one(db2, 'select count(*)::int n from rooms where module_id = $1', [sharedId])).n, 7, 'one draft unit kept, no duplicates');
  await db2.exec(sql044);
  assert.equal((await one(db2, "select count(*)::int n from modules where slug in ('computer-fundamentals','old-a1','old-a2','old-b1','old-b2')")).n, 5, 're-run adds no module');
  assert.equal((await one(db2, 'select count(*)::int n from rooms where module_id = $1', [sharedId])).n, 7, 're-run adds no rooms');
  await closeDb(db2);
}

// ---------------------------------------------------------------------------------------------
// 2) Full migrated database: content, shared progress, rewards, permissions, other paths.
// ---------------------------------------------------------------------------------------------
const db = await createAppDb({
  // 049-051 add the irrigation room/tasks to agri-eng-level-1; this suite asserts that path's room list
  // before/without the irrigation content, so leave those consolidated sections to their own tests.
  // 062/063 add the PC-building lab to one of the draft module rooms; left out here to keep the
  // "draft outlines have no tasks yet" invariant asserted below.
  exclude: [
    '049_irrigation_water_sources.sql', '050_irrigation_card_challenge.sql', '051_irrigation_pumps_and_careers.sql',
    '062_pc_build_lab.sql', '063_pc_lab_quiz.sql',
  ],
});
await seedFixture(db);

const mod = (await db.query("select id, path_id, title, description, cover_url, published, position from modules where slug = 'computer-fundamentals'")).rows;
assert.equal(mod.length, 1, 'one module row');
const shared = mod[0];
assert.equal(shared.title, TITLE);
assert.equal(shared.description, DESC);
assert.equal(shared.cover_url, COVER);
assert.equal(shared.published, true);

const targets = (await db.query('select id, slug from paths where slug in ($1, $2) order by slug', SLUGS)).rows;
assert.equal(targets.length, 2);
const pa = targets.find((p) => p.slug === 'agriculture-level-1');
const pb = targets.find((p) => p.slug === 'agri-eng-level-1');
const links = (await db.query(
  'select path_id, position from module_paths where module_id = $1 order by path_id', [shared.id],
)).rows;
assert.equal(links.length, 2, 'shared module linked to exactly two paths');
assert.ok(links.every((l) => l.position === 2), 'linked at position 2 on both paths');
assert.deepEqual(new Set(links.map((l) => l.path_id)), new Set([pa.id, pb.id]));

const units = (await db.query(
  `select r.id, r.slug, r.title, r.description, r.published, r.position, r.path_id
     from rooms r where r.module_id = $1 order by r.position`, [shared.id],
)).rows;
assert.equal(units.length, 7);
assert.deepEqual(units.map((r) => r.slug), ROOM_SLUGS);
assert.ok(units.every((r) => r.published === false && r.path_id === pa.id && r.description.includes('الأهداف')));
assert.equal((await one(db, 'select count(*)::int n from tasks t join rooms r on r.id = t.room_id where r.module_id = $1', [shared.id])).n, 0);

// Both path pages get the same module entry (same id, metadata, cover, progress/upcoming state).
const mapFor = async (slug, who = 'anon') => {
  const fn = () => one(db, 'select path_map($1) as v', [slug]);
  return (who === 'anon' ? await asAnon(db, fn) : await asUser(db, U(who), fn)).v;
};
for (const p of targets) {
  const map = await mapFor(p.slug);
  const entry = map.modules.find((m) => m.id === shared.id);
  assert.ok(entry, `shared module appears in ${p.slug}`);
  assert.equal(entry.position, 2);
  assert.equal(entry.title, TITLE);
  assert.equal(entry.description, DESC);
  assert.equal(entry.cover_url, COVER);
  assert.equal(entry.upcoming_rooms, 7);
  assert.equal(map.rooms.length, 0, 'draft rooms are not published as rooms yet');
}

// Existing modules and paths keep working and are not linked to the shared module.
const fixtureA = await mapFor('fixture-path-a');
const fixtureB = await mapFor('fixture-path-b');
assert.deepEqual(fixtureA.modules.map((m) => [m.id, m.position]), [[M(1), 1]]);
assert.deepEqual(fixtureB.modules.map((m) => [m.id, m.position]), [[M(3), 1]]);
assert.ok(!fixtureA.modules.some((m) => m.id === shared.id));
assert.ok(!fixtureB.modules.some((m) => m.id === shared.id));
const overviewBefore = Object.fromEntries((await asAnon(db, () => one(db, 'select paths_overview() as v'))).v.map((x) => [x.path_id, x]));
assert.equal(overviewBefore[pa.id].modules_total, 1);
assert.equal(overviewBefore[pb.id].modules_total, 1);
assert.equal(overviewBefore[P(1)].modules_total, 1);
assert.equal(overviewBefore[P(2)].modules_total, 1);
assert.equal(overviewBefore[P(4)].modules_total, 0);

// RLS / permissions on module_paths and the private path_room_links view.
await step('module_paths RLS and grants', async () => {
  const rls = await one(db, "select relrowsecurity from pg_class where relname = 'module_paths'");
  assert.equal(rls.relrowsecurity, true, 'module_paths RLS enabled');
  const policies = (await db.query("select policyname from pg_policies where schemaname = 'public' and tablename = 'module_paths'")).rows.map((r) => r.policyname);
  assert.ok(policies.includes('read module paths') && policies.includes('admin_module_paths'));
  const anonLinks = await asAnon(db, () => db.query('select path_id from module_paths where module_id = $1 order by path_id', [shared.id]));
  assert.deepEqual(anonLinks.rows.map((r) => r.path_id), links.map((l) => l.path_id).sort(), 'anon can read links of published modules');
  await assert.rejects(
    () => asAnon(db, () => db.query('insert into module_paths(module_id, path_id, position) values ($1,$2,99)', [shared.id, P(4)])),
    /permission denied/i,
  );
  await assert.rejects(
    () => asUser(db, U(1), () => db.query('insert into module_paths(module_id, path_id, position) values ($1,$2,99)', [shared.id, P(4)])),
    /permission denied|row-level security|violates/i,
  );
  const priv = await one(db, "select has_table_privilege('anon', 'path_room_links', 'select') as a, has_table_privilege('authenticated', 'path_room_links', 'select') as b");
  assert.equal(priv.a, false);
  assert.equal(priv.b, false);
  await assert.rejects(() => asAnon(db, () => db.query('select * from path_room_links limit 1')), /permission denied/i);
  await assert.rejects(() => asUser(db, U(1), () => db.query('select * from path_room_links limit 1')), /permission denied/i);
  // Admin policy allows managing links (restored immediately).
  await db.query("update profiles set role = 'admin' where id = $1", [U(1)]);
  const admin = await asUser(db, U(1), async () => {
    await db.query('insert into module_paths(module_id, path_id, position) values ($1,$2,99)', [shared.id, P(4)]);
    const n = (await db.query('select count(*)::int n from module_paths where module_id = $1', [shared.id])).rows[0].n;
    await db.query('delete from module_paths where module_id = $1 and path_id = $2', [shared.id, P(4)]);
    return n;
  });
  assert.equal(admin, 3, 'admin can add/remove a path link');
  await db.query("update profiles set role = 'learner' where id = $1", [U(1)]);
});

// Publish one of the shared draft units and add a small test task to verify shared room progress.
const sharedRoomId = units[0].id;
await db.query('update rooms set published = true where id = $1', [sharedRoomId]);
const taskId = (await one(db, `insert into tasks(room_id, position, title, body, kind, points) values ($1, 1, 'مهمة مشتركة', 'نص', 'question', 10) returning id`, [sharedRoomId])).id;
await db.query("insert into task_answers(task_id, answer) values ($1, 'shared-answer')", [taskId]);

const beforeA = await mapFor('agriculture-level-1', 8);
const beforeB = await mapFor('agri-eng-level-1', 8);
for (const map of [beforeA, beforeB]) {
  const room = map.rooms.find((r) => r.id === sharedRoomId);
  assert.ok(room, 'published shared room appears on both paths');
  assert.equal(room.state, 'available');
  assert.equal(room.module_id, shared.id);
  assert.equal(map.modules.find((m) => m.id === shared.id).upcoming_rooms, 6);
}

// Complete from path A: same room/task ids and completion visible from path B; points/badges once.
const xpBefore = (await one(db, 'select xp from profiles where id = $1', [U(8)])).xp;
const completeOnce = async (n) => asUser(db, U(n), async () => {
  await db.query('select join_room($1)', [sharedRoomId]);
  return (await db.query("select submit_answer($1, 'shared-answer') as v", [taskId])).rows[0].v;
});
const res8 = await completeOnce(8);
assert.equal(res8.correct, true);
assert.equal(res8.points, 10);
assert.equal(res8.room_completed, true);
assert.equal((await one(db, 'select xp from profiles where id = $1', [U(8)])).xp, xpBefore + 30, '10 task points + 20 room completion');
assert.equal((await one(db, "select count(*)::int n from task_completions where user_id = $1 and task_id = $2", [U(8), taskId])).n, 1);
assert.equal((await one(db, "select count(*)::int n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task'", [U(8), taskId])).n, 1);
assert.equal((await one(db, "select count(*)::int n from score_ledger where user_id = $1 and room_id = $2 and reason = 'room_complete'", [U(8), sharedRoomId])).n, 1);
assert.equal((await one(db, 'select count(*)::int n from room_joins where user_id = $1 and room_id = $2 and completed_at is not null', [U(8), sharedRoomId])).n, 1);

// Progress is identical from both paths; both paths also become complete for the certificate/badge helpers.
const afterA = await mapFor('agriculture-level-1', 8);
const afterB = await mapFor('agri-eng-level-1', 8);
const roomA = afterA.rooms.find((r) => r.id === sharedRoomId);
const roomB = afterB.rooms.find((r) => r.id === sharedRoomId);
assert.equal(roomA.state, 'completed');
assert.equal(roomB.state, 'completed');
assert.equal(roomA.done_count, 1);
assert.equal(roomB.done_count, 1);
assert.equal(roomA.task_count, 1);
assert.equal(roomB.task_count, 1);
assert.equal(canon(afterA.modules.find((m) => m.id === shared.id)), canon(afterB.modules.find((m) => m.id === shared.id)));
const overview8 = Object.fromEntries((await asUser(db, U(8), () => one(db, 'select paths_overview() as v'))).v.map((x) => [x.path_id, x]));
assert.equal(overview8[pa.id].rooms_total, 1);
assert.equal(overview8[pa.id].rooms_done, 1);
assert.equal(overview8[pb.id].rooms_total, 1);
assert.equal(overview8[pb.id].rooms_done, 1);
assert.equal((await one(db, "select _badge_value($1, 'paths_completed') as v", [U(8)])).v, 2, 'completing the shared room completes both paths in badge values');

// Both paths can issue their certificate using the shared room via path_room_links.
const certs = await asUser(db, U(8), async () => [
  (await db.query('select issue_certificate($1) as v', [pa.id])).rows[0].v,
  (await db.query('select issue_certificate($1) as v', [pb.id])).rows[0].v,
]);
assert.ok(certs[0].code && certs[1].code && certs[0].code !== certs[1].code);

// Repeating the same task/join (opening it via the other path) never pays XP/points or awards badges again.
const badgesBefore = (await one(db, 'select count(*)::int n from user_badges where user_id = $1', [U(8)])).n;
const again = await completeOnce(8);
assert.equal(again.correct, true);
assert.equal(again.points, 0);
assert.equal(again.room_completed, false);
assert.equal((await one(db, 'select xp from profiles where id = $1', [U(8)])).xp, xpBefore + 30);
assert.equal((await one(db, "select count(*)::int n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task'", [U(8), taskId])).n, 1);
assert.equal((await one(db, "select count(*)::int n from score_ledger where user_id = $1 and room_id = $2 and reason = 'room_complete'", [U(8), sharedRoomId])).n, 1);
assert.equal((await one(db, 'select count(*)::int n from user_badges where user_id = $1', [U(8)])).n, badgesBefore, 'no duplicate badges');

// Completing as another learner (starting from path B) is also reflected on path A, once.
const xp9 = (await one(db, 'select xp from profiles where id = $1', [U(9)])).xp;
const res9 = await completeOnce(9);
assert.equal(res9.correct, true);
assert.equal((await mapFor('agriculture-level-1', 9)).rooms.find((r) => r.id === sharedRoomId).state, 'completed');
assert.equal((await mapFor('agri-eng-level-1', 9)).rooms.find((r) => r.id === sharedRoomId).state, 'completed');
assert.equal((await one(db, 'select xp from profiles where id = $1', [U(9)])).xp, xp9 + 30);
assert.equal((await one(db, "select count(*)::int n from score_ledger where user_id = $1 and task_id = $2 and reason = 'task'", [U(9), taskId])).n, 1);

// Unrelated fixture module progress stayed independent (u8 did not touch fixture rooms).
const fixtureA8 = await mapFor('fixture-path-a', 8);
assert.ok(fixtureA8.rooms.every((r) => r.state !== 'completed'), 'other path rooms remain untouched');

// Path maps also work for signed-out visitors and hide draft rooms.
assert.equal((await mapFor('agriculture-level-1')).rooms.length, 1);
assert.equal((await mapFor('agri-eng-level-1')).rooms.length, 1);

async function step(name, fn) {
  await fn();
  console.log(`ok   shared module: ${name}`);
}
console.log('ok   043/044 shared module: one record, linked second on both paths, shared progress/certificates, no duplicate rewards, RLS intact');
await closeDb(db);
