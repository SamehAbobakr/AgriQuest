import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { asUser, closeDb, createAppDb } from './harness.mjs';

const db = await createAppDb({ only: [
  '000_baseline_001_034.sql',
  '035_057_consolidated.sql',
  '060_publish_domains_specializations.sql',
] });
let vite;
try {
  const user = 'a0000000-0000-4000-8000-000000000085';
  await db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
    [user, 'certificate-test@example.test', JSON.stringify({ username: 'certtest', full_name: 'أحمد محمود' })]);
  await db.query('update profiles set full_name = $2 where id = $1', [user, 'أحمد محمود']);
  const spec = (await db.query(
    "insert into specializations(slug, name_ar, published) values ('test-irrigation', 'هندسة الري', true) returning id",
  )).rows[0].id;
  const path = (await db.query(
    "insert into paths(slug, name_ar, specialization_id, published, difficulty, access_status) values ('test-cert-path', 'شبكات الري', $1, true, 'easy', 'open') returning id", [spec],
  )).rows[0].id;
  const room = (await db.query(
    "insert into rooms(path_id, slug, title, published, access_status) values ($1, 'test-cert-room', 'غرفة الري', true, 'open') returning id", [path],
  )).rows[0].id;
  await db.query('insert into room_joins(user_id, room_id, joined_at, completed_at) values ($1, $2, now(), now())', [user, room]);
  await db.query(
    "insert into certificates(code, user_id, path_id, learner_name, path_name, est_minutes) values ('LEGACY-TEST', $1, $2, 'اسم قديم', 'مسار قديم', 10)", [user, path],
  );
  // Use a second learner for a new issuance, leaving the legacy certificate in place.
  const learner = 'a0000000-0000-4000-8000-000000000086';
  await db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
    [learner, 'certificate-test-2@example.test', JSON.stringify({ username: 'certtest2', full_name: 'أحمد محمود' })]);
  await db.query('update profiles set full_name = $2 where id = $1', [learner, 'أحمد محمود']);
  await db.query('insert into room_joins(user_id, room_id, joined_at, completed_at) values ($1, $2, now(), now())', [learner, room]);
  await db.exec(await readFile(new URL('../../supabase/migrations/085_certificate_specialty.sql', import.meta.url), 'utf8'));

  const issued = await asUser(db, learner, async () =>
    (await db.query('select issue_certificate($1) as value', [path])).rows[0].value);
  const payload = (await db.query('select verify_certificate($1) as value', [issued.code])).rows[0].value;
  assert.equal(payload.learner_name, 'أحمد محمود');
  assert.equal(payload.path_name, 'شبكات الري');
  assert.equal(payload.specialty_name, 'هندسة الري');
  assert.equal((await db.query("select specialty_name from certificates where code = 'LEGACY-TEST'")).rows[0].specialty_name, null);

  // The same renderer supplies the displayed and printed SVG.
  vite = await createServer({ logLevel: 'error', appType: 'custom', server: { middlewareMode: true } });
  const { certificateSvg } = await vite.ssrLoadModule('/src/lib/certSvg.js');
  const svg = certificateSvg({
    name: payload.learner_name, path: payload.path_name, specialty: payload.specialty_name,
    code: payload.code, issuedAt: payload.issued_at, minutes: payload.est_minutes,
  });
  for (const value of ['أحمد محمود', 'شبكات الري', 'هندسة الري']) assert.ok(svg.includes(value));
  assert.ok(!svg.includes('اسم المتعلم'));
  const locked = certificateSvg({
    name: payload.learner_name, path: 'Level 1', specialty: payload.specialty_name,
    preview: true, done: false,
  });
  for (const value of [payload.learner_name, payload.specialty_name, 'Level 1']) {
    assert.ok(!locked.includes(value));
  }
  assert.ok(locked.includes('اسمك هنا'));
  console.log('Certificate issuance, stored specialty, legacy preservation and SVG rendering passed.');
} finally {
  if (vite) await vite.close();
  await closeDb(db);
}
