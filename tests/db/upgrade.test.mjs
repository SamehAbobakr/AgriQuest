// Behavioral test: boot the schema at the squashed 001..034 baseline, seed deterministic data, capture the
// outputs of the ORIGINAL functions, then apply migrations 035..042 IN PLACE and assert that:
//   * path_map / paths_overview / badge_status / _award_badges / leaderboard return identical results
//   * the leaderboard cache serves the same data, refreshes after the TTL, falls back safely and stays private
//   * re-running 035 + 036 is safe, new indexes exist, grants/RLS are as intended
//   * a write flow (join -> answer) still works end to end with the new functions
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createAppDb, closeDb, migrationFiles, MIGRATIONS_DIR, asAnon, asUser, asService } from './harness.mjs';
import { seedFixture, id, U, R, T, USER_IDS } from './fixture.mjs';

const NEW_MIGRATIONS = [
  '035_leaderboard_cache.sql', '036_query_optimization.sql', '037_unify_flag_pattern.sql',
  '038_mango_receiving_mission.sql', '039_persist_main_answer.sql', '040_trim_mango_task_body.sql',
  '041_mango_task_cleanup.sql', '042_juice_factory_tour.sql',
  '043_module_paths.sql', '044_computer_fundamentals_module.sql', '045_juice_factory_hero_cleanup.sql',
  '046_food_processing_conclusion.sql', '047_complete_conclusion_sentence.sql',
  '048_remove_factory_credit_from_task.sql',
];
const results = [];
let failures = 0;

async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures++;
    results.push({ name, ok: false, error: err.message });
    console.log(`  FAIL ${name}\n       ${String(err.message).split('\n').join('\n       ')}`);
  }
}

function canon(value) {
  return JSON.stringify(sortDeep(value));
}
// 043 adds upcoming_rooms to each listed module (for modules with draft rooms); existing fields must stay identical.
function stripUpcoming(v) {
  if (!v || !Array.isArray(v.modules)) return v;
  return { ...v, modules: v.modules.map(({ upcoming_rooms: _upcoming, ...m }) => m) };
}
function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortDeep(v[k]);
    return out;
  }
  return v;
}
const one = async (db, sql, params) => (await db.query(sql, params)).rows[0];

console.log('Booting database at the 001..034 baseline and seeding fixture...');
const pre = (await migrationFiles()).filter((f) => !NEW_MIGRATIONS.includes(f)
  && f !== '049_irrigation_water_sources.sql' && f !== '050_irrigation_card_challenge.sql'
  && f !== '051_irrigation_pumps_and_careers.sql' && f !== '052_food_processing_careers_cards.sql'
  && f !== '053_question_letter_counts_standard.sql' && f !== '054_single_answer_and_letter_limit.sql');
assert.equal(pre.length, 1, 'expected the single squashed 001..034 baseline file');
assert.match(pre[0], /^000_baseline_/, 'baseline file name');
const db = await createAppDb({ only: pre });
let newSql = {};
for (const f of NEW_MIGRATIONS) newSql[f] = await readFile(path.join(MIGRATIONS_DIR, f), 'utf8');

// ---------------------------------------------------------------------------------------------
// Seed fixture and capture ORIGINAL behaviour (migrations 001..034)
// ---------------------------------------------------------------------------------------------
await seedFixture(db);

// Snapshot preseeded badges so we can restore the exact state before calling the new _award_badges.
const initialUserBadges = (await db.query('select user_id, badge_id, awarded_at from user_badges order by user_id, badge_id')).rows;

const callRpc = async (fn, who) => (who === 'anon' ? asAnon(db, fn) : asUser(db, U(who), fn));
const pathSlugs = ['fixture-path-a', 'fixture-path-b', 'fixture-path-c', 'fixture-path-d', 'missing-path'];
const callers = ['anon', 1, 2, 3, 4, 5, 7, 8, 9];

const baseline = { pathMap: {}, overview: {}, badges: {}, leaderboard: {}, award: {} };

