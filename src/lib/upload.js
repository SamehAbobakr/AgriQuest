import { supabase } from './supabase';

// Future uploads are optimized in the browser before they reach R2: raster photos are downscaled to max 1920px
// and re-encoded as WebP when that makes them smaller. SVGs / GIFs / tiny files are sent untouched.
const MAX_SIDE = 1920;
const KEEP_UNDER = 180 * 1024;

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch { /* fall through to <img> */ }
  }
  const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : '';
  if (!url || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

async function optimizeImage(file) {
  if (!file || typeof document === 'undefined' || !/^image\/(jpeg|png|webp)$/i.test(file.type || '')) return file;
  try {
    const src = await decode(file);
    if (!src) return file;
    const w0 = src.width || src.naturalWidth; const h0 = src.height || src.naturalHeight;
    if (!w0 || !h0) return file;
    const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    // Already small and already WebP: nothing to gain.
    if (scale === 1 && file.size <= KEEP_UNDER && file.type === 'image/webp') return file;
    const w = Math.round(w0 * scale); const h = Math.round(h0 * scale);
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(src, 0, 0, w, h);
    if (typeof src.close === 'function') src.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    // Browsers without WebP encoding return a different type or null — keep the original file.
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    const name = (file.name || 'image').replace(/\.[^.]+$/, '') + '.webp';
    return new File([blob], name, { type: 'image/webp' });
  } catch { return file; }
}

export async function uploadImage(file, folder = 'covers') {
  const { data: { session } } = await supabase.auth.getSession();
  const fd = new FormData();
  fd.append('file', await optimizeImage(file));
  fd.append('folder', folder);
  let r; try { r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` }, body: fd }); }
  catch { throw new Error('تعذر الاتصال بخدمة الرفع'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `فشل الرفع (${r.status})`);
  if (!j.url) throw new Error('خدمة الرفع رجعت استجابة بلا رابط صورة');
  return j.url;
}
