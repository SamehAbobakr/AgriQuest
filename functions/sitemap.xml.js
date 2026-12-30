// Cloudflare Pages Function: GET + HEAD /sitemap.xml
// Lists only public pages: home, Learn (/learn), published paths, published rooms and public utility pages.
// Login, profile (/u/:username), dashboard/admin, query-parameter tab URLs (/learn?tab=...) and any unpublished
// row are never included. The base URL is the production origin https://agriquest.pages.dev.
// HEAD is handled explicitly: without onRequestHead, Cloudflare Pages falls back to the SPA rewrite and answers
// HEAD with index.html (text/html), which makes crawlers / Search Console reject the sitemap as "Couldn't fetch".
// If Supabase is unreachable or returns an error, the function answers 503 + Retry-After (never a 200 with a
// silently incomplete sitemap), so crawlers keep the last good copy and retry later.
const SITE = 'https://questolabx.samehabobakr.workers.dev';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dateOnly = (v) => {
  const t = Date.parse(v || '');
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
};
const slugSegment = (slug) => encodeURIComponent(String(slug || '').trim()).replace(/%2F/gi, '');

async function published(env, table, query) {
  if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) throw new Error('Supabase environment is not configured');
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const r = await fetch(`${base}/rest/v1/${table}?${query}`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` },
  });
  if (!r.ok) throw new Error(`Supabase ${table} request failed (${r.status})`);
  const rows = await r.json();
  if (!Array.isArray(rows)) throw new Error(`Supabase ${table} returned an unexpected payload`);
  return rows;
}

async function buildSitemap(env) {
  try {
    const [rooms, paths] = await Promise.all([
      published(env, 'rooms', 'select=slug,updated_at&published=eq.true&order=updated_at.desc&limit=1000'),
      published(env, 'paths', 'select=slug&published=eq.true&order=position.asc&limit=200'),
    ]);

    const urls = [];
    const add = (pathname, { lastmod, changefreq, priority } = {}) => {
      const loc = `${SITE}${pathname}`;
      urls.push(`  <url>\n    <loc>${esc(loc)}</loc>${lastmod ? `\n    <lastmod>${esc(lastmod)}</lastmod>` : ''}${changefreq ? `\n    <changefreq>${esc(changefreq)}</changefreq>` : ''}${priority ? `\n    <priority>${esc(priority)}</priority>` : ''}\n  </url>`);
    };

    add('/', { changefreq: 'daily', priority: '1.0' });
    add('/learn', { changefreq: 'daily', priority: '0.9' });
    add('/paths', { changefreq: 'daily', priority: '0.9' });
    for (const p of paths) {
      const seg = slugSegment(p?.slug);
      if (seg) add(`/paths/${seg}`, { changefreq: 'weekly', priority: '0.8' });
    }
    add('/leaderboard', { changefreq: 'daily', priority: '0.6' });
    add('/verify', { changefreq: 'monthly', priority: '0.5' });
    add('/privacy', { changefreq: 'yearly', priority: '0.3' });
    for (const r of rooms) {
      const seg = slugSegment(r?.slug);
      if (seg) add(`/rooms/${seg}`, { lastmod: dateOnly(r?.updated_at), changefreq: 'weekly', priority: '0.7' });
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    // No partial sitemap: make the failure explicit and short-lived so the next request retries.
    return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<error>sitemap temporarily unavailable</error>\n', {
      status: 503,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
}

export async function onRequestGet({ env }) {
  return buildSitemap(env);
}

export async function onRequestHead({ env }) {
  const res = await buildSitemap(env);
  return new Response(null, { status: res.status, headers: res.headers });
}