for (const who of callers) {
  for (const slug of pathSlugs) {
    const r = await callRpc(async () => one(db, 'select path_map($1) as v', [slug]), who);
    baseline.pathMap[`${who}:${slug}`] = r.v;
  }
  baseline.overview[who] = (await callRpc(async () => one(db, 'select paths_overview() as v'), who)).v;
  baseline.badges[who] = (await callRpc(async () => one(db, 'select badge_status() as v'), who)).v;
}
// badge_status(p_user) for another user (public profile view)
baseline.badges['u1-as-u2'] = (await asUser(db, U(1), async () => one(db, 'select badge_status($1) as v', [U(2)]))).v;
baseline.badges['anon-as-u2'] = (await asAnon(db, async () => one(db, 'select badge_status($1) as v', [U(2)]))).v;

const periods = ['weekly', 'monthly', 'overall'];
const limits = ['default', 1, 3, 5, 50, 0, -5, 200, null];
for (const who of callers) {
  for (const period of periods) {
    for (const lim of limits) {
      const r = lim === 'default'
        ? await callRpc(async () => one(db, 'select leaderboard($1) as v', [period]), who)
        : await callRpc(async () => one(db, 'select leaderboard($1, $2) as v', [period, lim]), who);
      baseline.leaderboard[`${who}:${period}:${lim}`] = r.v;
    }
  }
}
// bad period error message
baseline.badPeriod = await asAnon(db, async () => {
  try { await db.query("select leaderboard('yearly', 5)"); return 'no-error'; } catch (e) { return e.message; }
});

// _award_badges baseline (owner only), then reset user_badges to the initial snapshot after each call
for (const n of USER_IDS) {
  const ret = (await one(db, 'select _award_badges($1) as v', [U(n)])).v;
  const after = (await db.query('select badge_id from user_badges where user_id = $1 order by badge_id', [U(n)])).rows.map((r) => r.badge_id);
  // calling _award_badges a second time right away returns no new badges
  if (n === 3) baseline.awardSecondCall = (await one(db, 'select _award_badges($1) as v', [U(n)])).v;
  baseline.award[n] = { ret, after };
  await db.query('delete from user_badges where user_id = $1', [U(n)]);
  for (const row of initialUserBadges.filter((r) => r.user_id === U(n))) {
    await db.query('insert into user_badges(user_id, badge_id, awarded_at) values ($1,$2,$3)', [row.user_id, row.badge_id, row.awarded_at]);
  }
}

// ---------------------------------------------------------------------------------------------
// Apply the new migrations IN PLACE
// ---------------------------------------------------------------------------------------------
console.log('Applying 035..044 in place...');
for (const f of NEW_MIGRATIONS) await db.exec(newSql[f]);

console.log('\nEquivalence (pre-036 vs post-036, same data):');

await step('path_map identical (plus 043 upcoming_rooms field) for anon and all users (published, unavailable, unpublished, empty, missing)', async () => {
  for (const who of callers) {
    for (const slug of pathSlugs) {
      const r = await callRpc(async () => one(db, 'select path_map($1) as v', [slug]), who);
      assert.equal(canon(stripUpcoming(r.v)), canon(stripUpcoming(baseline.pathMap[`${who}:${slug}`])), `path_map mismatch for ${who}:${slug}`);
      for (const m of r.v?.modules || []) assert.equal(typeof m.upcoming_rooms, 'number', 'every module must expose upcoming_rooms');
    }
  }
});

await step('paths_overview identical for anon and all users (except the new shared module count on the two target paths)', async () => {
  const targetIds = new Set((await db.query(
    "select id from paths where slug in ('agriculture-level-1', 'agri-eng-level-1')",
  )).rows.map((r) => r.id));
  assert.equal(targetIds.size, 2, 'target fixture paths exist');
  for (const who of callers) {
    const r = await callRpc(async () => one(db, 'select paths_overview() as v'), who);
    const got = sortDeep(r.v);
    const want = sortDeep(baseline.overview[who]);
    // aggregate order of paths is unspecified; compare as a set keyed by path_id
    const byId = (arr) => Object.fromEntries(arr.map((x) => [x.path_id, x]));
    const gotById = byId(got); const wantById = byId(want);
    assert.deepEqual(Object.keys(gotById).sort(), Object.keys(wantById).sort(), `paths_overview path set mismatch for ${who}`);
    for (const id of Object.keys(wantById)) {
      const g = { ...gotById[id] }; const w = { ...wantById[id] };
      // 044 links the single shared module to both target paths, so only their published module count grows by 1.
      if (targetIds.has(id)) {
        assert.equal(g.modules_total, (w.modules_total || 0) + 1, `shared module count for ${who}:${id}`);
        g.modules_total = w.modules_total;
      }
      assert.equal(canon(g), canon(w), `paths_overview mismatch for ${who}:${id}`);
    }
  }
});

