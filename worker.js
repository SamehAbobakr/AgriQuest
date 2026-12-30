// Cloudflare Worker entry point for QestoLabX.
// Static files come from ./dist through the ASSETS binding (configured in wrangler.jsonc).
// Dynamic routes reuse the existing handlers in ./functions so Pages Functions behavior is preserved.
import { onRequest as enforceAssetNotFound } from './functions/_middleware.js';
import { onRequestGet as robotsGet, onRequestHead as robotsHead } from './functions/robots.txt.js';
import { onRequestGet as sitemapGet, onRequestHead as sitemapHead } from './functions/sitemap.xml.js';
import { onRequestPost as uploadPost } from './functions/api/upload.js';
import { onRequestGet as verifyGet } from './functions/verify/[code].js';

const json = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });

const methodNotAllowed = (allow) =>
  new Response('Method not allowed', {
    status: 405,
    headers: { Allow: allow, 'Content-Type': 'text/plain; charset=utf-8' },
  });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const method = request.method;

    // Never let the SPA fallback answer a missing hashed asset with HTML.
    if (pathname.startsWith('/assets/')) {
      return enforceAssetNotFound({
        request,
        env,
        next: () => env.ASSETS.fetch(request),
      });
    }

    if (pathname === '/robots.txt') {
      if (method === 'GET') return robotsGet({ request, env });
      if (method === 'HEAD') return robotsHead({ request, env });
      return methodNotAllowed('GET, HEAD');
    }

    if (pathname === '/sitemap.xml') {
      if (method === 'GET') return sitemapGet({ request, env });
      if (method === 'HEAD') return sitemapHead({ request, env });
      return methodNotAllowed('GET, HEAD');
    }

    if (pathname === '/api/upload') {
      if (method === 'POST') return uploadPost({ request, env });
      return methodNotAllowed('POST');
    }

    if (pathname.startsWith('/api/')) {
      return json({ error: 'Not found' }, 404);
    }

    const verifyMatch = pathname.match(/^\/verify\/([^/]+)\/?$/);
    if (verifyMatch) {
      if (method === 'GET') {
        return verifyGet({ request, env, params: { code: verifyMatch[1] } });
      }
      if (method === 'HEAD') {
        const res = await verifyGet({ request, env, params: { code: verifyMatch[1] } });
        return new Response(null, { status: res.status, headers: res.headers });
      }
      return methodNotAllowed('GET, HEAD');
    }

    // Everything else is either a static asset or a React Router SPA route.
    return env.ASSETS.fetch(request);
  },
};
