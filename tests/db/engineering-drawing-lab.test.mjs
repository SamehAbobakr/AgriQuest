// 086: «جهّز لوحتك الهندسية (Engineering Drawing Challenge)» — task 4 in engineering-drawing-tools,
// per-stage checks (no recording / no answer leak), geometry + tool validation, final details, flag submit.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, asUser, asAnon, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture, U } from './fixture.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '086_engineering_drawing_lab.sql'
    && !f.startsWith('067_') && !f.startsWith('069_')
    && !f.startsWith('084_') && !f.startsWith('085_')
);
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);

  // Mirror the live room (created in the admin UI): 3 question tasks, no lab yet.
  const room = (await db.query(
    `insert into rooms(slug, title, description, difficulty, est_minutes, completion_points, published, position, access_status)
     values ('engineering-drawing-tools', 'أدوات ومبادئ الرسم الهندسي', 'التعرف على أدوات الرسم الهندسي واستخداماتها ومبادئ إعداد لوحة الرسم.',
             'easy', 30, 20, true, 1, 'open') returning id`
  )).rows[0];
  const legacy = [
    [1, 'مقدمة', 'question', 5, 'ack'],
    [2, 'أدوات الرسم الهندسي', 'question', 20, 'text'],
    [3, 'أساسيات اللوحة الهندسية', 'question', 10, 'text2'],
  ];
  for (const [pos, title, kind, points, answer] of legacy) {
    const t = (await db.query(
      'insert into tasks(room_id, position, title, body, hint, kind, points, main_answer) values ($1,$2,$3,$4,$5,$6,$7,false) returning id',
      [room.id, pos, title, `شرح ${title}`, `تلميح ${title}`, kind, points]
    )).rows[0];
    await db.query('insert into task_answers(task_id, answer) values ($1,$2)', [t.id, answer]);
  }
  const before = (await db.query(
    'select position, title, body, hint, kind, points, main_answer, lab_type from tasks where room_id=$1 order by position',
    [room.id]
  )).rows;

  const sql86 = await readFile(path.join(MIGRATIONS_DIR, '086_engineering_drawing_lab.sql'), 'utf8');
  await db.exec(sql86);
  await db.exec(sql86); // idempotent

  const after = (await db.query(
    'select position, title, body, hint, kind, points, main_answer, lab_type from tasks where room_id=$1 and position<=3 order by position',
    [room.id]
  )).rows;
  assert.deepEqual(after, before, 'tasks 1-3 must remain untouched');

  const rows = (await db.query('select * from tasks where room_id=$1 and position=4', [room.id])).rows;
  assert.equal(rows.length, 1, 'exactly one task 4 after applying twice');
  const t4 = rows[0];
  assert.equal(t4.title, 'جهّز لوحتك الهندسية (Engineering Drawing Challenge)');
  assert.equal(t4.kind, 'lab');
  assert.equal(t4.points, 100);
  assert.equal(t4.main_answer, true);
  assert.equal(t4.lab_type, 'engineering_drawing');
  assert.equal(t4.lab_config.flag, true);
  assert.deepEqual(t4.lab_config.stages.map((s) => s.id), ['tools', 'lines', 'shapes', 'board']);
  assert.deepEqual(t4.lab_config.stages.map((s) => s.points), [20, 30, 30, 20]);
  assert.equal(t4.lab_config.tools.length, 5);
  assert.equal(t4.lab_config.tool_tasks.length, 5);
  assert.equal(t4.lab_config.line_tasks.length, 3);
  assert.equal(t4.lab_config.shape_tasks.length, 3);
  assert.equal(t4.lab_config.board.zones.length, 4);
  assert.equal(t4.lab_config.board.items.length, 4);
  assert.ok(t4.body.includes('اختيار الأدوات'));
  assert.ok(t4.body.includes('إنشاء الأشكال'));
  assert.ok(!JSON.stringify(t4.lab_config).includes('DRAWING_BOARD_READY'), 'flag must not leak into lab_config');

  const key = (await db.query('select answer, lab_key from task_answers where task_id=$1', [t4.id])).rows[0];
  assert.equal(key.answer, 'QLX{DRAWING_BOARD_READY}');
  assert.equal(key.lab_key.tools.u_line, 'ruler');
  assert.equal(key.lab_key.lines.vertical.tool, 'set_square');
  assert.equal(key.lab_key.shapes.circle.kind, 'circle');
  assert.equal(key.lab_key.board.shapes, 'shapes_zone');

  const good = {
    tools: { u_line: 'ruler', u_vertical: 'set_square', u_circle: 'compass', u_angle: 'protractor', u_fix: 'drawing_board' },
    lines: {
      horizontal: { tool: 'ruler', x1: 60, y1: 80, x2: 240, y2: 82 },
      vertical: { tool: 'set_square', x1: 400, y1: 40, x2: 405, y2: 200 },
      inclined: { tool: 'set_square', x1: 80, y1: 300, x2: 180, y2: 200 },
    },
    shapes: {
      square: { tool: 'ruler', x1: 260, y1: 40, x2: 340, y2: 120 },
      rectangle: { tool: 'ruler', x1: 260, y1: 160, x2: 400, y2: 220 },
      circle: { tool: 'compass', x1: 480, y1: 120, x2: 530, y2: 120 },
    },
    board: { title: 'title_zone', lines: 'lines_zone', shapes: 'shapes_zone', data: 'data_zone' },
  };

  const check = (uid, response) =>
    asUser(db, uid, async () => {
      await db.query('select join_room($1)', [room.id]);
      return (await db.query('select submit_lab($1,$2::jsonb) as v', [t4.id, JSON.stringify(response)])).rows[0].v;
    });

  // ---- per-stage: tools ----
  const emptyTools = await check(U(1), { check_stage: 'tools', tools: {} });
  assert.equal(emptyTools.stage, 'tools');
  assert.equal(emptyTools.stage_ok, false);
  assert.equal(emptyTools.items.u_line.reason, 'missing');
  assert.equal(emptyTools.flag, undefined);
  assert.equal(emptyTools.points, undefined);

  const wrongTools = await check(U(1), { check_stage: 'tools', tools: { ...good.tools, u_circle: 'ruler', u_angle: 'compass' } });
  assert.equal(wrongTools.stage_ok, false);
  assert.equal(wrongTools.items.u_circle.reason, 'wrong');
  assert.equal(wrongTools.items.u_angle.reason, 'wrong');
  assert.equal(wrongTools.items.u_line.ok, true);
  assert.equal(wrongTools.items.u_line.answer, undefined);

  const okTools = await check(U(1), { check_stage: 'tools', tools: good.tools });
  assert.equal(okTools.stage_ok, true);
  assert.equal(Object.values(okTools.items).every((it) => it.ok === true), true);

  // ---- per-stage: lines ----
  const badLines = await check(U(1), {
    check_stage: 'lines',
    lines: {
      horizontal: { tool: 'ruler', x1: 60, y1: 80, x2: 140, y2: 200 }, // diagonal, not horizontal
      vertical: { tool: 'ruler', x1: 400, y1: 40, x2: 405, y2: 200 }, // right geometry, wrong tool
      inclined: { tool: 'compass', x1: 80, y1: 300, x2: 90, y2: 310 }, // too short + wrong tool
    },
  });
  assert.equal(badLines.stage_ok, false);
  assert.equal(badLines.items.horizontal.reason, 'bad_geometry');
  assert.equal(badLines.items.horizontal.geometry, false);
  assert.equal(badLines.items.horizontal.tool, true);
  assert.equal(badLines.items.vertical.reason, 'bad_tool');
  assert.equal(badLines.items.vertical.geometry, true);
  assert.equal(badLines.items.vertical.tool, false);
  assert.equal(badLines.items.inclined.reason, 'bad_geometry_and_tool');

  const missingLine = await check(U(1), {
    check_stage: 'lines',
    lines: { horizontal: good.lines.horizontal, vertical: good.lines.vertical, inclined: { tool: 'set_square', x1: 10, y1: 10 } },
  });
  assert.equal(missingLine.stage_ok, false);
  assert.equal(missingLine.items.inclined.reason, 'missing');

  const okLines = await check(U(1), { check_stage: 'lines', lines: good.lines });
  assert.equal(okLines.stage_ok, true);

  // ---- per-stage: shapes ----
  const badShapes = await check(U(1), {
    check_stage: 'shapes',
    shapes: {
      square: { tool: 'ruler', x1: 260, y1: 40, x2: 340, y2: 90 }, // not square (80x50)
      rectangle: { tool: 'compass', x1: 260, y1: 160, x2: 330, y2: 230 }, // square-ish + wrong tool
      circle: { tool: 'ruler', x1: 480, y1: 120, x2: 530, y2: 120 }, // right radius, wrong tool
    },
  });
  assert.equal(badShapes.stage_ok, false);
  assert.equal(badShapes.items.square.reason, 'bad_geometry');
  assert.equal(badShapes.items.rectangle.reason, 'bad_geometry_and_tool');
  assert.equal(badShapes.items.circle.reason, 'bad_tool');
  assert.equal(badShapes.items.circle.geometry, true);

  const okShapes = await check(U(1), { check_stage: 'shapes', shapes: good.shapes });
  assert.equal(okShapes.stage_ok, true);

  // ---- per-stage: board ----
  const badBoard = await check(U(1), { check_stage: 'board', board: { ...good.board, data: 'title_zone' } });
  assert.equal(badBoard.stage_ok, false);
  assert.equal(badBoard.items.data.reason, 'wrong');
  assert.equal(badBoard.items.title.ok, true);
  const okBoard = await check(U(1), { check_stage: 'board', board: good.board });
  assert.equal(okBoard.stage_ok, true);

  // invalid stage rejected (final cannot be checked independently)
  let invalidStage = false;
  try {
    await check(U(1), { check_stage: 'final', board: good.board });
  } catch (err) {
    invalidStage = /invalid stage/.test(err.message);
  }
  assert.ok(invalidStage, 'final is not a per-stage check target');

  // per-stage checks never record completion
  const completions = (await db.query('select 1 from task_completions where task_id=$1', [t4.id])).rows.length;
  assert.equal(completions, 0);

  // ---- final verification ----
  const wrongFinal = await check(U(2), {
    ...good,
    lines: { ...good.lines, horizontal: { tool: 'ruler', x1: 60, y1: 80, x2: 140, y2: 200 } },
    shapes: { ...good.shapes, circle: { tool: 'ruler', x1: 480, y1: 120, x2: 530, y2: 120 } },
    board: { ...good.board, title: 'data_zone' },
  });
  assert.equal(wrongFinal.correct, false);
  assert.equal(wrongFinal.flag, undefined);
  assert.equal(wrongFinal.details.stage_ok.tools, true);
  assert.equal(wrongFinal.details.stage_ok.lines, false);
  assert.equal(wrongFinal.details.stage_ok.shapes, false);
  assert.equal(wrongFinal.details.stage_ok.board, false);
  assert.equal(wrongFinal.details.lines.horizontal.reason, 'bad_geometry');
  assert.equal(wrongFinal.details.shapes.circle.reason, 'bad_tool');
  assert.equal(wrongFinal.details.board.title.reason, 'wrong');

  // empty payload -> all missing
  const emptyAll = await check(U(3), {});
  assert.equal(emptyAll.correct, false);
  assert.equal(emptyAll.details.stage_ok.tools, false);
  assert.equal(emptyAll.details.stage_ok.lines, false);
  assert.equal(emptyAll.details.stage_ok.shapes, false);
  assert.equal(emptyAll.details.stage_ok.board, false);
  assert.equal(emptyAll.details.tools.u_line.reason, 'missing');
  assert.equal(emptyAll.details.lines.horizontal.reason, 'missing');
  assert.equal(emptyAll.details.shapes.square.reason, 'missing');
  assert.equal(emptyAll.details.board.title.reason, 'missing');

  // complete valid solution -> reveals flag, no completion/points yet
  const solved = await check(U(4), good);
  assert.equal(solved.correct, true);
  assert.equal(solved.flag, 'QLX{DRAWING_BOARD_READY}');
  assert.equal(solved.points, 0);
  assert.ok(solved.explanation && solved.explanation.length > 10);
  const mineBefore = await asUser(db, U(4), async () => (await db.query('select my_answers($1) as v', [room.id])).rows[0].v);
  assert.equal(mineBefore[t4.id], undefined, 'flag lab must not auto-fill answers');

  // copying the flag into the task answer completes it and awards the points
  const answer = await asUser(db, U(4), async () =>
    (await db.query('select submit_answer($1,$2) as v', [t4.id, solved.flag])).rows[0].v);
  assert.equal(answer.correct, true);
  assert.equal(answer.points, 100);
  const done = (await db.query('select 1 from task_completions where user_id=$1 and task_id=$2', [U(4), t4.id])).rows.length;
  assert.equal(done, 1);

  // anon cannot submit
  let blocked = false;
  try {
    await asAnon(db, () => db.query('select submit_lab($1,$2::jsonb)', [t4.id, JSON.stringify(good)]));
  } catch (err) {
    blocked = err.code === '42501';
  }
  assert.ok(blocked, 'anon cannot submit lab');

  console.log('ok 086: engineering_drawing task4, per-stage checks, geometry/tool validation, details, flag submit, idempotency, tasks 1-3 preserved');
} finally {
  await closeDb(db);
}
