// 056: image_credits() collects photo credits from published room content for the privacy page.
import assert from 'node:assert/strict';
import { createAppDb, closeDb, asAnon } from './harness.mjs';

const db = await createAppDb();
const mk = async (slug, published, body) => {
  const r = (await db.query(`insert into rooms(slug, title, published) values ($1, $1, $2) returning id`, [slug, published])).rows[0];
  await db.query(`insert into tasks(room_id, title, body) values ($1, 't', $2)`, [r.id, body]);
};
await mk('cred-pub', true, [
  '![طلمبة — صورة: AuthorOne، CC BY-SA 4.0، ويكيميديا كومنز](/labs/a.jpg)',
  '![محرك](/labs/b.jpg "محرك ديزل — الصورة: AuthorTwo، رخصة CC BY 4.0، ويكيميديا كومنز")',
  '![قرص](/labs/c.jpg "2) القابض (ويكيميديا، CC BY-SA)")',
  '![بدون مصدر](/labs/d.jpg "وصف عادي")',
].join('\n\n'));
await mk('cred-draft', false, '![سري — صورة: HiddenAuthor، CC BY 4.0، ويكيميديا كومنز](/labs/e.jpg)');

const rows = await asAnon(db, async () => (await db.query('select image_credits() as j')).rows[0].j);
const by = Object.fromEntries(rows.map((r) => [r.src, r]));
assert.equal(by['/labs/a.jpg'].label, 'طلمبة');
assert.match(by['/labs/a.jpg'].credit, /^AuthorOne، CC BY-SA 4\.0/);
assert.equal(by['/labs/b.jpg'].label, 'محرك ديزل');
assert.match(by['/labs/b.jpg'].credit, /^AuthorTwo/);
assert.equal(by['/labs/c.jpg'].label, '2) القابض');
assert.match(by['/labs/c.jpg'].credit, /CC BY-SA/);
assert.ok(!by['/labs/d.jpg'], 'images without credit text are ignored');
assert.ok(!by['/labs/e.jpg'], 'unpublished rooms are not listed');
console.log('image-credits ok');
await closeDb(db);
