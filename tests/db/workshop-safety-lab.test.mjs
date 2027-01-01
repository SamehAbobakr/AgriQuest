import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '070_workshop_technology.sql' && f !== '072_workshop_safety_lab.sql'
    && f !== '077_internet_task5_explore_network.sql' && f !== '079_tractor_workshop_room.sql'
    && !f.startsWith('067_') && !f.startsWith('069_')
);
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);
  const sql70 = await readFile(path.join(MIGRATIONS_DIR, '070_workshop_technology.sql'), 'utf8');
  const sql72 = await readFile(path.join(MIGRATIONS_DIR, '072_workshop_safety_lab.sql'), 'utf8');

  await db.exec(sql70);
  const room = (await db.query("select id, title, description from rooms where slug='agri-eng-workshop-safety'")).rows[0];
  const before = (
    await db.query('select position, title, body, kind, points from tasks where room_id=$1 and position<=4 order by position', [room.id])
  ).rows;

  // Apply 072 twice to confirm idempotency
  await db.exec(sql72);
  await db.exec(sql72);

  // Room metadata and tasks 1..4 MUST remain completely untouched
  const roomAfter = (await db.query("select id, title, description from rooms where slug='agri-eng-workshop-safety'")).rows[0];
  assert.deepEqual(roomAfter, room);
  const after = (
    await db.query('select position, title, body, kind, points from tasks where room_id=$1 and position<=4 order by position', [room.id])
  ).rows;
  assert.deepEqual(after, before);

  // Task 5 upgraded cleanly
  const t5 = (
    await db.query('select id, title, points, lab_type, lab_config from tasks where room_id=$1 and position=5', [room.id])
  ).rows[0];
  assert.equal(t5.title, 'اكتشف مخاطر الورشة');
  assert.equal(t5.points, 50);
  assert.equal(t5.lab_type, 'workshop_safety');
  assert.equal(t5.lab_config.scenes.length, 4);
  assert.equal(t5.lab_config.prompts.length, 4);
  assert.equal(t5.lab_config.ppe.length, 5);
  assert.equal(t5.lab_config.emergency.length, 4);

  const good = {
    inspect: {
      moving: { scene: 'mechanical', x: 42, y: 46 },
      wires: { scene: 'electrical', x: 65, y: 58 },
      sparks: { scene: 'sparks', x: 58, y: 45 },
      eyes: { scene: 'ppe', x: 71, y: 29 },
    },
    ppe: {
      eye_metal: 'safety_glasses',
      rotating_gloves: 'pull_in',
      noise_ppe: 'ear_prot',
      head_ppe: 'helmet',
      hot_surfaces: 'burns',
    },
    emergency: {
      shock: 'cut_power',
      spark_flammable: 'stop_report',
      elec_fire: 'use_water',
      resume_work: 'verify_safe',
    },
  };

  const check = (uid, response) =>
    asUser(db, uid, async () => {
      await db.query('select join_room($1)', [room.id]);
      return (await db.query('select submit_lab($1,$2::jsonb) as v', [t5.id, JSON.stringify(response)])).rows[0].v;
    });

  // Reject empty response + verify detailed per-item feedback
  const empty = await check(U(1), {});
  assert.equal(empty.correct, false);
  assert.equal(empty.details.stage_ok.inspect, false);
  assert.equal(empty.details.stage_ok.ppe, false);
  assert.equal(empty.details.stage_ok.emergency, false);
  assert.equal(empty.details.inspect.moving.reason, 'missing');
  assert.equal(empty.details.ppe.eye_metal.reason, 'missing');

  // Per-stage instant check: inspect (wrong_scene + off_target + ok)
  const stInspect = await check(U(2), {
    check_stage: 'inspect',
    inspect: {
      moving: { scene: 'mechanical', x: 42, y: 46 },
      wires: { scene: 'sparks', x: 65, y: 58 },
      sparks: { scene: 'sparks', x: 10, y: 10 },
      eyes: { scene: 'ppe', x: 71, y: 29 },
    },
  });
  assert.equal(stInspect.stage, 'inspect');
  assert.equal(stInspect.stage_ok, false);
  assert.equal(stInspect.items.moving.ok, true);
  assert.equal(stInspect.items.wires.reason, 'wrong_scene');
  assert.equal(stInspect.items.sparks.reason, 'off_target');
  assert.equal(stInspect.items.eyes.ok, true);
  // Per-stage check must NOT leak secret box coordinates or record task completion
  assert.equal(stInspect.items.moving.x, undefined);
  assert.equal(stInspect.flag, undefined);

  // Per-stage instant check: ppe (one wrong, rest right)
  const stPpe = await check(U(2), {
    check_stage: 'ppe',
    ppe: { ...good.ppe, rotating_gloves: 'color' },
  });
  assert.equal(stPpe.stage, 'ppe');
  assert.equal(stPpe.stage_ok, false);
  assert.equal(stPpe.items.eye_metal.ok, true);
  assert.equal(stPpe.items.rotating_gloves.ok, false);
  assert.equal(stPpe.items.rotating_gloves.reason, 'wrong');

  // Per-stage instant check: emergency (all right)
  const stEmg = await check(U(2), {
    check_stage: 'emergency',
    emergency: good.emergency,
  });
  assert.equal(stEmg.stage, 'emergency');
  assert.equal(stEmg.stage_ok, true);
  assert.equal(stEmg.items.shock.ok, true);

  // Final verification with wrong scene & wrong PPE reports exact failing stages & items
  const wrongScene = await check(U(3), {
    ...good,
    inspect: { ...good.inspect, eyes: { scene: 'sparks', x: 71, y: 29 } },
    ppe: { ...good.ppe, rotating_gloves: 'color' },
  });
  assert.equal(wrongScene.correct, false);
  assert.equal(wrongScene.details.stage_ok.inspect, false);
  assert.equal(wrongScene.details.stage_ok.ppe, false);
  assert.equal(wrongScene.details.stage_ok.emergency, true);
  assert.equal(wrongScene.details.inspect.eyes.reason, 'wrong_scene');
  assert.equal(wrongScene.details.ppe.rotating_gloves.reason, 'wrong');

  // Reject out-of-bounds hotspot coordinate (clicking hard hat instead of glasses)
  const offTarget = await check(U(4), { ...good, inspect: { ...good.inspect, eyes: { scene: 'ppe', x: 30, y: 25 } } });
  assert.equal(offTarget.correct, false);
  assert.equal(offTarget.details.inspect.eyes.reason, 'off_target');

  // Reject wrong emergency answer
  const badEmg = await check(U(5), { ...good, emergency: { ...good.emergency, elec_fire: 'evacuate' } });
  assert.equal(badEmg.correct, false);
  assert.equal(badEmg.details.emergency.elec_fire.ok, false);

  // Accept complete valid solution
  const ok = await check(U(6), good);
  assert.equal(ok.correct, true);
  assert.equal(ok.flag, 'QLX{WORKSHOP_SAFETY_INSPECTOR}');
  assert.ok(ok.explanation && ok.explanation.length > 10);

  // Anon cannot submit
  let blocked = false;
  try {
    await asAnon(db, () => db.query('select submit_lab($1,$2::jsonb)', [t5.id, JSON.stringify(good)]));
  } catch (err) {
    blocked = err.code === '42501';
  }
  assert.ok(blocked);

  console.log('ok 072: workshop_safety per-stage check, pinpoint error feedback, final check, tasks 1-4 preserved');
} finally {
  await closeDb(db);
}
