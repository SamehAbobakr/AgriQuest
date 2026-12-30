// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { onRequest } from '../../functions/_middleware.js';

const base = 'https://agriquest.pages.dev';

function context(path, nextResponse, method = 'GET') {
  const request = new Request(`${base}${path}`, { method });
  return { request, next: vi.fn(async () => nextResponse) };
}

describe('Pages middleware: missing hashed assets', () => {
  it('returns a plain 404 instead of the SPA HTML rewrite for missing /assets files', async () => {
    const ctx = context('/assets/Lab-oldhash.js', new Response('<!doctype html><html></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }));
    const res = await onRequest(ctx);
    expect(ctx.next).toHaveBeenCalledOnce();
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await res.text()).not.toContain('<html');
  });

  it('keeps real hashed JS/CSS assets untouched and supports HEAD', async () => {
    const asset = new Response('export default 1;', {
      status: 200,
      headers: { 'Content-Type': 'application/javascript' },
    });
    const res = await onRequest(context('/assets/Lab-current.js', asset));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/javascript');
    expect(await res.text()).toBe('export default 1;');

    const head = await onRequest(context('/assets/Lab-oldhash.js', new Response('<!doctype html>', {
      headers: { 'Content-Type': 'text/html' },
    }), 'HEAD'));
    expect(head.status).toBe(404);
    expect(await head.text()).toBe('');
  });

  it('lets SPA routes and fallback HTML pass through untouched', async () => {
    const html = new Response('<!doctype html><html></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    const res = await onRequest(context('/rooms/windows-practice', html));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(await res.text()).toContain('<html');
  });

  it('opts /assets/* into Functions via _routes.json', () => {
    const routes = JSON.parse(readFileSync(new URL('../../public/_routes.json', import.meta.url), 'utf8'));
    expect(routes.include).toContain('/assets/*');
  });
});
