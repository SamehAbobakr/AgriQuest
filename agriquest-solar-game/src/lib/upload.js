import { supabase } from './supabase';
export async function uploadImage(file, folder = 'covers') {
  const { data: { session } } = await supabase.auth.getSession();
  const fd = new FormData(); fd.append('file', file); fd.append('folder', folder);
  let r; try { r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` }, body: fd }); }
  catch { throw new Error('تعذر الاتصال بخدمة الرفع'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'فشل الرفع (الرفع يعمل على Cloudflare أو wrangler فقط)');
  return j.url;
}
