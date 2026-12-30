#!/usr/bin/env node
/**
 * Post-deploy smoke check for the Cloudflare Worker production site (or any deployment URL).
 *
 *   npm run verify:live
 *   npm run verify:live -- https://questolabx.samehabobakr.workers.dev
 *   node scripts/verify-deploy.mjs --base https://questolabx.samehabobakr.workers.dev
 *
 * Verifies that the Worker handlers are actually live (not the SPA fallback): sitemap XML on
 * GET + HEAD, robots.txt pointing at the sitemap, and /api/upload rejecting anonymous POST
 * with 401 JSON instead of a static 405.
 */
const DEFAULT_BASE = 'https://questolabx.samehabobakr.workers.dev';
// The sitemap/robots Functions always emit the production origin, even when previewed through another alias.
const SITE = DEFAULT_BASE;
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const PRIVATE = [/^\/login(?:\/|$)/, /^\/u\//, /^\/dashboard(?:\/|$)/, /^\/admin(?:\/|$)/, /^\/api\//, /^\/modules(?:\/|$)/];

function parseBase(argv) {
  let raw = DEFAULT_BASE;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') raw = argv[++i] || '';
    else if (argv[i].startsWith('--base=')) raw = argv[i].slice('--base='.length);
    else if (!argv[i].startsWith('-')) raw = argv[i];
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Invalid base URL: ${raw}`);
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error(`Base URL must be http(s): ${raw}`);
  return url.origin;
}

const base = parseBase(process.argv.slice(2));
const results = [];
const check = (name, ok, detail) => {
  const entry = { name, ok, detail };
  results.push(entry);
  return entry;
};

async function fetchWithTimeout(url, options = {}) {
  return fetch(url, { signal: AbortSignal.timeout(20000), ...options });
}

async function main() {
  // 1) GET /sitemap.xml: XML, same-origin URLs, no query-parameter views, no private routes.
  let sitemapLocs = [];
  try {
    const res = await fetchWithTimeout(`${base}/sitemap.xml`, { headers: { 'User-Agent': GOOGLEBOT, 'Cache-Control': 'no-cache' } });
    const type = res.headers.get('content-type') || '';
    const body = await res.text();
    const xmlOk = res.status === 200 && /(application|text)\/xml/i.test(type) && body.trimStart().startsWith('<?xml');
    check('GET /sitemap.xml returns XML', xmlOk, `status=${res.status} content-type=${type || '(none)'} bytes=${body.length}`);
    if (xmlOk) {
      const rootOk = /<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(body) && /<\/urlset>\s*$/.test(body);
      check('sitemap is a valid urlset document', rootOk, rootOk ? 'urlset + sitemap 0.9 namespace' : 'missing urlset namespace or closing tag');
      sitemapLocs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      check('sitemap lists at least one URL', sitemapLocs.length > 0, `${sitemapLocs.length} URLs`);
      const badLoc = sitemapLocs.filter((loc) => {
        if (!loc.startsWith(`${SITE}/`)) return true;
        let pathname;
        try { pathname = new URL(loc).pathname; } catch { return true; }
        if (loc.includes('?')) return true;
        return PRIVATE.some((re) => re.test(pathname));
      });
      check('sitemap URLs are public, canonical, query-free', badLoc.length === 0, badLoc.length ? badLoc.slice(0, 5).join(', ') : 'all same-origin public paths');
    }
  } catch (err) {
    check('GET /sitemap.xml returns XML', false, err.message);
  }

  // 2) HEAD /sitemap.xml: must not fall back to index.html (HTML) on crawler HEAD probes.
  try {
    const res = await fetchWithTimeout(`${base}/sitemap.xml`, { method: 'HEAD', headers: { 'User-Agent': GOOGLEBOT, 'Cache-Control': 'no-cache' } });
    const type = res.headers.get('content-type') || '';
    const ok = res.status === 200 && /(application|text)\/xml/i.test(type);
    check('HEAD /sitemap.xml returns XML headers', ok, `status=${res.status} content-type=${type || '(none)'}`);
  } catch (err) {
    check('HEAD /sitemap.xml returns XML headers', false, err.message);
  }

  // 3) /robots.txt: function response pointing at the production sitemap.
  try {
    const res = await fetchWithTimeout(`${base}/robots.txt`, { headers: { 'User-Agent': GOOGLEBOT, 'Cache-Control': 'no-cache' } });
    const type = res.headers.get('content-type') || '';
    const body = await res.text();
    const ok = res.status === 200 && /text\/plain/i.test(type) && /User-agent:\s*\*/i.test(body) && body.includes(`Sitemap: ${SITE}/sitemap.xml`);
    check('GET /robots.txt points to the sitemap', ok, `status=${res.status} content-type=${type || '(none)'}`);
  } catch (err) {
    check('GET /robots.txt points to the sitemap', false, err.message);
  }

  // 4) /api/upload: anonymous POST must hit the Function (401 JSON), not static hosting (405).
  try {
    const res = await fetchWithTimeout(`${base}/api/upload`, { method: 'POST', headers: { 'User-Agent': GOOGLEBOT }, body: 'probe' });
    const type = res.headers.get('content-type') || '';
    const text = (await res.text()).replace(/\s+/g, ' ').slice(0, 80);
    const ok = res.status === 401 && /application\/json/i.test(type);
    check('POST /api/upload hits the Function (401)', ok, `status=${res.status} content-type=${type || '(none)'} body=${text}`);
  } catch (err) {
    check('POST /api/upload hits the Function (401)', false, err.message);
  }

  console.log(`\nLive deploy check: ${base}`);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} | ${r.name} | ${r.detail}`);
  console.log(`${results.filter((r) => r.ok).length}/${results.length} checks passed`);
  if (results.some((r) => !r.ok)) {
    console.error('\nOne or more live checks failed. Confirm `npm run deploy` (or `npx wrangler deploy --config wrangler.jsonc`) deployed the Worker with worker.js + functions/, then re-run this check.');
    process.exit(1);
  }
  if (sitemapLocs.length) console.log(`Sitemap URLs: ${sitemapLocs.length}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
