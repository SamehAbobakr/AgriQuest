// Thin PostgREST / GoTrue helpers with consistent headers, tags and status checks.
import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, DEBUG } from '../config.js';

function authHeaders(token, extra) {
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: 'Bearer ' + (token || SUPABASE_ANON_KEY),
    Accept: 'application/json',
  };
  if (extra) {
    for (const k in extra) headers[k] = extra[k];
  }
  return headers;
}

function requireSupabase() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set with -e for this flow');
  }
}

function tag(tags) {
  return Object.assign({}, tags || {});
}

/** GET /rest/v1/<path> (path includes the query string). */
export function restGet(path, token, tags) {
  requireSupabase();
  const res = http.get(SUPABASE_URL + '/rest/v1/' + path, {
    headers: authHeaders(token, tags && tags.prefer ? { Prefer: tags.prefer } : null),
    tags: tag(tags),
  });
  maybeDebug(res, tags);
  return res;
}

/** POST /rest/v1/rpc/<fn> with a JSON body (use {} for no-argument functions). */
export function rpc(name, body, token, tags) {
  requireSupabase();
  const res = http.post(SUPABASE_URL + '/rest/v1/rpc/' + name, JSON.stringify(body || {}), {
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    tags: tag(Object.assign({ rpc: name }, tags || {})),
  });
  maybeDebug(res, tags);
  return res;
}

/** GET an app page (Cloudflare Pages). */
export function page(path, tags) {
  const res = http.get(BASE_URL + path, {
    headers: { Accept: 'text/html,application/xhtml+xml' },
    tags: tag(Object.assign({ page: path }, tags || {})),
  });
  maybeDebug(res, tags);
  return res;
}

/** GET a static asset. */
export function asset(path, tags) {
  const res = http.get(BASE_URL + path, { tags: tag(Object.assign({ asset: path }, tags || {})) });
  maybeDebug(res, tags);
  return res;
}

/** Forward a GoTrue request (token endpoint, /user, ...). */
export function gotrue(method, path, body, token, tags) {
  requireSupabase();
  const params = { headers: authHeaders(token, { 'Content-Type': 'application/json' }), tags: tag(tags) };
  const url = SUPABASE_URL + '/auth/v1/' + path;
  const res = method === 'POST'
    ? http.post(url, JSON.stringify(body || {}), params)
    : http.get(url, params);
  maybeDebug(res, tags);
  return res;
}

/** Fire several REST GETs concurrently within a VU (mimics a page firing its queries in parallel). */
export function restBatch(paths, token, tags) {
  requireSupabase();
  const requests = paths.map((p) => ({
    method: 'GET',
    url: SUPABASE_URL + '/rest/v1/' + (typeof p === 'string' ? p : p.path),
    params: {
      headers: authHeaders(token),
      tags: tag(Object.assign({ batch_item: typeof p === 'string' ? p.split('?')[0] : p.path.split('?')[0] }, tags || {})),
    },
  }));
  return http.batch(requests);
}

/** Fire several RPC POSTs concurrently within a VU. */
export function rpcBatch(calls, token, tags) {
  requireSupabase();
  const requests = calls.map((c) => ({
    method: 'POST',
    url: SUPABASE_URL + '/rest/v1/rpc/' + c.name,
    body: JSON.stringify(c.body || {}),
    params: { headers: authHeaders(token, { 'Content-Type': 'application/json' }), tags: tag(tags) },
  }));
  return http.batch(requests);
}

/** Status check with a readable label. Returns true when the request is 2xx. */
export function ok(res, label) {
  return check(res, {
    [label + ' 2xx']: (r) => r.status >= 200 && r.status < 300,
  });
}

/** JSON field check that tolerates non-JSON / error responses. */
export function hasJson(res, label, probe) {
  let body = null;
  try { body = res.json(); } catch (e) { body = null; }
  return check(res, {
    [label + ' valid JSON']: () => body !== null,
    [label + ' shape']: () => (probe ? probe(body) : true),
  });
}

function maybeDebug(res, tags) {
  if (!DEBUG || __ITER !== 0 || __VU !== 1) return;
  const name = tags && tags.flow ? tags.flow : 'request';
  console.log('[k6-debug] ' + name + ' -> ' + res.status + ' (' + res.url + ') ' + String(res.body || '').slice(0, 300));
}

export function thinkTime() {
  const min = Number(__ENV.K6_THINK_MIN || 1);
  const max = Number(__ENV.K6_THINK_MAX || 3);
  return min + Math.random() * Math.max(0, max - min);
}
