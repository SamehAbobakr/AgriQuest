import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAppDb, closeDb, migrationFiles, MIGRATIONS_DIR } from './harness.mjs';
import { seedFixture } from './fixture.mjs';

const files = (await migrationFiles()).filter((f) => !f.startsWith('067_') && !f.startsWith('069_'));
const db = await createAppDb({ only: files });

try {
  await seedFixture(db);
  // Idempotency check
  const sql78 = await readFile(path.join(MIGRATIONS_DIR, '078_notifications_index.sql'), 'utf8');
  await db.exec(sql78);

  const idxRows = (
    await db.query(
      `select indexname, indexdef from pg_indexes where indexname in ('rooms_releases_feed_idx', 'notification_reads_user_read_at_idx') order by indexname`
    )
  ).rows;
  assert.equal(idxRows.length, 2, 'both notification indexes must exist');
  const roomsIdx = idxRows.find((r) => r.indexname === 'rooms_releases_feed_idx');
  assert.match(roomsIdx.indexdef, /INCLUDE \(id, slug, title\)/i);
  assert.match(roomsIdx.indexdef, /WHERE \(published IS TRUE\)/i);
  const readsIdx = idxRows.find((r) => r.indexname === 'notification_reads_user_read_at_idx');
  assert.match(readsIdx.indexdef, /\(user_id, read_at DESC\)/i);

  // Confirm the slim limited feed query runs cleanly
  const feed = (
    await db.query(
      `select id, slug, title, published_at, created_at
       from rooms
       where published is true
       order by published_at desc nulls last, created_at desc
       limit 8`
    )
  ).rows;
  assert.ok(Array.isArray(feed) && feed.length <= 8);

  console.log('ok 078: notification covering indexes verified & idempotent');
} finally {
  await closeDb(db);
}
