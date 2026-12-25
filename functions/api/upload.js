// Cloudflare Pages Function: image upload (avatars: any signed-in user; other folders: admin) to R2 (binding: MEDIA)
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };
// Keys contain a random UUID and are never overwritten, so R2 can serve them as immutable for a year.
const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const FOLDERS = ['covers', 'tasks', 'misc'];
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
export async function onRequestPost({ request, env }) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'غير مصرح' }, 401);
  const headers = { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  const who = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers });
  if (!who.ok) return json({ error: 'جلسة غير صالحة' }, 401);
  const { id: uid } = await who.json();
  const form = await request.formData(); const file = form.get('file');
  const avatar = form.get('folder') === 'avatars';
  if (!avatar) {
    const chk = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_admin`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}' });
    if (!chk.ok || (await chk.json()) !== true) return json({ error: 'للمشرفين فقط' }, 403);
  }
  const folder = avatar ? `avatars/${uid}` : FOLDERS.includes(form.get('folder')) ? form.get('folder') : 'misc';
  if (!(file instanceof File)) return json({ error: 'لا يوجد ملف' }, 400);
  const ext = TYPES[file.type];
  if (!ext) return json({ error: 'الصيغة غير مدعومة (PNG / JPG / WebP / AVIF)' }, 415);
  if (file.size > (avatar ? 1 : 5) * 1024 * 1024) return json({ error: `الحجم الأقصى ${avatar ? 1 : 5}MB` }, 413);
  const key = `${folder}/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: CACHE_CONTROL } });
  if (avatar) { // نحتفظ بآخر 3 صور فقط لكل مستخدم
    const { objects } = await env.MEDIA.list({ prefix: `${folder}/` });
    const old = objects.sort((p, q) => q.uploaded - p.uploaded).slice(3).map((o) => o.key);
    if (old.length) await env.MEDIA.delete(old);
  }
  return json({ url: `${env.R2_PUBLIC_URL.replace(/\/$/, '')}/${key}` });
}
