// Cloudflare Pages Function: admin-only image upload to R2 (binding: MEDIA)
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const FOLDERS = ['covers', 'tasks', 'misc'];
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
export async function onRequestPost({ request, env }) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'غير مصرح' }, 401);
  const chk = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_admin`, {
    method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
  if (!chk.ok) return json({ error: 'جلسة غير صالحة' }, 401);
  if ((await chk.json()) !== true) return json({ error: 'للمشرفين فقط' }, 403);
  const form = await request.formData(); const file = form.get('file');
  const folder = FOLDERS.includes(form.get('folder')) ? form.get('folder') : 'misc';
  if (!(file instanceof File)) return json({ error: 'لا يوجد ملف' }, 400);
  const ext = TYPES[file.type];
  if (!ext) return json({ error: 'الصيغة غير مدعومة (PNG / JPG / WebP)' }, 415);
  if (file.size > 5 * 1024 * 1024) return json({ error: 'الحجم الأقصى 5MB' }, 413);
  const key = `${folder}/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  return json({ url: `${env.R2_PUBLIC_URL.replace(/\/$/, '')}/${key}` });
}
