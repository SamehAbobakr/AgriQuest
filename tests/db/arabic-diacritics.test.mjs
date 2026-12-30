// 081: Arabic diacritics (tashkeel) are stripped from stored text and JSON/JSONB content.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createDb, closeDb, MIGRATIONS_DIR } from './harness.mjs';

const marked = '\u062a\u0639\u0644\u0651\u0645\u064a \u0645\u064f\u0639\u0644\u0651\u0645 \u0634\u064e\u062f\u0651\u0629';
const plain = '\u062a\u0639\u0644\u0645\u064a \u0645\u0639\u0644\u0645 \u0634\u062f\u0629';
const marked2 = '\u0645\u064f\u0645\u062a\u0651\u0639';
const plain2 = '\u0645\u0645\u062a\u0639';

const db = await createDb({ migrate: false });
try {
  await db.exec(`
    create table sample_text(id int primary key, title text, code varchar(80) not null default '', fixed char(40) not null default '');
    create table sample_json(id int primary key, cfg jsonb, raw json);
    insert into sample_text(id, title, code, fixed) values (1, '${marked}', 'x', '${marked}');
    insert into sample_json(id, cfg, raw) values (1, '{"label":"${marked2}"}'::jsonb, '{"label":"${marked2}"}'::json);
  `);

  const sql = await readFile(path.join(MIGRATIONS_DIR, '081_remove_arabic_diacritics.sql'), 'utf8');
  await db.exec(sql);
  await db.exec(sql); // idempotent

  const text = (await db.query('select title, code, fixed from sample_text where id = 1')).rows[0];
  assert.equal(text.title, plain);
  assert.equal(text.code, 'x');
  assert.equal(text.fixed.trim(), plain);
  const row = (await db.query('select cfg, raw from sample_json where id = 1')).rows[0];
  assert.equal(row.cfg.label, plain2);
  assert.equal(row.raw.label, plain2);

  const pat = "U&'[\\0610-\\061A\\064B-\\065F\\0670\\06D6-\\06ED]'";
  const remaining = (await db.query(`
    select (select count(*) from sample_text where title ~ ${pat} or code ~ ${pat})
         + (select count(*) from sample_json where cfg::text ~ ${pat} or raw::text ~ ${pat}) as n
  `)).rows[0].n;
  assert.equal(Number(remaining), 0);
  console.log('081 room content diacritics: OK');
} finally {
  await closeDb(db);
}