await step('badge_status identical for anon and all users (including p_user parameter)', async () => {
  for (const who of callers) {
    const r = await callRpc(async () => one(db, 'select badge_status() as v'), who);
    const sortBadges = (arr) => [...arr].sort((a, b) => a.slug.localeCompare(b.slug));
    assert.equal(canon(sortBadges(r.v)), canon(sortBadges(baseline.badges[who])), `badge_status mismatch for ${who}`);
    assert.ok(Array.isArray(r.v));
  }
  assert.equal(canon((await asUser(db, U(1), async () => one(db, 'select badge_status($1) as v', [U(2)]))).v), canon(baseline.badges['u1-as-u2']));
  assert.equal(canon((await asAnon(db, async () => one(db, 'select badge_status($1) as v', [U(2)]))).v), canon(baseline.badges['anon-as-u2']));
});

await step('_award_badges returns the same new badges and leaves the same earned-badge set', async () => {
  for (const n of USER_IDS) {
    const ret = (await one(db, 'select _award_badges($1) as v', [U(n)])).v;
    assert.equal(canon(ret), canon(baseline.award[n].ret), `new-badge list mismatch for user ${n}`);
    const after = (await db.query('select badge_id from user_badges where user_id = $1 order by badge_id', [U(n)])).rows.map((r) => r.badge_id);
    assert.deepEqual(after, baseline.award[n].after, `earned-badge set mismatch for user ${n}`);
  }
  const second = (await one(db, 'select _award_badges($1) as v', [U(3)])).v;
  assert.equal(canon(second), canon(baseline.awardSecondCall), 'second call should return no new badges');
  assert.deepEqual(second, []);
});

await step('leaderboard identical to the original for all periods, limits, callers (anon/me in and out of limit)', async () => {
  for (const who of callers) {
    for (const period of periods) {
      for (const lim of limits) {
        const r = lim === 'default'
          ? await callRpc(async () => one(db, 'select leaderboard($1) as v', [period]), who)
          : await callRpc(async () => one(db, 'select leaderboard($1, $2) as v', [period, lim]), who);
        assert.equal(canon(r.v), canon(baseline.leaderboard[`${who}:${period}:${lim}`]), `leaderboard mismatch ${who}:${period}:${lim}`);
      }
    }
  }
});

await step("invalid period still raises 'bad period'", async () => {
  const msg = await asAnon(db, async () => {
    try { await db.query("select leaderboard('yearly', 5)"); return 'no-error'; } catch (e) { return e.message; }
  });
  assert.equal(msg, baseline.badPeriod);
  assert.match(msg, /bad period/);
});

await step('p_limit clamping: 0/-5 -> 1 row, 200 -> <=100, default -> 50, null -> 1 (original GREATEST/LEAST semantics)', async () => {
  for (const period of periods) {
    const get = async (lim) => (await asAnon(db, async () => one(db, 'select leaderboard($1, $2) as v', [period, lim]))).v;
    assert.equal((await get(0)).rows.length, Math.min(1, (await get(50)).rows.length));
    assert.equal((await get(-5)).rows.length, (await get(0)).rows.length);
    assert.equal((await get(null)).rows.length, (await get(1)).rows.length);
    assert.equal((await get(200)).rows.length, (await get(50)).rows.length);
  }
});

console.log('\nCache correctness and lifecycle:');

