// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { onRequestGet as sitemap, onRequestHead as sitemapHead } from '../../functions/sitemap.xml.js';
import { onRequestGet as robots, onRequestHead as robotsHead } from '../../functions/robots.txt.js';

const ENV = { SUPABASE_URL: 'https://project.supabase.co/', SUPABASE_ANON_KEY: 'anon-key' };
const SITE = 'https://questolabx.samehabobakr.workers.dev';

function mockFetch({ rooms = [], paths = [], roomsStatus = 200, pathsStatus = 200, roomsBody, pathsBody } = {}) {
  return vi.fn(async (url) => {
    const u = String(url);
    if (u.includes('/rest/v1/rooms')) return new Response(roomsBody ?? JSON.stringify(rooms), { status: roomsStatus });
    if (u.includes('/rest/v1/paths')) return new Response(pathsBody ?? JSON.stringify(paths), { status: pathsStatus });
    throw new Error(`unexpected fetch ${u}`);
  });
}
const run = async (env = ENV) => sitemap({ request: new Request(`${SITE}/sitemap.xml`), env });

describe('GET /sitemap.xml', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists public pages, published paths and published rooms on the production base URL', async () => {
    const rooms = [
      { slug: 'smart-irrigation', updated_at: '2026-12-18T10:00:00Z' },
      { slug: 'mango-grading', updated_at: '2026-11-02T08:00:00+00:00' },
    ];
    const paths = [{ slug: 'agri-basics' }, { slug: 'food-industry' }];
    globalThis.fetch = mockFetch({ rooms, paths });

    const res = await run();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toContain('public, max-age=3600');
    const xml = await res.text();
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    for (const loc of ['/', '/learn', '/paths', '/leaderboard', '/verify', '/privacy',
      '/paths/agri-basics', '/paths/food-industry', '/rooms/smart-irrigation', '/rooms/mango-grading']) {
      expect(xml).toContain(`<loc>${SITE}${loc}</loc>`);
    }
    // Query-parameter tab views are client-side state on the home page, not independent pages.
    expect(xml).not.toContain('?tab=');
    expect(xml).not.toMatch(/<loc>[^<]*\?/);
    expect(xml).toContain('<lastmod>2026-12-18</lastmod>');
    expect(xml).toContain('<lastmod>2026-11-02</lastmod>');
    expect(xml).toContain('<priority>1.0</priority>');

    // Only published rows are requested from Supabase, through the anon key, with a trailing slash normalised.
    const calls = globalThis.fetch.mock.calls.map(([u, o]) => ({ u: String(u), h: o.headers }));
    const roomsCall = calls.find((c) => c.u.includes('/rest/v1/rooms?'));
    expect(roomsCall.u).toBe('https://project.supabase.co/rest/v1/rooms?select=slug,updated_at&published=eq.true&order=updated_at.desc&limit=1000');
    expect(roomsCall.h.apikey).toBe('anon-key');
    expect(roomsCall.h.Authorization).toBe('Bearer anon-key');
    expect(calls.find((c) => c.u.includes('/rest/v1/paths?')).u).toContain('published=eq.true');
  });

  it('never lists login, profiles, dashboard, admin or unpublished content', async () => {
    // Even if the API somehow returned unpublished/look-alike slugs, only the explicit public routes are emitted.
    globalThis.fetch = mockFetch({ rooms: [{ slug: 'published-room', updated_at: '2026-12-01' }], paths: [{ slug: 'open-path' }] });
    const xml = await (await run()).text();
    for (const bad of ['/login', '/u/', '/dashboard', '/admin', '/api/', '/modules', '/rooms/published-room/edit']) {
      expect(xml).not.toContain(`<loc>${SITE}${bad}`);
    }
    // Unpublished filtering happens server-side via the query itself.
    const urls = globalThis.fetch.mock.calls.map(([u]) => String(u));
    expect(urls.find((u) => u.includes('/rooms?'))).toContain('published=eq.true');
    expect(urls.find((u) => u.includes('/paths?'))).toContain('published=eq.true');
  });

  it('encodes slugs and escapes XML special characters', async () => {
    globalThis.fetch = mockFetch({ rooms: [{ slug: 'a&b<c>"' }], paths: [{ slug: 'مسار/تجريبي' }] });
    const xml = await (await run()).text();
    expect(xml).toContain(`<loc>${SITE}/rooms/a%26b%3Cc%3E%22</loc>`);
    expect(xml).not.toContain('<c>');
    // Slash inside a slug is stripped so it cannot add an extra path segment.
    expect(xml).toContain(`<loc>${SITE}/paths/%D9%85%D8%B3%D8%A7%D8%B1%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A</loc>`);
    expect(xml).not.toContain('<script');
  });

  it('answers 503 with no-store when Supabase is offline, errors or is not configured (no silent partial sitemap)', async () => {
    const failCases = [
      async () => { globalThis.fetch = vi.fn(async () => { throw new Error('offline'); }); },
      async () => { globalThis.fetch = mockFetch({ roomsStatus: 500 }); },
      async () => { globalThis.fetch = mockFetch({ pathsStatus: 401 }); },
      async () => { globalThis.fetch = mockFetch({ roomsBody: '{"message":"boom"}' }); },
    ];
    for (const arrange of failCases) {
      await arrange();
      const res = await run();
      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(res.headers.get('Retry-After')).toBe('600');
      const body = await res.text();
      expect(body).not.toContain('<urlset');
      expect(body).not.toContain('<loc>');
    }

    // Missing env never calls the network and also fails loudly.
    globalThis.fetch = vi.fn();
    const missing = await run({});
    expect(missing.status).toBe(503);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('handles HEAD explicitly so Pages never serves the HTML fallback instead of XML', async () => {
    globalThis.fetch = mockFetch({ rooms: [{ slug: 'smart-irrigation', updated_at: '2026-12-18' }], paths: [{ slug: 'agri-basics' }] });
    const res = await sitemapHead({ env: ENV });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toContain('public, max-age=3600');
    expect(await res.text()).toBe('');

    globalThis.fetch = vi.fn(async () => { throw new Error('offline'); });
    const down = await sitemapHead({ env: ENV });
    expect(down.status).toBe(503);
    expect(down.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    expect(down.headers.get('Cache-Control')).toBe('no-store');
    expect(down.headers.get('Retry-After')).toBe('600');
    expect(await down.text()).toBe('');
  });

  it('always uses the production base URL even when reached from another host', async () => {
    globalThis.fetch = mockFetch();
    const res = await sitemap({ request: new Request('https://preview.agriquest.pages.dev/sitemap.xml'), env: ENV });
    const xml = await res.text();
    expect(xml).toContain(`<loc>${SITE}/</loc>`);
    expect(xml).not.toContain('preview.agriquest.pages.dev');
  });
});

describe('GET /robots.txt', () => {
  it('allows crawling, blocks private/account pages and points to the production sitemap', async () => {
    const res = await robots({ request: new Request(`${SITE}/robots.txt`) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    const body = await res.text();
    expect(body).toContain('User-agent: *');
    expect(body).toContain('Allow: /');
    for (const dis of ['/login', '/u/', '/dashboard', '/admin', '/api/']) expect(body).toContain(`Disallow: ${dis}`);
    expect(body).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });

  it('handles HEAD for robots.txt with the same headers and an empty body', async () => {
    const res = await robotsHead();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toContain('public, max-age=3600');
    expect(await res.text()).toBe('');
  });
});
