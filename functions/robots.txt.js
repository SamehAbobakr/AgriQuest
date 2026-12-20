// Cloudflare Pages Function: GET /robots.txt
// Points crawlers at the production sitemap and keeps private/account pages out of the index.
const SITE = 'https://agriquest.pages.dev';
export async function onRequestGet() {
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
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