await step('cache contains ranked rows for all three periods and is not directly readable by clients', async () => {
  for (const period of periods) {
    const n = (await one(db, 'select count(*)::int n from leaderboard_cache where period = $1', [period])).n;
    const want = baseline.leaderboard[`anon:${period}:50`].rows.length; // total ranked users is < 50 in fixture
    assert.equal(n, want, `cache row count for ${period}`);
    assert.equal((await one(db, 'select count(*)::int n from leaderboard_cache_meta where period = $1', [period])).n, 1);
  }
  for (const fn of [
    () => asAnon(db, () => db.query('select * from leaderboard_cache')),
    () => asUser(db, U(1), () => db.query('select * from leaderboard_cache')),
    () => asAnon(db, () => db.query('select * from leaderboard_cache_meta')),
    () => asUser(db, U(1), () => db.query("select refresh_leaderboard_cache()")),
    () => asAnon(db, () => db.query("select refresh_leaderboard_cache()")),
    () => asUser(db, U(1), () => db.query("select _leaderboard_live('weekly', 5)")),
    () => asAnon(db, () => db.query("select _leaderboard_live('weekly', 5)")),
  ]) {
    await assert.rejects(fn, /permission denied|denied/i);
  }
});

await step('refresh_leaderboard_cache is callable by service_role, idempotent and reports zero changes when idle', async () => {
  const first = (await asService(db, async () => one(db, 'select refresh_leaderboard_cache() as v'))).v;
  assert.equal(first.refreshed, true);
  assert.equal(first.changed, 0, 'second refresh with unchanged data must not write any cache rows');
  assert.ok(first.rows >= 3);
});

await step('within TTL a new score does NOT immediately hit the cache (stale snapshot served), then refresh picks it up', async () => {
  // New score for u7 (+500) -> makes u7 the overall leader. Also update season totals for weekly/monthly.
  await db.query(
    `insert into score_ledger(user_id, room_id, reason, points, created_at) values ($1, null, 'adjust', 500, now())`,
    [U(7)],
  );
  const liveNow = (await one(db, "select _leaderboard_live('overall', 10) as v")).v;
  assert.equal(liveNow.rows[0].user_id, U(7), 'live calculation should see the new score');
  const cached = (await asAnon(db, async () => one(db, "select leaderboard('overall', 10) as v"))).v;
  assert.equal(cached.rows[0].user_id, liveNow.rows[1].user_id, 'cached response should still be the previous snapshot within TTL');
  assert.ok(!cached.rows.some((r) => r.user_id === U(7)));

  // Expire the TTL and call again -> refreshes and matches live.
  await db.query("update leaderboard_cache_meta set refreshed_at = now() - interval '31 seconds'");
  for (const period of periods) {
    const viaRpc = (await asAnon(db, async () => one(db, 'select leaderboard($1, 10) as v', [period]))).v;
    const live = (await one(db, 'select _leaderboard_live($1, 10) as v', [period])).v;
    assert.equal(canon(viaRpc), canon(live), `after TTL refresh ${period} must equal live`);
  }
  // all three meta rows were refreshed together
  const stale = (await one(db, "select count(*)::int n from leaderboard_cache_meta where refreshed_at < now() - interval '30 seconds'")).n;
  assert.equal(stale, 0, 'all periods should be refreshed together');
});

await step('me row is present for a ranked user outside the requested limit and matches the live calculation', async () => {
  // u7 is now #1; ask for limit 1 as u1 (ranked low) -> rows has 1 entry, me has u1's full row.
  const r = (await asUser(db, U(1), async () => one(db, "select leaderboard('overall', 1) as v"))).v;
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].user_id, U(7));
  const live = (await one(db, "select _leaderboard_live('overall', 1) as v")).v;
  assert.equal(canon(r), canon(live));
  assert.equal(r.me.user_id, U(1));
  for (const k of ['user_id', 'rnk', 'pts', 'chg', 'username', 'avatar_url', 'level', 'rooms']) assert.ok(k in r.me, `me.${k}`);
});

await step('tie-break ordering: score desc, then last_at, then user_id; non-positive sums excluded', async () => {
  const overall = (await asAnon(db, async () => one(db, "select leaderboard('overall', 100) as v"))).v.rows;
  const pos = (uid) => overall.findIndex((r) => r.user_id === uid);
  assert.ok(pos(U(1)) < pos(U(5)), 'u1 and u5 tie on 70 pts; ascending last_at puts the earlier achiever (u1) first');
  assert.ok(pos(U(8)) < pos(U(9)), 'u8 and u9 tie on 50 pts and last_at; lower user_id ranks first');
  assert.ok(!overall.some((r) => r.user_id === U(6)), 'zero-sum user must be excluded');
  assert.ok(pos(U(7)) === 0, 'u7 leads overall with 500');
  // row numbers are dense 1..n
  assert.deepEqual(overall.map((r) => r.rnk), overall.map((_, i) => i + 1));
});

