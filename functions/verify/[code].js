// Cloudflare Pages Function for /verify/:code
// Serves the normal SPA (index.html) but injects Open Graph tags for a VALID certificate, so a LinkedIn / WhatsApp / X
// link preview shows "<learner> completed <path> on AgriQuest" instead of a blank card. Revoked / unknown codes get the plain page.
// Uses the same env vars as functions/api/upload.js: SUPABASE_URL, SUPABASE_ANON_KEY.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const page = await env.ASSETS.fetch(new Request(new URL('/', url)));
  try {
    const code = decodeURIComponent(String(params.code || '')).trim().toUpperCase();
    if (!/^AGQ-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) || !env.SUPABASE_URL) return page;
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/verify_certificate`, {
      method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
    const c = r.ok ? await r.json() : null;
    if (!c || !c.valid) return page;
    const title = `${c.learner_name} أتم مسار «${c.path_name}» على AgriQuest`;
    const desc = `شهادة إتمام موثقة رقم ${c.code}. افتح الرابط للتحقق من صحتها.`;
    const tags = `<meta property="og:type" content="website"><meta property="og:site_name" content="AgriQuest">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(`${url.origin}/verify/${c.code}`)}"><meta property="og:image" content="${esc(`${url.origin}/og-certificate.png`)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(`${url.origin}/og-certificate.png`)}">`;
    const out = new HTMLRewriter().on('head', { element(el) { el.append(tags, { html: true }); } }).transform(page.clone());
    const h = new Headers(out.headers); h.delete('content-length'); h.set('Cache-Control', 'public, max-age=300');
    return new Response(out.body, { status: 200, headers: h });
  } catch { return page; }
}
