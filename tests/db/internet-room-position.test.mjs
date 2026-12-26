import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  await db.exec(`
    create table modules(id uuid primary key, slug text unique, title text default '', path_id uuid default '30000000-0000-0000-0000-000000000001');
    create table rooms(id uuid primary key, module_id uuid references modules, slug text unique, position int,
      title text default '', path_id uuid default '30000000-0000-0000-0000-000000000001');
    insert into modules(id, slug) values
      ('10000000-0000-0000-0000-000000000001','computer-fundamentals'),
      ('10000000-0000-0000-0000-000000000002','other');
    insert into rooms(id, module_id, slug, position) values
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
  await db.exec(`
    update rooms set slug='internet-custom', title='الإنترنت والشبكات', module_id=null
    where slug='cf-internet-search';
  `);
  await db.exec(sql);
  const linked = (await db.query("select module_id, position from rooms where slug='internet-custom'")).rows[0];
  assert.equal(linked.module_id, '10000000-0000-0000-0000-000000000001');
  assert.equal(linked.position, 3);
  await db.exec(`
    update rooms set module_id=null where slug='internet-custom';
    insert into rooms(id,module_id,slug,position,title) values
      ('20000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000001','internet-other',7,'الإنترنت'),
      ('20000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000001','internet-extra',8,'الإنترنت');
  `);
  await assert.rejects(() => db.exec(sql), /Internet room matches: 2/);
  console.log('ok 071: Internet is third, other modules unchanged, rerun is safe');
} finally {
  await db.close();
}
