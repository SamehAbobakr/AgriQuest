// 089: Arabic diacritics (tashkeel) are cleaned from all stored content and a system trigger
// keeps every future insert/update free of diacritics across public text/json columns.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';

const files = (await migrationFiles()).filter(
  (f) => f !== '089_no_arabic_diacritics.sql'
    && !f.startsWith('067_') && !f.startsWith('069_')
    && !f.startsWith('084_') && !f.startsWith('085_')
);
const db = await createAppDb({ only: files });
const sql = await readFile(path.join(MIGRATIONS_DIR, '089_no_arabic_diacritics.sql'), 'utf8');
const marked = '\u062a\u0639\u0644\u0651\u064a\u0645\u064a \u0645\u064f\u0639\u0644\u0651\u0645 \u0634\u064e\u062f\u0651\u0629';
const plain = '\u062a\u0639\u0644\u064a\u0645\u064a \u0645\u0639\u0644\u0645 \u0634\u062f\u0629';
const marked2 = '\u0645\u064f\u0645\u062a\u0651\u0639';
const plain2 = '\u0645\u0645\u062a\u0639';
const pat = "U&'[\\0610-\\061A\\064B-\\065F\\0670\\06D6-\\06ED]'";

try {
  // Existing content with tashkeel (e.g. content inserted after migration 081).
  const tashRoom = (await db.query(
    `insert into rooms(slug, title, description, difficulty, est_minutes, completion_points, published, position, access_status)
     values ('tashkeel-room', $1, 'desc', 'easy', 10, 10, true, 99, 'open') returning id`,
    [marked]
  )).rows[0];
  await db.query(
    `insert into tasks(room_id, position, title, body, kind, points, main_answer, lab_type, lab_config)
     values ($1, 1, $2, $2, 'lab', 10, true, 'multiple_choice', $3::jsonb)`,
    [tashRoom.id, marked, JSON.stringify({ note: marked2 })]
  );

  // Fresh sample tables (also created after 081) with text, char, json and jsonb columns.
  await db.exec(`
    create table sample_text(id int primary key, title text, code varchar(80) not null default '', fixed char(40) not null default '');
    create table sample_json(id int primary key, cfg jsonb, raw json);
    insert into sample_text(id, title, code, fixed) values (1, '${marked}', 'x', '${marked}');
    insert into sample_json(id, cfg, raw) values (1, '{"label":"${marked2}"}'::jsonb, '{"label":"${marked2}"}'::json);
  `);

  // 082 makes admin_audit_logs append-only; cleanup must still be able to clean old audit rows.
  await db.query(
    `insert into admin_audit_logs(action, target_label, before_data, after_data)
     values ('tashkeel_test', $1, $2::jsonb, $2::jsonb)`,
    [marked, JSON.stringify({ note: marked2 })]
  );

  await db.exec(sql);
  await db.exec(sql); // idempotent

  // 1) Existing data is cleaned.
  const room = (await db.query("select title from rooms where slug = 'tashkeel-room'")).rows[0];
  assert.equal(room.title, plain, 'room title cleaned');
  const task = (await db.query('select title, lab_config from tasks where room_id = $1', [tashRoom.id])).rows[0];
  assert.equal(task.title, plain, 'task title cleaned');
  assert.equal(task.lab_config.note, plain2, 'jsonb value cleaned');
  const st = (await db.query('select title, code, fixed from sample_text where id = 1')).rows[0];
  assert.equal(st.title, plain);
  assert.equal(st.code, 'x');
  assert.equal(st.fixed.trim(), plain);
  const sj = (await db.query('select cfg, raw from sample_json where id = 1')).rows[0];
  assert.equal(sj.cfg.label, plain2);
  assert.equal(sj.raw.label, plain2);
  const audit = (await db.query("select target_label, before_data, after_data from admin_audit_logs where action = 'tashkeel_test'")).rows[0];
  assert.equal(audit.target_label, plain, 'append-only audit log cleaned');
  assert.equal(audit.before_data.note, plain2, 'audit jsonb cleaned');
  assert.equal(audit.after_data.note, plain2, 'audit jsonb cleaned');
  // The immutability trigger is enabled again after cleanup.
  await assert.rejects(() => db.query("delete from admin_audit_logs where action = 'tashkeel_test'"), /append-only/);

  // 2) No diacritics remain anywhere in public text/json content.
  const cols = (await db.query(`
    select c.table_name, c.column_name, c.data_type
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.data_type in ('text','character varying','character','json','jsonb')
  `)).rows;
  let remaining = 0;
  for (const c of cols) {
    const r = await db.query(`select count(*)::int as n from public."${c.table_name}" where "${c.column_name}"::text ~ ${pat}`);
    remaining += r.rows[0].n;
  }
  assert.equal(remaining, 0, 'no cell keeps tashkeel after cleanup');

  // 3) Future writes are stripped automatically on existing and newly created tables.
  await db.query("update rooms set title = $1 where slug = 'tashkeel-room'", [marked]);
  assert.equal((await db.query("select title from rooms where slug = 'tashkeel-room'")).rows[0].title, plain, 'update trigger strips');
  const newTask = (await db.query(
    `insert into tasks(room_id, position, title, body, hint, kind, points, main_answer, lab_config)
     values ($3, 77, $1, $1, $1, 'question', 5, false, $2::jsonb) returning id`,
    [marked, JSON.stringify({ note: marked2 }), tashRoom.id]
  )).rows[0];
  const nt = (await db.query('select title, body, hint, lab_config from tasks where id = $1', [newTask.id])).rows[0];
  assert.equal(nt.title, plain, 'insert trigger strips title');
  assert.equal(nt.body, plain, 'insert trigger strips body');
  assert.equal(nt.hint, plain, 'insert trigger strips hint');
  assert.equal(nt.lab_config.note, plain2, 'insert trigger strips jsonb');
  await db.query(`insert into sample_text(id, title, code, fixed) values (2, '${marked}', 'y', '${marked}')`);
  const st2 = (await db.query('select title, fixed from sample_text where id = 2')).rows[0];
  assert.equal(st2.title, plain, 'new table text trigger strips insert');
  assert.equal(st2.fixed.trim(), plain, 'new table char trigger strips insert');
  await db.query(`insert into sample_json(id, cfg, raw) values (2, '{"label":"${marked2}"}'::jsonb, '{"label":"${marked2}"}'::json)`);
  const sj2 = (await db.query('select cfg, raw from sample_json where id = 2')).rows[0];
  assert.equal(sj2.cfg.label, plain2, 'new table jsonb trigger strips insert');
  assert.equal(sj2.raw.label, plain2, 'new table json trigger strips insert');
  await db.query(
    `insert into admin_audit_logs(action, target_label, after_data)
     values ('tashkeel_test_new', $1, $2::jsonb)`,
    [marked, JSON.stringify({ note: marked2 })]
  );
  const audit2 = (await db.query("select target_label, after_data from admin_audit_logs where action = 'tashkeel_test_new'")).rows[0];
  assert.equal(audit2.target_label, plain, 'audit log insert stripped by trigger');
  assert.equal(audit2.after_data.note, plain2, 'audit log jsonb insert stripped by trigger');

  console.log('ok 089: tashkeel cleaned from existing content, automatic triggers strip future writes, idempotent');
} finally {
  await closeDb(db);
}