await step('deleting scores removes the user from the cache on the next refresh', async () => {
  await db.query("delete from score_ledger where user_id = $1", [U(7)]);
  await db.query("update leaderboard_cache_meta set refreshed_at = now() - interval '31 seconds'");
  for (const period of periods) {
    const viaRpc = (await asAnon(db, async () => one(db, 'select leaderboard($1, 10) as v', [period]))).v;
    const live = (await one(db, 'select _leaderboard_live($1, 10) as v', [period])).v;
    assert.equal(canon(viaRpc), canon(live), `after deletion ${period} must equal live`);
  }
  const exists = (await one(db, 'select count(*)::int n from leaderboard_cache where user_id = $1', [U(7)])).n;
  assert.equal(exists, 0);
});

await step('fallback: an empty cache meta returns the live result and repopulates the cache', async () => {
  await db.query('delete from leaderboard_cache_meta');
  for (const period of periods) {
    const viaRpc = (await asAnon(db, async () => one(db, 'select leaderboard($1, 10) as v', [period]))).v;
    const live = (await one(db, 'select _leaderboard_live($1, 10) as v', [period])).v;
    assert.equal(canon(viaRpc), canon(live));
  }
  const meta = (await one(db, 'select count(*)::int n from leaderboard_cache_meta')).n;
  assert.equal(meta, 3, 'fallback should trigger a refresh that fills the meta rows');
});

await step('rank changes between 24h-ago and now are reflected in chg (weekly/monthly/overall vs live)', async () => {
  // Make u4 overtake everyone with a fresh score, and give u2 a new score too.
  await db.query(
    `insert into score_ledger(user_id, room_id, reason, points, created_at) values ($1, null, 'adjust', 900, now()), ($2, null, 'adjust', 300, now())`,
    [U(4), U(2)],
  );
  await db.query("update leaderboard_cache_meta set refreshed_at = now() - interval '31 seconds'");
  for (const period of periods) {
    const viaRpc = (await asUser(db, U(6), async () => one(db, 'select leaderboard($1, 10) as v', [period]))).v;
    const live = (await one(db, 'select _leaderboard_live($1, 10) as v', [period])).v;
    assert.equal(canon(viaRpc), canon(live), `chg/ranking mismatch for ${period}`);
  }
});

console.log('\nSchema / grants / idempotency:');

await step('new indexes exist', async () => {
  const want = [
    'rooms_path_position_idx', 'tasks_room_position_idx', 'task_completions_task_idx', 'room_joins_room_idx',
    'saved_rooms_room_idx', 'room_prereqs_requires_idx', 'question_completions_question_idx', 'user_badges_badge_idx',
    'score_ledger_created_user_points_idx', 'leaderboard_cache_period_rank_idx',
  ];
  const rows = (await db.query("select indexname from pg_indexes where schemaname = 'public'")).rows.map((r) => r.indexname);
  for (const name of want) assert.ok(rows.includes(name), `missing index ${name}`);
});

