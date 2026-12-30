// Cloudflare Pages Function: GET + HEAD /robots.txt
// Points crawlers at the production sitemap and keeps private/account pages out of the index.
// HEAD is handled explicitly so Pages does not answer it with the SPA index.html fallback.
const SITE = 'https://questolabx.samehabobakr.workers.dev';
const HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
  'X-Content-Type-Options': 'nosniff',
};
const body = [
  'User-agent: *',
  'Allow: /',
  'Disallow: /login',
  'Disallow: /u/',
  'Disallow: /dashboard',
  'Disallow: /admin',
  'Disallow: /api/',
  '',
  `Sitemap: ${SITE}/sitemap.xml`,
  '',
].join('\n');

export async function onRequestGet() {
  return new Response(body, { status: 200, headers: HEADERS });
}

export async function onRequestHead() {
  return new Response(null, { status: 200, headers: HEADERS });
}
