// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { onRequestPost } from '../../functions/api/upload.js';

const ENV = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  R2_PUBLIC_URL: 'https://media.example.com/',
};

function fakeRequest({ token = 'tok', folder = 'avatars', file, admin = true } = {}) {
  const form = new Map([['folder', folder], ['file', file]]);
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return {
    headers,
    formData: async () => ({ get: (k) => form.get(k) }),
    _admin: admin,
  };
}

function makeEnv(overrides = {}) {
  const listed = overrides.listed || [
    { key: 'avatars/u1/new.png', uploaded: new Date('2026-01-05') },
    { key: 'avatars/u1/b.png', uploaded: new Date('2026-01-04') },
    { key: 'avatars/u1/c.png', uploaded: new Date('2026-01-03') },
    { key: 'avatars/u1/d.png', uploaded: new Date('2026-01-02') },
    { key: 'avatars/u1/e.png', uploaded: new Date('2026-01-01') },
  ];
  const MEDIA = {
    put: vi.fn(async () => {}),
    list: vi.fn(async () => ({ objects: listed })),
    delete: vi.fn(async () => {}),
  };
  return { ...ENV, MEDIA, ...overrides.env };
}

function mockFetch({ admin = true, user = { id: 'u1' }, userOk = true } = {}) {
  return vi.fn(async (url) => {
    if (String(url).includes('/auth/v1/user')) {
      return new Response(JSON.stringify(user), { status: userOk ? 200 : 401, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).includes('/rest/v1/rpc/is_admin')) {
      return new Response(JSON.stringify(admin), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

const png = (bytes = 10) => new File([new Uint8Array(bytes)], 'a.png', { type: 'image/png' });
const webp = (bytes = 10) => new File([new Uint8Array(bytes)], 'a.webp', { type: 'image/webp' });

describe('POST /api/upload', () => {
  let originalFetch;
  beforeEach(() => { originalFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('rejects a request without a bearer token', async () => {
    const res = await onRequestPost({ request: fakeRequest({ token: '' }), env: makeEnv() });
    expect(res.status).toBe(401);
    expect(globalThis.fetch).toBe(originalFetch);
  });

  it('rejects an invalid Supabase session', async () => {
    globalThis.fetch = mockFetch({ userOk: false });
    const res = await onRequestPost({ request: fakeRequest({ file: png() }), env: makeEnv() });
    expect(res.status).toBe(401);
  });

  it('reports exactly which runtime values are missing before touching R2', async () => {
    const env = makeEnv({ env: { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', R2_PUBLIC_URL: '' } });
    const res = await onRequestPost({ request: fakeRequest({ file: png() }), env });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('إعدادات خدمة رفع الملفات غير مكتملة');
    expect(body.error).toContain('SUPABASE_URL');
    expect(body.error).toContain('SUPABASE_ANON_KEY');
    expect(body.error).toContain('R2_PUBLIC_URL');
    expect(env.MEDIA.put).not.toHaveBeenCalled();
  });

  it('stores an avatar under avatars/<uid>/ and prunes only that user’s older objects (keeps newest 3)', async () => {
    globalThis.fetch = mockFetch({ user: { id: 'u1' } });
    const env = makeEnv();
    const res = await onRequestPost({ request: fakeRequest({ file: png() }), env });
    expect(res.status).toBe(201);
    const { url } = await res.json();

    // The key is namespaced by user id and the returned URL is public (no service key involved).
    const putKey = env.MEDIA.put.mock.calls[0][0];
    expect(putKey).toMatch(/^avatars\/u1\/[0-9a-f-]{36}\.png$/);
    expect(url).toBe(`https://media.example.com/${putKey}`);
    expect(env.MEDIA.put.mock.calls[0][2]).toEqual({ httpMetadata: { contentType: 'image/png', cacheControl: 'public, max-age=31536000, immutable' } });

    // Pruning is scoped to this user's prefix (never global avatars/), and keeps the 3 newest.
    expect(env.MEDIA.list).toHaveBeenCalledTimes(1);
    expect(env.MEDIA.list).toHaveBeenCalledWith({ prefix: 'avatars/u1/', limit: 1000 });
    expect(env.MEDIA.delete).toHaveBeenCalledWith(['avatars/u1/d.png', 'avatars/u1/e.png']);

    // The admin RPC is not even consulted for avatars.
    const rpcCalls = globalThis.fetch.mock.calls.filter(([u]) => String(u).includes('is_admin'));
    expect(rpcCalls).toHaveLength(0);
  });

  it('stores a WebP upload with a webp key and public URL', async () => {
    globalThis.fetch = mockFetch({ user: { id: 'u1' } });
    const env = makeEnv();
    const res = await onRequestPost({ request: fakeRequest({ file: webp() }), env });
    expect(res.status).toBe(201);
    const { url } = await res.json();
    expect(url).toMatch(/^https:\/\/media\.example\.com\/avatars\/u1\/[0-9a-f-]{36}\.webp$/);
    expect(env.MEDIA.put.mock.calls[0][2]).toEqual({ httpMetadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' } });
  });

  it('does not delete when the user has three or fewer avatars', async () => {
    globalThis.fetch = mockFetch();
    const env = makeEnv({ listed: [{ key: 'avatars/u1/a.png', uploaded: new Date('2026-01-01') }] });
    await onRequestPost({ request: fakeRequest({ file: png() }), env });
    expect(env.MEDIA.delete).not.toHaveBeenCalled();
  });

  it('denies non-admin uploads to content folders', async () => {
    globalThis.fetch = mockFetch({ admin: false });
    const env = makeEnv();
    const res = await onRequestPost({ request: fakeRequest({ folder: 'covers', file: png() }), env });
    expect(res.status).toBe(403);
    expect(env.MEDIA.put).not.toHaveBeenCalled();
  });

  it('allows admin uploads to covers/ and tasks/ without avatar pruning', async () => {
    globalThis.fetch = mockFetch({ admin: true });
    const env = makeEnv();
    const res = await onRequestPost({ request: fakeRequest({ folder: 'covers', file: png() }), env });
    expect(res.status).toBe(201);
    const { url } = await res.json();
    expect(url).toMatch(/^https:\/\/media\.example\.com\/covers\/[0-9a-f-]{36}\.png$/);
    expect(env.MEDIA.list).not.toHaveBeenCalled();
    expect(env.MEDIA.delete).not.toHaveBeenCalled();
  });

  it('maps path-like or unknown folders to misc (no directory traversal)', async () => {
    globalThis.fetch = mockFetch({ admin: true });
    const env = makeEnv();
    for (const folder of ['../avatars', 'avatars/u1/../covers', 'nope']) {
      const res = await onRequestPost({ request: fakeRequest({ folder, file: png() }), env });
      expect(res.status).toBe(201);
    }
    for (const [key] of env.MEDIA.put.mock.calls) expect(key).toMatch(/^misc\/[0-9a-f-]{36}\.png$/);
    expect(env.MEDIA.list).not.toHaveBeenCalled();
  });

  it('rejects unsupported image types and oversize files', async () => {
    globalThis.fetch = mockFetch();
    const env = makeEnv();
    const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
    expect((await onRequestPost({ request: fakeRequest({ file: svg }), env })).status).toBe(415);

    const twoMb = new File([new Uint8Array(2 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    expect((await onRequestPost({ request: fakeRequest({ file: twoMb }), env })).status).toBe(413);
    // 2MB is fine for admin content folders (limit 5MB) but not for avatars (limit 1MB)
    expect((await onRequestPost({ request: fakeRequest({ folder: 'misc', file: twoMb }), env })).status).toBe(201);

    const missing = new File(['x'], 'a.txt', { type: 'text/plain' });
    expect((await onRequestPost({ request: fakeRequest({ file: missing }), env })).status).toBe(415);
    expect(env.MEDIA.put).toHaveBeenCalledTimes(1);
  });
});
