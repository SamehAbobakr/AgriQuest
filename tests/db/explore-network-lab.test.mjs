import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '077_internet_task5_explore_network.sql' && f !== '079_tractor_workshop_room.sql'
    && !f.startsWith('067_') && !f.startsWith('069_')
);
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);

  const sql77 = await readFile(path.join(MIGRATIONS_DIR, '077_internet_task5_explore_network.sql'), 'utf8');

  // Fallback room: cf-internet-search exists in the fresh baseline. Apply twice for idempotency.
  await db.exec(sql77);
  await db.exec(sql77);
  const fallbackTask = (
    await db.query("select t.id, t.title from tasks t join rooms r on r.id=t.room_id where r.slug='cf-internet-search' and t.position=5")
  ).rows[0];
  assert.ok(fallbackTask, 'task 5 must be created in fallback cf-internet-search room');
  assert.equal(fallbackTask.title, 'اكتشف الشبكة (Explore the Network)');

  // Now emulate the live room: rename it to internet-and-networks (primary lookup) with tasks 1..4.
  const roomId = (await db.query("select id from rooms where slug='cf-internet-search'")).rows[0].id;
  await db.query("update rooms set slug='internet-and-networks', title='الإنترنت والشبكات', published=true, access_status='open' where id=$1", [roomId]);

  // Clear baseline tasks in this room (fallback task 5 + pre-seeded tasks 2/3) to mirror live tasks 1..4.
  const oldIds = (await db.query('select id from tasks where room_id=$1', [roomId])).rows.map((r) => r.id);
  await db.query('delete from task_answers where task_id = any($1::uuid[])', [oldIds]);
  await db.query('delete from tasks where room_id=$1', [roomId]);

  const legacy = [
    [1, 'ما هو الإنترنت؟', 'question', 10, 'الإنترنت شبكة عالمية'],
    [2, 'كيف تعمل مواقع الويب؟', 'question', 15, 'الويب صفحات مترابطة'],
    [3, 'المتصفحات ومحركات البحث', 'question', 15, 'المتصفح يعرض الصفحات'],
    [4, 'أساسيات الشبكات (Networks)', 'question', 15, 'الشبكة تربط الأجهزة'],
  ];
  for (const [pos, title, kind, points, answer] of legacy) {
    const t = (
      await db.query(
        `insert into tasks(room_id, position, title, body, hint, kind, points, main_answer)
         values ($1,$2,$3,$4,$5,$6,$7,false) returning id`,
        [roomId, pos, title, `شرح ${title}`, `تلميح ${title}`, kind, points]
      )
    ).rows[0];
    await db.query('insert into task_answers(task_id, answer) values ($1,$2)', [t.id, answer]);
  }
  const beforeTasks = (
    await db.query(
      'select position, title, body, hint, kind, points, main_answer, lab_type from tasks where room_id=$1 and position<=4 order by position',
      [roomId]
    )
  ).rows;
  assert.equal(beforeTasks.length, 4);

  await db.exec(sql77);
  await db.exec(sql77); // idempotent with primary room resolution

  // Tasks 1..4 must remain untouched
  const afterTasks = (
    await db.query(
      'select position, title, body, hint, kind, points, main_answer, lab_type from tasks where room_id=$1 and position<=4 order by position',
      [roomId]
    )
  ).rows;
  assert.deepEqual(afterTasks, beforeTasks);

  const t5 = (
    await db.query(
      'select id, title, body, hint, kind, points, main_answer, lab_type, lab_config from tasks where room_id=$1 and position=5',
      [roomId]
    )
  ).rows[0];
  assert.equal(t5.title, 'اكتشف الشبكة (Explore the Network)');
  assert.equal(t5.kind, 'lab');
  assert.equal(t5.points, 100);
  assert.equal(t5.main_answer, true);
  assert.equal(t5.lab_type, 'explore_network');
  assert.equal(t5.lab_config.flag, true);
  assert.equal(t5.lab_config.challenges.length, 4);
  assert.deepEqual(t5.lab_config.challenges.map((c) => c.points), [25, 25, 30, 20]);
  assert.equal(t5.lab_config.devices.length, 4);
  assert.equal(t5.lab_config.device_slots.length, 4);
  assert.equal(t5.lab_config.device_functions.length, 4);
  assert.equal(t5.lab_config.ip.computers.length, 3);
  assert.equal(t5.lab_config.ip.questions.length, 2);
  assert.equal(t5.lab_config.route.steps.length, 3);
  assert.equal(t5.lab_config.problem.options.length, 3);
  assert.equal(t5.lab_config.final_questions.length, 4);
  assert.ok(t5.body.includes('الحزم (Packets)'));
  assert.ok(t5.body.includes('عنوان IP'));
  assert.ok(!JSON.stringify(t5.lab_config).includes('NETWORK_EXPLORER'));

  const key = (await db.query('select answer, lab_key from task_answers where task_id=$1', [t5.id])).rows[0];
  assert.equal(key.answer, 'QLX{NETWORK_EXPLORER}');
  assert.deepEqual(key.lab_key.devices.slots, { slot1: 'router', slot2: 'computer', slot3: 'switch', slot4: 'printer' });
  assert.deepEqual(key.lab_key.route.order, ['file', 'send', 'receive']);
  assert.equal(key.lab_key.final.f4, 'routing');

  const good = {
    devices: {
      slots: { slot1: 'router', slot2: 'computer', slot3: 'switch', slot4: 'printer' },
      functions: { computer: 'fn_computer', router: 'fn_router', switch: 'fn_switch', printer: 'fn_printer' },
    },
    ip: { b_ip: 'ip11', c_device: 'c' },
    route: { order: ['file', 'send', 'receive'], packets: 'parts' },
    problem: { first_check: 'connection' },
    final: { f1: 'switch', f2: 'ip', f3: 'packets', f4: 'routing' },
  };

  const check = (uid, response) =>
    asUser(db, uid, async () => {
      await db.query('select join_room($1)', [roomId]);
      return (await db.query('select submit_lab($1,$2::jsonb) as v', [t5.id, JSON.stringify(response)])).rows[0].v;
    });

  // Per-stage check: empty devices -> all missing, no flag, no completion
  const emptyDevices = await check(U(1), { check_stage: 'devices', devices: { slots: {}, functions: {} } });
  assert.equal(emptyDevices.stage, 'devices');
  assert.equal(emptyDevices.stage_ok, false);
  assert.equal(emptyDevices.items.slot1.reason, 'missing');
  assert.equal(emptyDevices.items.router.reason, 'missing');
  assert.equal(emptyDevices.flag, undefined);
  assert.equal(emptyDevices.points, undefined);

  // Per-stage check: wrong slot + wrong function
  const wrongDevices = await check(U(1), {
    check_stage: 'devices',
    devices: {
      slots: { slot1: 'computer', slot2: 'router', slot3: 'switch', slot4: 'printer' },
      functions: { ...good.devices.functions, switch: 'fn_router' },
    },
  });
  assert.equal(wrongDevices.stage_ok, false);
  assert.equal(wrongDevices.items.slot1.ok, false);
  assert.equal(wrongDevices.items.slot1.reason, 'wrong');
  assert.equal(wrongDevices.items.slot2.reason, 'wrong');
  assert.equal(wrongDevices.items.slot3.ok, true);
  assert.equal(wrongDevices.items.slot4.ok, true);
  assert.equal(wrongDevices.items.switch.ok, false);
  assert.equal(wrongDevices.items.computer.ok, true);
  assert.equal(wrongDevices.items.slot1.answer, undefined);

  // Per-stage check: correct devices
  const okDevices = await check(U(1), { check_stage: 'devices', devices: good.devices });
  assert.equal(okDevices.stage_ok, true);
  assert.equal(Object.values(okDevices.items).every((it) => it.ok === true), true);

  // Per-stage check: IP (wrong then right)
  const badIp = await check(U(1), { check_stage: 'ip', ip: { b_ip: 'ip10', c_device: 'c' } });
  assert.equal(badIp.stage_ok, false);
  assert.equal(badIp.items.b_ip.reason, 'wrong');
  assert.equal(badIp.items.c_device.ok, true);
  const okIp = await check(U(1), { check_stage: 'ip', ip: good.ip });
  assert.equal(okIp.stage_ok, true);

  // Per-stage check: route (wrong order then right)
  const badRoute = await check(U(1), { check_stage: 'route', route: { order: ['receive', 'send', 'file'], packets: 'whole' } });
  assert.equal(badRoute.stage_ok, false);
  assert.equal(badRoute.items.order.reason, 'wrong_order');
  assert.equal(badRoute.items.packets.reason, 'wrong');
  const okRoute = await check(U(1), { check_stage: 'route', route: good.route });
  assert.equal(okRoute.stage_ok, true);

  // Per-stage check: problem (wrong then right, empty reasons)
  const badProblem = await check(U(1), { check_stage: 'problem', problem: { first_check: 'ink' } });
  assert.equal(badProblem.stage_ok, false);
  assert.equal(badProblem.items.first_check.reason, 'wrong');
  const okProblem = await check(U(1), { check_stage: 'problem', problem: good.problem });
  assert.equal(okProblem.stage_ok, true);

  // Invalid stage rejected (final cannot be checked independently)
  let invalidStage = false;
  try {
    await check(U(1), { check_stage: 'final', final: good.final });
  } catch (err) {
    invalidStage = /invalid stage/.test(err.message);
  }
  assert.ok(invalidStage, 'final is not a per-stage check target');

  // Per-stage checks must never record completion
  const completions = (await db.query('select 1 from task_completions where task_id=$1', [t5.id])).rows.length;
  assert.equal(completions, 0);

  // Final verification with wrong items -> details pinpoint each stage, no flag
  const wrongFinal = await check(U(2), {
    ...good,
    ip: { b_ip: 'ip12', c_device: 'c' },
    route: { order: ['file', 'receive', 'send'], packets: 'parts' },
    problem: { first_check: 'disk' },
    final: { ...good.final, f2: 'filename', f3: 'folders' },
  });
  assert.equal(wrongFinal.correct, false);
  assert.equal(wrongFinal.flag, undefined);
  assert.equal(wrongFinal.details.stage_ok.devices, true);
  assert.equal(wrongFinal.details.stage_ok.ip, false);
  assert.equal(wrongFinal.details.stage_ok.route, false);
  assert.equal(wrongFinal.details.stage_ok.problem, false);
  assert.equal(wrongFinal.details.stage_ok.final, false);
  assert.equal(wrongFinal.details.ip.b_ip.reason, 'wrong');
  assert.equal(wrongFinal.details.route.order.reason, 'wrong_order');
  assert.equal(wrongFinal.details.route.packets.ok, true);
  assert.equal(wrongFinal.details.problem.first_check.reason, 'wrong');
  assert.equal(wrongFinal.details.final.f2.reason, 'wrong');
  assert.equal(wrongFinal.details.final.f3.reason, 'wrong');
  assert.equal(wrongFinal.details.final.f1.ok, true);

  // Empty payload -> all missing
  const emptyAll = await check(U(3), {});
  assert.equal(emptyAll.correct, false);
  assert.equal(emptyAll.details.stage_ok.devices, false);
  assert.equal(emptyAll.details.stage_ok.final, false);
  assert.equal(emptyAll.details.devices.slot1.reason, 'missing');
  assert.equal(emptyAll.details.final.f4.reason, 'missing');

  // Complete valid solution -> flag + explanation
  const ok = await check(U(4), good);
  assert.equal(ok.correct, true);
  assert.equal(ok.flag, 'QLX{NETWORK_EXPLORER}');
  assert.equal(ok.points, 0);
  assert.ok(ok.explanation && ok.explanation.length > 10);

  // Anon cannot submit
  let blocked = false;
  try {
    await asAnon(db, () => db.query('select submit_lab($1,$2::jsonb)', [t5.id, JSON.stringify(good)]));
  } catch (err) {
    blocked = err.code === '42501';
  }
  assert.ok(blocked);

  console.log('ok 077: explore_network task5, per-stage checks, details feedback, idempotency, tasks 1-4 preserved');
} finally {
  await closeDb(db);
}
