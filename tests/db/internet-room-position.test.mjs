import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  await db.exec(`
    create table modules(id uuid primary key, slug text unique);
    create table rooms(id uuid primary key, module_id uuid references modules, slug text unique, position int);
    insert into modules values
      ('10000000-0000-0000-0000-000000000001','computer-fundamentals'),
      ('10000000-0000-0000-0000-000000000002','other');
    insert into rooms values
      ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','cf-computer-components',1),
      ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','cf-operating-systems-windows',2),
      ('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','cf-files-folders',3),
      ('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','cf-internet-search',4),
      ('20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','other-room',5),
      ('20000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000002','untouched',12);
  `);
  const sql = await readFile(new URL('../../supabase/migrations/071_internet_room_position.sql', import.meta.url), 'utf8');
  const rows = async () => (await db.query('select slug, position from rooms order by position, slug')).rows;
  await db.exec(sql);
  const first = await rows();
  assert.deepEqual(first.map(r => r.slug), [
    'cf-computer-components','cf-operating-systems-windows','cf-internet-search','cf-files-folders','other-room','untouched',
  ]);
  assert.equal(first.at(-1).position, 12);
  await db.exec(sql);
  assert.deepEqual(await rows(), first);
  console.log('ok 071: Internet is third, other modules unchanged, rerun is safe');
} finally {
  await db.close();
}