await step('grants: public RPCs executable by clients, internals and cache tables not', async () => {
  const check = async (sig, role, want) => {
    const row = await one(db, `select has_function_privilege($1, $2, 'execute') as ok`, [role, sig]);
    assert.equal(row.ok, want, `${role} execute ${sig} should be ${want}`);
  };
  const publicRead = ['leaderboard(text, integer)', 'path_map(text)', 'paths_overview()', 'badge_status(uuid)', 'room_status(uuid)'];
  const authedOnly = ['join_room(uuid)', 'submit_answer(uuid, text)', 'set_timezone(text)', 'my_answers(uuid)', 'recheck_badges()'];
  const internal = ['refresh_leaderboard_cache()', '_leaderboard_live(text, integer)', '_award_badges(uuid)', '_missing_prereqs(uuid, uuid)', '_badge_value(uuid, text)', '_record(uuid, tasks, boolean)'];
  for (const sig of [...publicRead, ...authedOnly, ...internal]) await check(sig, 'authenticated', !internal.includes(sig));
  for (const sig of publicRead) await check(sig, 'anon', true);
  for (const sig of [...authedOnly, ...internal]) await check(sig, 'anon', false);
  await check('refresh_leaderboard_cache()', 'service_role', true);
  for (const t of ['leaderboard_cache', 'leaderboard_cache_meta']) {
    const rls = (await one(db, `select relrowsecurity from pg_class where relname = $1`, [t])).relrowsecurity;
    assert.equal(rls, true, `${t} RLS must be enabled`);
    const policies = (await one(db, 'select count(*)::int n from pg_policies where schemaname = $1 and tablename = $2', ['public', t])).n;
    assert.equal(policies, 0, `${t} must have no policies`);
    const priv = (await one(db, `select has_table_privilege('anon', $1, 'select') as a, has_table_privilege('authenticated', $1, 'select') as b`, [t]));
    assert.equal(priv.a, false);
    assert.equal(priv.b, false);
  }
});

await step('re-applying 035 + 036 is safe and keeps cached data consistent', async () => {
  await db.exec(newSql['035_leaderboard_cache.sql']);
  await db.exec(newSql['036_query_optimization.sql']);
  // Restore the latest (043/044) path-aware functions after the deliberate 036 re-run.
  await db.exec(newSql['043_module_paths.sql']);
  await db.exec(newSql['044_computer_fundamentals_module.sql']);
  for (const period of periods) {
    const viaRpc = (await asAnon(db, async () => one(db, 'select leaderboard($1, 10) as v', [period]))).v;
    const live = (await one(db, 'select _leaderboard_live($1, 10) as v', [period])).v;
    assert.equal(canon(viaRpc), canon(live));
  }
});

await step('end-to-end write flow still works with new functions: join -> submit_answer -> badge -> leaderboard', async () => {
  const u10 = id('a', 10);
  await db.query(
    `insert into auth.users(id, email, raw_user_meta_data) values ($1, 'new@example.test', $2::jsonb)`,
    [u10, JSON.stringify({ username: 'newbie', full_name: 'New Learner' })],
  );
  await asUser(db, u10, async () => {
    await db.query('select join_room($1)', [R(1)]);
    const joined = (await db.query(
      `select b.slug from user_badges ub join badges b on b.id = ub.badge_id where ub.user_id = $1 order by b.slug`, [u10],
    )).rows.map((r) => r.slug);
    assert.ok(joined.includes('first-join'), 'first-join badge should be awarded when the room is joined');
    const res = (await one(db, 'select submit_answer($1, $2) as v', [T(1), 'answer1'])).v;
    assert.equal(res.correct, true);
    assert.equal(res.points, 10);
    assert.ok(Array.isArray(res.new_badges));
    assert.ok(res.new_badges.some((b) => b.slug === 'fixture-task-badge'), 'task badge with condition_key should be awarded on completion');
    // submitting the same answer again must not award points twice
    const again = (await one(db, 'select submit_answer($1, $2) as v', [T(1), 'answer1'])).v;
    assert.equal(again.points, 0);
  });
  // expire cache and verify the new score appears exactly once
  await db.query("update leaderboard_cache_meta set refreshed_at = now() - interval '31 seconds'");
  const board = (await asUser(db, u10, async () => one(db, "select leaderboard('overall', 100) as v"))).v;
  const me = board.rows.filter((r) => r.user_id === u10);
  assert.equal(me.length, 1);
  assert.equal(me[0].pts, 10);
  assert.equal(me[0].rooms, 1);
  assert.equal(canon(board.me), canon(me[0]));
  const live = (await one(db, "select _leaderboard_live('overall', 100) as v")).v;
  assert.equal(canon(board), canon(live));
  // cache tables still private
  await assert.rejects(() => asUser(db, u10, () => db.query('select * from leaderboard_cache')), /permission denied|denied/i);
});

await closeDb(db);

console.log(`\n${results.length - failures}/${results.length} checks passed.`);
if (failures) process.exit(1);
