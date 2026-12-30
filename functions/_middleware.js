// Cloudflare Pages middleware: never let the SPA fallback answer missing hashed assets.
// The SPA fallback (not_found_handling in wrangler.jsonc / _redirects on Pages) turns a missing
// /assets/*.js into index.html (text/html, wrong MIME) and breaks dynamic imports after a deploy.
const NOT_FOUND_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function notFound(method) {
  return new Response(method === 'HEAD' ? null : 'Asset not found', { status: 404, headers: NOT_FOUND_HEADERS });
}

export async function onRequest(context) {
  const { request, next } = context;
  const pathname = new URL(request.url).pathname;
  if (!pathname.startsWith('/assets/')) return next();
  const response = await next();
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (response.status === 404 || type.includes('text/html')) return notFound(request.method);
  return response;
}
