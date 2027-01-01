import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter((f) => !f.startsWith('067_') && !f.startsWith('069_'));
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);
  // 073 already ran as part of migrationFiles(); run it a second time to verify idempotency.
  const sql73 = await readFile(path.join(MIGRATIONS_DIR, '073_flag_labs_require_submit.sql'), 'utf8');
  await db.exec(sql73);

  const room = (await db.query("select id from rooms where slug='agri-eng-workshop-safety'")).rows[0];
  const tFlag = (await db.query('select id, points from tasks where room_id=$1 and position=5', [room.id])).rows[0];

  // Add a synthetic non-flag lab to confirm non-flag labs still auto-complete on submit_lab
  const tNoFlag = (
    await db.query(
      `insert into tasks(room_id, position, title, body, kind, points, main_answer, lab_type, lab_config)
       values ($1, 6, 'مختبر حسابي', 'test', 'lab', 15, false, 'calc', '{"unit":"m"}'::jsonb)
       returning id`,
      [room.id]
    )
  ).rows[0];
  await db.query(`insert into task_answers(task_id, answer, lab_key) values ($1, null, '{"answer":10,"tolerance":0}'::jsonb)`, [tNoFlag.id]);

  const goodWs = {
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

  const flow = await asUser(db, U(1), async () => {
    await db.query('select join_room($1)', [room.id]);

    // 1) Solve flag lab -> reveals flag, does NOT auto-fill my_answers, does NOT complete task, 0 points yet
    const lab = (await db.query('select submit_lab($1,$2::jsonb) as v', [tFlag.id, JSON.stringify(goodWs)])).rows[0].v;
    const mineBefore = (await db.query('select my_answers($1) as v', [room.id])).rows[0].v;
    const compBefore = (await db.query('select count(*)::int as n from task_completions where user_id=$1 and task_id=$2', [U(1), tFlag.id])).rows[0].n;
    const passBefore = (await db.query('select count(*)::int as n from task_main_passes where user_id=$1 and task_id=$2', [U(1), tFlag.id])).rows[0].n;

    // 2) Wrong flag rejected
    const wrongFlag = (await db.query("select submit_answer($1,'QLX{WRONG}') as v", [tFlag.id])).rows[0].v;

    // 3) Copy & submit the revealed flag -> completes task, awards XP, persists in my_answers
    const okFlag = (await db.query('select submit_answer($1,$2) as v', [tFlag.id, lab.flag])).rows[0].v;
    const mineAfter = (await db.query('select my_answers($1) as v', [room.id])).rows[0].v;

    // 4) Non-flag lab still auto-completes immediately and awards points
    const calcRes = (await db.query(`select submit_lab($1,'{"value":"10"}'::jsonb) as v`, [tNoFlag.id])).rows[0].v;

    return { lab, mineBefore, compBefore, passBefore, wrongFlag, okFlag, mineAfter, calcRes };
  });

  assert.equal(flow.lab.correct, true);
  assert.equal(flow.lab.flag, 'QLX{WORKSHOP_SAFETY_INSPECTOR}');
  assert.equal(flow.lab.points, 0);
  assert.equal(flow.lab.room_completed, false);
  assert.equal(flow.mineBefore[tFlag.id], undefined, 'flag must NOT auto-fill in my_answers before submit_answer');
  assert.equal(flow.compBefore, 0, 'flag lab must NOT auto-complete before submit_answer');
  assert.equal(flow.passBefore, 0, 'flag lab must NOT insert task_main_passes before submit_answer');
  assert.equal(flow.wrongFlag.correct, false);
  assert.equal(flow.okFlag.correct, true);
  assert.equal(flow.okFlag.points, tFlag.points);
  assert.equal(flow.mineAfter[tFlag.id], 'QLX{WORKSHOP_SAFETY_INSPECTOR}');
  assert.equal(flow.calcRes.correct, true);
  assert.equal(flow.calcRes.points, 15, 'non-flag lab must still auto-award XP');

  console.log('ok 073: all flag labs require copying and submitting the flag; non-flag labs unchanged');
} finally {
  await closeDb(db);
}
