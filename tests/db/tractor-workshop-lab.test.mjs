// 079: «أول يوم في ورشة صيانة الجرارات» — standalone room, two no-flag lab tasks,
// per-stage checks (no recording / no answer leak), final details feedback, anon blocked.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '079_tractor_workshop_room.sql' && !f.startsWith('067_') && !f.startsWith('069_')
);
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);

  // Snapshot existing rooms/tasks to verify the migration leaves them untouched.
  const roomsBefore = (await db.query('select id, path_id, module_id, slug, title, published, access_status from rooms order by id')).rows;
  const tasksBefore = (await db.query('select id, room_id, position, title, kind, points, lab_type from tasks order by id')).rows;

  const sql79 = await readFile(path.join(MIGRATIONS_DIR, '079_tractor_workshop_room.sql'), 'utf8');
  await db.exec(sql79);
  await db.exec(sql79); // idempotent
  // 079 is reapplied after the base migrations in this isolated test; run the later diacritics cleanup
  // migration too so the seed matches the production order (079 then 081).
  const sql81 = await readFile(path.join(MIGRATIONS_DIR, '081_remove_arabic_diacritics.sql'), 'utf8');
  await db.exec(sql81);

  const roomsAfter = (await db.query('select id, path_id, module_id, slug, title, published, access_status from rooms where id = any($1::uuid[]) order by id', [roomsBefore.map((r) => r.id)])).rows;
  assert.deepEqual(roomsAfter, roomsBefore, 'existing rooms must be untouched');
  const tasksAfter = (await db.query('select id, room_id, position, title, kind, points, lab_type from tasks where id = any($1::uuid[]) order by id', [tasksBefore.map((r) => r.id)])).rows;
  assert.deepEqual(tasksAfter, tasksBefore, 'existing tasks must be untouched');

  // Domain + standalone room
  const domain = (await db.query("select id, name_ar from domains where slug='agricultural-engineering'")).rows[0];
  assert.ok(domain, 'agricultural-engineering domain exists');
  assert.equal(domain.name_ar, 'الهندسة الزراعية');

  const rooms = (await db.query("select * from rooms where slug='tractor-workshop-first-day'")).rows;
  assert.equal(rooms.length, 1, 'exactly one standalone room after applying twice');
  const room = rooms[0];
  assert.equal(room.title, 'أول يوم في ورشة صيانة الجرارات');
  assert.equal(room.domain_id, domain.id);
  assert.equal(room.path_id, null);
  assert.equal(room.module_id, null);
  assert.equal(room.published, true);
  assert.equal(room.access_status, 'open');
  assert.equal(room.completion_points, 20);
  assert.ok(room.cover_url && room.cover_url.length > 0);
  assert.ok(room.description.includes('AgriQuest'), 'company is AgriQuest');
  assert.ok(!room.description.includes('الوادي'), 'old company name removed');

  const tasks = (await db.query('select * from tasks where room_id=$1 order by position', [room.id])).rows;
  assert.equal(tasks.length, 2, 'exactly two tasks');
  const [t1, t2] = tasks;
  assert.equal(t1.title, 'تعرف على محرك الجرار');
  assert.equal(t1.position, 1);
  assert.equal(t1.kind, 'lab');
  assert.equal(t1.points, 20);
  assert.equal(t1.main_answer, true);
  assert.equal(t1.lab_type, 'tractor_workshop');
  assert.equal(t1.lab_config.mode, 'engine_intro');
  assert.equal(t1.lab_config.flag, true);
  assert.equal(t1.lab_config.supervisor.role, 'قسم صيانة وإصلاح الجرارات — AgriQuest');
  assert.equal(t1.lab_config.components.length, 8);
  assert.equal(t1.lab_config.explorer_images.length, 3);
  assert.equal(t1.lab_config.matching_items.length, 8);
  assert.ok(t1.lab_config.components.every((c) => c.name_ar && c.name_en && c.explanation && c.image_url));
  assert.ok(!JSON.stringify(t1.lab_config).includes('"matching":{'));

  assert.equal(t2.title, 'بلاغ عطل — الجرار لا يعمل');
  assert.equal(t2.position, 2);
  assert.equal(t2.kind, 'lab');
  assert.equal(t2.points, 60);
  assert.equal(t2.main_answer, true);
  assert.equal(t2.lab_type, 'tractor_workshop');
  assert.equal(t2.lab_config.mode, 'breakdown_report');
  assert.equal(t2.lab_config.flag, true);
  assert.equal(t2.lab_config.supervisor.role, 'قسم صيانة وإصلاح الجرارات — AgriQuest');
  assert.equal(t2.lab_config.report.id, 'AQ-TR-001');
  assert.equal(t2.lab_config.report.complaint, 'المحرك لا يبدأ التشغيل');
  assert.equal(t2.lab_config.scene.spots.length, 3);
  assert.equal(Object.keys(t2.lab_config.inspect_items).length, 3);
  assert.equal(t2.lab_config.repair.distractors.length, 2);
  assert.ok(t2.lab_config.supervisor.greeting.includes('جرار زراعي لا يعمل'));
  assert.ok(t2.lab_config.closing.supervisor_message.includes('اختبار النظام بعد الصيانة'));
  assert.ok(t2.lab_config.repair.safety_note.includes('بيئة تدريبية'));

  const key1 = (await db.query('select answer, lab_key from task_answers where task_id=$1', [t1.id])).rows[0];
  const key2 = (await db.query('select answer, lab_key from task_answers where task_id=$1', [t2.id])).rows[0];
  assert.equal(key1.answer, 'QLX{ENGINE_EXPLORER}', 'task 1 flag answer');
  assert.equal(key2.answer, 'QLX{TRACTOR_TROUBLESHOOTER}', 'task 2 flag answer');
  assert.equal(key1.lab_key.mode, 'engine_intro');
  assert.equal(key1.lab_key.explored.length, 8);
  assert.deepEqual(key1.lab_key.matching, {
    m1: 'oil_filter', m2: 'cylinder_head', m3: 'air_filter', m4: 'engine_block',
    m5: 'radiator', m6: 'fuel_injector', m7: 'crankshaft', m8: 'piston',
  });
  assert.equal(key2.lab_key.mode, 'breakdown_report');
  assert.deepEqual(key2.lab_key.inspect, ['battery', 'air_filter', 'fuel_filter']);
  assert.deepEqual(key2.lab_key.diagnosis, { cause: 'fuel_filter', reason: 'clogged' });
  assert.deepEqual(key2.lab_key.repair, { removed: 'old_fuel_filter', installed: 'new_fuel_filter' });

  // Never leak the answer key / matching solution through lab_config
  assert.equal(t1.lab_config.matching_solution, undefined);
  assert.equal(t1.lab_config.matching, undefined);
  assert.equal(t2.lab_config.diagnosis.answer, undefined);
  assert.equal(t2.lab_config.repair.answer, undefined);
  assert.ok(!('lab_key' in t1.lab_config) && !('lab_key' in t2.lab_config));
  assert.ok(t1.lab_config.matching_items.every((it) => Object.keys(it).sort().join(',') === 'alt,id,image_url'));

  const submit = (uid, taskId, response) =>
    asUser(db, uid, async () => {
      await db.query('select join_room($1)', [room.id]);
      return (await db.query('select submit_lab($1,$2::jsonb) as v', [taskId, JSON.stringify(response)])).rows[0].v;
    });
  const answer = (uid, taskId, value) =>
    asUser(db, uid, async () => {
      await db.query('select join_room($1)', [room.id]);
      return (await db.query('select submit_answer($1,$2) as v', [taskId, value])).rows[0].v;
    });

  /* ---------------- Task 1: engine_intro ---------------- */

  // explore stage: empty → missing; nothing recorded
  const exEmpty = await submit(U(1), t1.id, { check_stage: 'explore', mode: 'engine_intro', explored: [] });
  assert.equal(exEmpty.stage, 'explore');
  assert.equal(exEmpty.stage_ok, false);
  assert.equal(exEmpty.items.engine_block.reason, 'missing');
  assert.equal(exEmpty.correct, undefined);
  assert.equal(exEmpty.flag, undefined);
  assert.equal(exEmpty.points, undefined);

  const allComps = key1.lab_key.explored;
  const exOk = await submit(U(1), t1.id, { check_stage: 'explore', mode: 'engine_intro', explored: allComps });
  assert.equal(exOk.stage_ok, true);
  assert.equal(Object.values(exOk.items).every((it) => it.ok), true);

  // matching stage: partial / wrong / correct; no answers in feedback
  const partialMatch = await submit(U(1), t1.id, { check_stage: 'matching', mode: 'engine_intro', matching: { m1: 'oil_filter' } });
  assert.equal(partialMatch.stage_ok, false);
  assert.equal(partialMatch.items.m1.ok, true);
  assert.equal(partialMatch.items.m2.reason, 'missing');
  assert.equal(partialMatch.items.m1.answer, undefined);
  assert.equal(partialMatch.items.m2.value, undefined);

  const goodMatch = key1.lab_key.matching;
  const wrongMatch = { ...goodMatch, m1: 'air_filter', m2: 'oil_filter' };
  const wrongRes = await submit(U(1), t1.id, { check_stage: 'matching', mode: 'engine_intro', matching: wrongMatch });
  assert.equal(wrongRes.stage_ok, false);
  assert.equal(wrongRes.items.m1.reason, 'wrong');
  assert.equal(wrongRes.items.m2.reason, 'wrong');
  assert.equal(wrongRes.items.m3.ok, true);
  assert.ok(!JSON.stringify(wrongRes).includes('cylinder_head') || wrongRes.items.m2.ok === false);
  assert.equal(wrongRes.items.m2.correct, undefined);

  const okMatch = await submit(U(1), t1.id, { check_stage: 'matching', mode: 'engine_intro', matching: goodMatch });
  assert.equal(okMatch.stage_ok, true);
  assert.equal(Object.values(okMatch.items).every((it) => it.ok), true);

  // invalid stage rejected
  let invalidStage = false;
  try {
    await submit(U(1), t1.id, { check_stage: 'safety' });
  } catch (err) {
    invalidStage = /invalid stage/.test(err.message);
  }
  assert.ok(invalidStage, 'invalid stage rejected for tractor_workshop');

  // final incomplete → details, no completion
  const incomplete1 = await submit(U(2), t1.id, { mode: 'engine_intro', explored: ['engine_block'], matching: { m1: 'oil_filter' } });
  assert.equal(incomplete1.correct, false);
  assert.equal(incomplete1.details.stage_ok.explore, false);
  assert.equal(incomplete1.details.stage_ok.matching, false);
  assert.equal(incomplete1.details.explore.piston.reason, 'missing');
  assert.equal(incomplete1.details.matching.m2.reason, 'missing');
  const comp1Before = (await db.query('select 1 from task_completions where task_id=$1', [t1.id])).rows.length;
  assert.equal(comp1Before, 0, 'stage checks and failed attempts never record completion');

  // Full success for U(4) reveals the task-1 flag only; completion happens via submit_answer.
  const ok1 = await submit(U(4), t1.id, { mode: 'engine_intro', explored: allComps, matching: goodMatch });
  assert.equal(ok1.correct, true);
  assert.equal(ok1.flag, key1.answer, 'correct lab reveals the task flag');
  assert.equal(ok1.flag, 'QLX{ENGINE_EXPLORER}');
  assert.equal(ok1.points, 0, 'flag lab awards no points before the flag is submitted');
  assert.equal(ok1.room_completed, false);
  assert.ok(ok1.explanation && ok1.explanation.includes('محرك الديزل'));
  assert.equal((await db.query('select 1 from task_completions where user_id=$1 and task_id=$2', [U(4), t1.id])).rows.length, 0, 'task not completed before submit_answer');
  assert.equal((await db.query('select 1 from score_ledger where user_id=$1 and room_id=$2', [U(4), room.id])).rows.length, 0);

  const wrongFlag1 = await answer(U(4), t1.id, 'QLX{WRONG_FLAG}');
  assert.equal(wrongFlag1.correct, false, 'wrong flag rejected');
  const acc1 = await answer(U(4), t1.id, ok1.flag);
  assert.equal(acc1.correct, true, 'revealed flag accepted as task answer');
  assert.equal(acc1.points, 20, 'task 1 points awarded after flag submission');
  assert.equal((await db.query('select 1 from task_completions where user_id=$1 and task_id=$2', [U(4), t1.id])).rows.length, 1);

  /* ---------------- Task 2: breakdown_report ---------------- */

  // inspect stage: missing & complete
  const insPartial = await submit(U(1), t2.id, { check_stage: 'inspect', mode: 'breakdown_report', inspected: ['battery'] });
  assert.equal(insPartial.stage_ok, false);
  assert.equal(insPartial.items.battery.ok, true);
  assert.equal(insPartial.items.air_filter.reason, 'missing');
  assert.equal(insPartial.items.fuel_filter.reason, 'missing');
  const insOk = await submit(U(1), t2.id, { check_stage: 'inspect', mode: 'breakdown_report', inspected: ['battery', 'fuel_filter', 'air_filter'] });
  assert.equal(insOk.stage_ok, true);

  // diagnosis stage: wrong cause/reason then correct
  const digWrong = await submit(U(1), t2.id, { check_stage: 'diagnosis', mode: 'breakdown_report', diagnosis: { cause: 'battery', reason: 'weak_battery' } });
  assert.equal(digWrong.stage_ok, false);
  assert.equal(digWrong.items.cause.reason, 'wrong');
  assert.equal(digWrong.items.reason.reason, 'wrong');
  const digMissing = await submit(U(1), t2.id, { check_stage: 'diagnosis', mode: 'breakdown_report', diagnosis: {} });
  assert.equal(digMissing.items.cause.reason, 'missing');
  const digOk = await submit(U(1), t2.id, { check_stage: 'diagnosis', mode: 'breakdown_report', diagnosis: { cause: 'fuel_filter', reason: 'clogged' } });
  assert.equal(digOk.stage_ok, true);
  assert.equal(Object.values(digOk.items).every((it) => it.ok), true);

  // repair stage: old not removed, wrong spare, then correct
  const repNoRemove = await submit(U(1), t2.id, { check_stage: 'repair', mode: 'breakdown_report', repair: { removed: '', installed: 'new_fuel_filter' } });
  assert.equal(repNoRemove.stage_ok, false);
  assert.equal(repNoRemove.items.removed.reason, 'missing');
  assert.equal(repNoRemove.items.installed.ok, true);
  const repWrong = await submit(U(1), t2.id, { check_stage: 'repair', mode: 'breakdown_report', repair: { removed: 'old_fuel_filter', installed: 'air_filter_spare' } });
  assert.equal(repWrong.stage_ok, false);
  assert.equal(repWrong.items.installed.reason, 'wrong');
  assert.equal(repWrong.items.removed.ok, true);
  const repOk = await submit(U(1), t2.id, { check_stage: 'repair', mode: 'breakdown_report', repair: { removed: 'old_fuel_filter', installed: 'new_fuel_filter' } });
  assert.equal(repOk.stage_ok, true);

  // stage checks never complete task 2
  assert.equal((await db.query('select 1 from task_completions where task_id=$1', [t2.id])).rows.length, 0);

  const good2 = {
    mode: 'breakdown_report',
    inspected: ['battery', 'air_filter', 'fuel_filter'],
    diagnosis: { cause: 'fuel_filter', reason: 'clogged' },
    repair: { removed: 'old_fuel_filter', installed: 'new_fuel_filter' },
    safety_ack: true,
  };

  // safety acknowledgement missing → fails with safety stage false
  const noSafety = await submit(U(2), t2.id, { ...good2, safety_ack: false });
  assert.equal(noSafety.correct, false);
  assert.equal(noSafety.details.stage_ok.safety, false);
  assert.equal(noSafety.details.stage_ok.inspect, true);
  assert.equal(noSafety.details.stage_ok.diagnosis, true);
  assert.equal(noSafety.details.stage_ok.repair, true);

  // wrong diagnosis + wrong spare → details pinpoint each item
  const wrongFinal = await submit(U(2), t2.id, {
    ...good2,
    inspected: ['battery'],
    diagnosis: { cause: 'battery', reason: 'loose_terminal' },
    repair: { removed: 'old_fuel_filter', installed: 'oil_filter_spare' },
  });
  assert.equal(wrongFinal.correct, false);
  assert.equal(wrongFinal.details.stage_ok.inspect, false);
  assert.equal(wrongFinal.details.stage_ok.diagnosis, false);
  assert.equal(wrongFinal.details.stage_ok.repair, false);
  assert.equal(wrongFinal.details.inspect.fuel_filter.reason, 'missing');
  assert.equal(wrongFinal.details.diagnosis.cause.reason, 'wrong');
  assert.equal(wrongFinal.details.repair.installed.reason, 'wrong');
  assert.equal(wrongFinal.flag, undefined);
  assert.equal((await db.query('select 1 from task_completions where user_id=$1 and task_id=$2', [U(2), t2.id])).rows.length, 0);

  // empty payload → all missing
  const emptyAll = await submit(U(3), t2.id, {});
  assert.equal(emptyAll.correct, false);
  assert.equal(emptyAll.details.inspect.battery.reason, 'missing');
  assert.equal(emptyAll.details.diagnosis.cause.reason, 'missing');
  assert.equal(emptyAll.details.repair.installed.reason, 'missing');
  assert.equal(emptyAll.details.stage_ok.safety, false);

  // Full journey for U(4): task 1 done earlier; task 2 reveals its flag, then accepting it completes the room.
  const ok2 = await submit(U(4), t2.id, good2);
  assert.equal(ok2.correct, true);
  assert.equal(ok2.flag, key2.answer, 'correct lab reveals the task-2 flag');
  assert.equal(ok2.flag, 'QLX{TRACTOR_TROUBLESHOOTER}');
  assert.equal(ok2.points, 0);
  assert.equal(ok2.room_completed, false);
  assert.ok(ok2.explanation && ok2.explanation.includes('فلتر الوقود'));
  assert.equal((await db.query('select 1 from task_completions where user_id=$1 and task_id=$2', [U(4), t2.id])).rows.length, 0);

  const wrongFlag2 = await answer(U(4), t2.id, 'QLX{NOT_THE_FLAG}');
  assert.equal(wrongFlag2.correct, false, 'wrong task-2 flag rejected');
  const acc2 = await answer(U(4), t2.id, ok2.flag);
  assert.equal(acc2.correct, true, 'task-2 flag accepted');
  assert.equal(acc2.points, 60, 'task 2 points awarded after flag submission');
  assert.equal(acc2.room_completed, true, 'accepting the second flag completes the room');
  assert.equal((await db.query('select 1 from task_completions where user_id=$1 and task_id=$2', [U(4), t2.id])).rows.length, 1);

  const ledger = (await db.query("select reason, points from score_ledger where user_id=$1 and room_id=$2 order by id", [U(4), room.id])).rows;
  assert.ok(ledger.some((l) => l.reason === 'task' && l.points === 20), 'task 1 points recorded');
  assert.ok(ledger.some((l) => l.reason === 'task' && l.points === 60), 'task 2 points recorded');
  assert.ok(ledger.some((l) => l.reason === 'room_complete' && l.points === 20), 'room completion points recorded');
  const joined = (await db.query('select completed_at from room_joins where user_id=$1 and room_id=$2', [U(4), room.id])).rows[0];
  assert.ok(joined.completed_at, 'room join marked completed');

  // Re-submitting an already completed task must not duplicate points.
  const again = await submit(U(4), t2.id, good2);
  assert.equal(again.correct, true);
  assert.equal(again.points, 0, 'no duplicate points for an already completed task');
  const againFlag = await answer(U(4), t2.id, again.flag);
  assert.equal(againFlag.correct, true);
  assert.equal(againFlag.points, 0, 're-submitting the accepted flag awards nothing extra');
  assert.equal((await db.query('select 1 from score_ledger where user_id=$1 and room_id=$2', [U(4), room.id])).rows.length, 3);

  // Anon blocked
  let blocked = false;
  try {
    await asAnon(db, () => db.query('select submit_lab($1,$2::jsonb)', [t2.id, JSON.stringify(good2)]));
  } catch (err) {
    blocked = err.code === '42501';
  }
  assert.ok(blocked, 'anon cannot submit lab');

  console.log('ok 079: tractor_workshop standalone room (AgriQuest), 2 flag tasks, stage checks, details, flag acceptance, idempotency, existing content preserved');
} finally {
  await closeDb(db);
}
