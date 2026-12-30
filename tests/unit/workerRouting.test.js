// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import worker from '../../worker.js';

const ORIGIN = 'https://questolabx.samehabobakr.workers.dev';
const html = () => new Response('<!doctype html><html><head></head><body>SPA</body></html>', {
  status: 200,
  headers: { 'Content-Type': 'text/html; charset=utf-8' },
});

function makeEnv(asset) {
  const ASSETS = { fetch: vi.fn(async () => asset.clone()) };
  return { env: { ASSETS }, ASSETS };
}

describe('Worker static-assets routing', () => {
  it('serves robots.txt from the Worker with the Workers production sitemap URL', async () => {
    const { env } = makeEnv(html());
    const res = await worker.fetch(new Request(`${ORIGIN}/robots.txt`), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(await res.text()).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  it('routes sitemap.xml to the Worker handler, not the SPA fallback', async () => {
    const { env, ASSETS } = makeEnv(html());
    const res = await worker.fetch(new Request(`${ORIGIN}/sitemap.xml`), env);
    expect(res.status).toBe(503);
    expect(res.headers.get('Content-Type')).toContain('application/xml');
    expect(await res.text()).toContain('sitemap temporarily unavailable');
    expect(ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('routes POST /api/upload to the upload handler (anonymous gets 401 JSON)', async () => {
    const { env, ASSETS } = makeEnv(html());
    const res = await worker.fetch(new Request(`${ORIGIN}/api/upload`, { method: 'POST', body: 'x' }), env);
    expect(res.status).toBe(401);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('rejects wrong methods and unknown API routes instead of serving the SPA', async () => {
    const { env } = makeEnv(html());
    const robots = await worker.fetch(new Request(`${ORIGIN}/robots.txt`, { method: 'POST' }), env);
    expect(robots.status).toBe(405);
    expect(robots.headers.get('Allow')).toBe('GET, HEAD');

    const missingApi = await worker.fetch(new Request(`${ORIGIN}/api/unknown`), env);
    expect(missingApi.status).toBe(404);
    expect(missingApi.headers.get('Content-Type')).toContain('application/json');
  });

  it('keeps real hashed assets and returns a plain 404 for a missing /assets file', async () => {
    const js = new Response('export default 1;', { status: 200, headers: { 'Content-Type': 'application/javascript' } });
    const ok = makeEnv(js);
    const okRes = await worker.fetch(new Request(`${ORIGIN}/assets/app-abc.js`), ok.env);
    expect(okRes.status).toBe(200);
    expect(await okRes.text()).toBe('export default 1;');

    const missing = makeEnv(html());
    const missingRes = await worker.fetch(new Request(`${ORIGIN}/assets/app-old.js`), missing.env);
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(await missingRes.text()).not.toContain('<html');
  });

  it('routes /verify/:code through the Open Graph handler and falls back to index for unknown codes', async () => {
    const { env, ASSETS } = makeEnv(html());
    const res = await worker.fetch(new Request(`${ORIGIN}/verify/AGQ-AAAA-BBBB-CCCC`), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(ASSETS.fetch).toHaveBeenCalledTimes(1);
    expect(new URL(ASSETS.fetch.mock.calls[0][0].url).pathname).toBe('/');
  });

  it('serves SPA routes and static files through ASSETS for non-API paths', async () => {
    const { env, ASSETS } = makeEnv(html());
    const res = await worker.fetch(new Request(`${ORIGIN}/dashboard`), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('SPA');
    expect(ASSETS.fetch).toHaveBeenCalledTimes(1);
    expect(new URL(ASSETS.fetch.mock.calls[0][0].url).pathname).toBe('/dashboard');
  });
});
