// Reusable journey steps shared by the 10 individual flows and the mixed journey.
// Every step names its checks after the flow so `k6 run --summary-export` can be broken down per flow.
import { check } from 'k6';
import {
  rpc, page, asset, gotrue, restBatch, rpcBatch, ok, hasJson, thinkTime,
} from './client.js';
import { currentSession, requireAuthConfig, userIndexForVU, usernameFor } from './auth.js';
import { pick } from './discover.js';

function enc(v) { return encodeURIComponent(String(v)); }
function each2xx(results, label) {
  let all = true;
  for (let i = 0; i < results.length; i++) {
    if (!ok(results[i], label + '[' + i + ']')) all = false;
  }
  return all;
}

// ---------------------------------------------------------------------------------------------
// 01 - Page delivery: HTML shell, hashed JS/CSS bundles referenced by it, and an SPA fallback route.
// ---------------------------------------------------------------------------------------------
function header(res, name) {
  const h = res.headers || {};
  const want = name.toLowerCase();
  for (const k in h) {
    if (String(k).toLowerCase() === want) return String(h[k]);
  }
  return '';
}

export function stepPageDelivery() {
  const tags = { flow: 'page-delivery' };
  // Cache-header assertions only apply on Cloudflare Pages (set EXPECT_PAGES_HEADERS=true); `vite preview` does
  // not read public/_headers, so they are skipped there instead of producing false failures.
  const expectHeaders = __ENV.EXPECT_PAGES_HEADERS === 'true';
  const home = page('/', tags);
  ok(home, 'GET /');
  check(home, {
    'home is HTML 200 with #root': (r) => r.status === 200 && String(r.body).indexOf('id="root"') >= 0,
  });
  if (expectHeaders) {
    check(home, {
      'home revalidates (max-age=0)': (r) => header(r, 'Cache-Control').indexOf('max-age=0') >= 0,
      'nosniff header present': (r) => header(r, 'X-Content-Type-Options').toLowerCase() === 'nosniff',
    });
    check(home, { 'home is RTL Arabic': (r) => String(r.body).indexOf('dir="rtl"') >= 0 && String(r.body).indexOf('lang="ar"') >= 0 });
  }
  const assets = [];
  const re = /\/assets\/[A-Za-z0-9_.-]+\.(?:js|css)/g;
  let m;
  const html = String(home.body || '');
  while ((m = re.exec(html)) !== null) {
    if (assets.indexOf(m[0]) < 0) assets.push(m[0]);
  }
  for (let i = 0; i < assets.length && i < 5; i++) {
    const a = asset(assets[i], tags);
    ok(a, 'GET ' + assets[i]);
    if (expectHeaders && /\.js$/.test(assets[i])) {
      check(a, { 'hashed JS is immutable-cached': (r) => header(r, 'Cache-Control').indexOf('immutable') >= 0 });
    }
  }
  const routes = ['/paths', '/learn?tab=modules', '/leaderboard', '/verify', '/privacy'];
  const route = routes[Math.floor(Math.random() * routes.length)];
  const r = page(route, tags);
  ok(r, 'GET ' + route);
  check(r, { 'SPA fallback returns the shell': (x) => x.status === 200 && String(x.body).indexOf('id="root"') >= 0 });
  return assets.length;
}

// ---------------------------------------------------------------------------------------------
// 02 - Anonymous reading: what a visitor's first page load fetches (landing / paths / pages without login).
// ---------------------------------------------------------------------------------------------
export function stepAnonCatalog(ctx) {
  const tags = { flow: 'anon-reading' };
  const rest = restBatch([
    { path: 'rooms?select=id,slug,title,description,cover_url,difficulty,est_minutes,path_id,position&published=eq.true&order=position.asc' },
    { path: 'paths?select=id,slug,name_ar,description,cover_url,difficulty,position,specializations(id,name_ar,is_foundation,domains(id,name_ar,position))&published=eq.true&order=position.asc' },
    { path: 'modules?select=id,slug,title,description,cover_url,position,path_id&published=eq.true&order=position.asc' },
    { path: 'levels?select=*&order=level.asc' },
    { path: 'domains?select=id,name_ar,position' },
  ], null, tags);
  each2xx(rest, 'anon read');
  for (let i = 0; i < rest.length; i++) hasJson(rest[i], 'anon read ' + i, (b) => Array.isArray(b));

  const calls = [{ name: 'paths_overview', body: {} }];
  if (ctx && ctx.pathSlug) calls.push({ name: 'path_map', body: { p_slug: ctx.pathSlug } });
  const rpcs = rpcBatch(calls, null, tags);
  each2xx(rpcs, 'anon rpc');
  hasJson(rpcs[0], 'anon paths_overview', (b) => Array.isArray(b));
  if (rpcs[1]) hasJson(rpcs[1], 'anon path_map', (b) => b && b.path && Array.isArray(b.rooms));

  const lb = rpc('leaderboard', { p_period: pick(['weekly', 'monthly', 'overall']), p_limit: 50 }, null, { flow: 'anon-reading' });
  ok(lb, 'anon leaderboard');
  hasJson(lb, 'anon leaderboard', (b) => b && Array.isArray(b.rows));
}

// ---------------------------------------------------------------------------------------------
// 03 - Auth: token grant/refresh + /auth/v1/user (the cost every signed-in session pays).
// ---------------------------------------------------------------------------------------------
export function stepAuth() {
  requireAuthConfig('auth flow');
  const tags = { flow: 'auth' };
  const s = currentSession();
  check(null, { 'session obtained': () => !!(s && s.token) });
  if (!s) return;
  const res = gotrue('GET', 'user', null, s.token, tags);
  ok(res, 'GET /auth/v1/user');
  let body = null; try { body = res.json(); } catch (e) { body = null; }
  check(res, { 'auth user matches session': () => !!(body && body.id && s.user && body.id === s.user.id) });
}

// ---------------------------------------------------------------------------------------------
// 04 - Profile: own row, public profile card, followers/following counts, follow state.
// ---------------------------------------------------------------------------------------------
export function stepProfile(ctx) {
  requireAuthConfig('profile flow');
  const tags = { flow: 'profile' };
  const s = currentSession();
  if (!s) { check(null, { 'profile session': () => false }); return; }
  const uid = s.user.id;
  const username = (ctx && ctx.username) || usernameFor(s);
  const rest = restBatch([
    { path: 'profiles?select=*&id=eq.' + enc(uid) },
    { path: 'profiles?select=id,username,full_name,avatar_url,links,xp,level,created_at&username=eq.' + enc(username) },
    { path: 'follows?select=following_id,follower_id,created_at&or=(follower_id.eq.' + enc(uid) + ',following_id.eq.' + enc(uid) + ')&limit=100' },
    { path: 'badges?select=id,name_ar,icon,rarity,category,condition_type,threshold&order=position.asc' },
  ], s.token, tags);
  each2xx(rest, 'profile read');
  const me = rest[0].json();
  check(rest[0], { 'own profile row returned': () => Array.isArray(me) && me.length === 1 && me[0].id === uid });
  hasJson(rest[1], 'public profile', (b) => Array.isArray(b) && b.length <= 1);
}

// ---------------------------------------------------------------------------------------------
// 05 - Paths & modules: catalogue pages and the learner's path map / overview.
// ---------------------------------------------------------------------------------------------
export function stepPathsModules(ctx, session) {
  const tags = { flow: 'paths-modules' };
  const token = session ? session.token : null;
  const slug = (ctx && ctx.pathSlug) || '';
  const rest = restBatch([
    { path: 'paths?select=id,slug,name_ar,description,cover_url,difficulty,position,specializations(id,name_ar,is_foundation,domains(id,name_ar,position))&published=eq.true&order=position.asc' },
    { path: 'modules?select=id,slug,title,description,cover_url,position,path_id&published=eq.true&order=position.asc' },
    { path: 'rooms?select=id,module_id,difficulty,position&published=eq.true' },
    { path: 'specializations?select=id,name_ar,is_foundation,domains(id,name_ar,position)' },
  ], token, tags);
  each2xx(rest, 'catalog read');
  const calls = [{ name: 'paths_overview', body: {} }];
  if (slug) calls.push({ name: 'path_map', body: { p_slug: slug } });
  const rpcs = rpcBatch(calls, token, tags);
  each2xx(rpcs, 'paths rpc');
  hasJson(rpcs[0], 'paths_overview', (b) => Array.isArray(b));
  if (rpcs[1]) hasJson(rpcs[1], 'path_map', (b) => b && b.path && Array.isArray(b.rooms) && Array.isArray(b.modules));
  const overview = rpcs[0].json();
  if (Array.isArray(overview) && overview.length) {
    check(rpcs[0], { 'overview rows carry counts': (b) => Array.isArray(b) && typeof b[0].rooms_total === 'number' && typeof b[0].rooms_done === 'number' });
  }
}

// ---------------------------------------------------------------------------------------------
// 06 - Tasks & questions: the room page data (room + embedded tasks, questions, answers, status).
// ---------------------------------------------------------------------------------------------
export function stepTasksQuestions(ctx, session) {
  const tags = { flow: 'tasks-questions' };
  const room = (ctx && ctx.primaryRoom) || null;
  const slug = (ctx && ctx.roomSlug) || (room && room.slug) || '';
  if (!slug) { check(null, { 'room discovered': () => false }); return; }
  const token = session ? session.token : null;
  const tasks = (ctx && ctx.tasks ? ctx.tasks.filter((t) => !room || t.room_id === room.id) : []).slice(0, 20);
  const ids = tasks.map((t) => t.id);

  const paths = [
    'rooms?select=id,slug,title,description,cover_url,difficulty,est_minutes,completion_points,path_id,module_id,position,tasks(id,position,title,body,kind,points,hint,image_url,links,lab_type,lab_config,main_answer),paths(slug,name_ar)&slug=eq.' + enc(slug) + '&published=eq.true',
    ids.length ? 'task_questions?select=id,task_id,position,prompt,hint,placeholder,kind&task_id=in.(' + ids.join(',') + ')&order=position.asc' : 'task_questions?select=id&limit=1',
  ];
  const calls = [];
  if (token) {
    paths.push('room_joins?select=*&room_id=eq.' + enc(room ? room.id : '00000000-0000-0000-0000-000000000000'));
    paths.push('task_completions?select=task_id');
    paths.push('question_completions?select=question_id,answer');
    if (room) calls.push({ name: 'room_status', body: { p_room: room.id } });
    calls.push({ name: 'my_answers', body: { p_room: room ? room.id : '00000000-0000-0000-0000-000000000000' } });
  }
  const rest = restBatch(paths, token, tags);
  each2xx(rest, 'room read');
  const roomRows = rest[0].json();
  check(rest[0], { 'room found with tasks array': () => Array.isArray(roomRows) && roomRows.length === 1 && Array.isArray(roomRows[0].tasks) });
  hasJson(rest[1], 'task questions', (b) => Array.isArray(b));
  if (token) {
    const rpcs = rpcBatch(calls, token, tags);
    each2xx(rpcs, 'room rpc');
    hasJson(rpcs[0], 'room_status', (b) => b === null || typeof b === 'object');
  }
}

// ---------------------------------------------------------------------------------------------
// 07 - Leaderboard: cached RPC across the three periods and limits (anon + signed-in callers).
// ---------------------------------------------------------------------------------------------
export function stepLeaderboard(session) {
  const tags = { flow: 'leaderboard' };
  const combos = [['weekly', 50], ['monthly', 50], ['overall', 100]];
  const calls = combos.map((c) => ({ name: 'leaderboard', body: { p_period: c[0], p_limit: c[1] } }));
  const token = session ? session.token : null;
  const rpcs = rpcBatch(calls, token, tags);
  for (let i = 0; i < rpcs.length; i++) {
    ok(rpcs[i], 'leaderboard ' + combos[i][0]);
    hasJson(rpcs[i], 'leaderboard ' + combos[i][0], (b) => b && Array.isArray(b.rows) && typeof b.rows.length === 'number');
    const b = rpcs[i].json();
    if (b && Array.isArray(b.rows) && b.rows.length) {
      check(rpcs[i], {
        ['leaderboard ' + combos[i][0] + ' rows ranked']: () => b.rows[0].rnk === 1 && typeof b.rows[0].pts === 'number',
        ['leaderboard ' + combos[i][0] + ' within limit']: () => b.rows.length <= combos[i][1],
      });
    }
  }
  const period = combos[Math.floor(Math.random() * combos.length)][0];
  const one = rpc('leaderboard', { p_period: period, p_limit: 50 }, token, tags);
  ok(one, 'leaderboard single ' + period);
  hasJson(one, 'leaderboard single ' + period, (b) => b && Array.isArray(b.rows));
}

// ---------------------------------------------------------------------------------------------
// 08 - Progress: dashboard's learner-specific data (overview, calendar, badges, certs, joins, saved).
// ---------------------------------------------------------------------------------------------
export function stepProgress() {
  requireAuthConfig('progress flow');
  const tags = { flow: 'progress' };
  const s = currentSession();
  if (!s) { check(null, { 'progress session': () => false }); return; }
  const rpcs = rpcBatch([
    { name: 'paths_overview', body: {} },
    { name: 'activity_calendar', body: {} },
    { name: 'badge_status', body: {} },
    { name: 'my_certificates', body: {} },
  ], s.token, tags);
  each2xx(rpcs, 'progress rpc');
  hasJson(rpcs[0], 'paths_overview', (b) => Array.isArray(b));
  hasJson(rpcs[1], 'activity_calendar', (b) => b === null || (typeof b === 'object' && Array.isArray(b.days)));
  hasJson(rpcs[2], 'badge_status', (b) => Array.isArray(b));
  hasJson(rpcs[3], 'my_certificates', (b) => Array.isArray(b));

  const rest = restBatch([
    { path: 'room_joins?select=joined_at,completed_at,rooms(id,slug,title,description,cover_url,difficulty,est_minutes,path_id,position,created_at,published)&order=joined_at.desc' },
    { path: 'saved_rooms?select=room_id,created_at,rooms(id,slug,title,description,cover_url,difficulty,est_minutes,path_id,position,created_at,published)&order=created_at.desc' },
  ], s.token, tags);
  each2xx(rest, 'progress rest');
  hasJson(rest[0], 'room_joins', (b) => Array.isArray(b));
  hasJson(rest[1], 'saved_rooms', (b) => Array.isArray(b));
}

// ---------------------------------------------------------------------------------------------
// 09 - Submissions (synthetic/staging only): join, submit an answer, assert no duplicate points,
//      and verify anonymous callers are rejected. Requires WRITE_TESTS=true and synthetic data.
// ---------------------------------------------------------------------------------------------
export function stepSubmissions(ctx) {
  requireAuthConfig('submissions flow');
  const s = currentSession();
  if (!s) { check(null, { 'submission session': () => false }); return; }
  const roomId = __ENV.LOADTEST_ROOM_ID || '';
  const roomSlug = __ENV.LOADTEST_ROOM_SLUG || (ctx && ctx.roomSlug) || '';
  let taskIds = String(__ENV.LOADTEST_TASK_IDS || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!taskIds.length && ctx && ctx.tasks) {
    taskIds = ctx.tasks.filter((t) => t.kind !== 'lab' && t.kind !== 'flag').slice(0, 5).map((t) => t.id);
  }
  if (!roomId || !roomSlug || !taskIds.length) {
    check(null, { 'write-flow synthetic data configured': () => false });
    return;
  }

  // 1) Anonymous callers must never be able to submit (RLS / auth.uid() guard inside submit_answer).
  const anon = rpc('submit_answer', { p_task: taskIds[0], p_answer: 'anon-attempt' }, null, { flow: 'submissions', step: 'anon-rejected' });
  check(anon, { 'anon submit_answer rejected (401/403/400)': (r) => r.status === 401 || r.status === 403 || r.status === 400 });
  check(anon, { 'anon rejection is not a 5xx': (r) => r.status < 500 });

  // 2) Join is idempotent: calling it again for an already-joined user succeeds without extra points.
  const join = rpc('join_room', { p_room: roomId }, s.token, { flow: 'submissions', step: 'join' });
  ok(join, 'join_room');

  // 3) Submit an answer to the VU's task. A first correct answer awards points once; repeats return 0.
  const idx = userIndexForVU();
  const taskId = taskIds[idx % taskIds.length];
  const alreadyKey = 'submitted:' + taskId;
  const wasSubmitted = !!(s[alreadyKey]);
  const answer = __ENV.LOADTEST_ANSWER || ('loadtest-' + __VU);
  const res = rpc('submit_answer', { p_task: taskId, p_answer: answer }, s.token, { flow: 'submissions', step: 'submit_answer' });
  ok(res, 'submit_answer');
  let body = null; try { body = res.json(); } catch (e) { body = null; }
  check(res, {
    'submit_answer returns JSON result': () => !!(body && typeof body === 'object' && typeof body.correct === 'boolean'),
  });
  if (body && wasSubmitted) {
    check(res, { 'repeat submission awards no extra points': () => body.points === 0 });
  }
  s[alreadyKey] = true;
}

// ---------------------------------------------------------------------------------------------
// Mixed journey: weighted realistic session mixing browsing, room work, leaderboard, progress and
// (only when WRITE_TESTS=true) submissions. Used by the progressive 10 -> 1000 VU test.
// ---------------------------------------------------------------------------------------------
export function stepMixed(ctx) {
  const r = Math.random() * 100;
  const authReady = Number(__ENV.LOADTEST_USERS || 0) > 0 && __ENV.LOADTEST_PASSWORD;
  if (r < 18) {
    stepPageDelivery();
  } else if (r < 38) {
    stepAnonCatalog(ctx);
  } else if (r < 58) {
    const s = authReady ? currentSession() : null;
    stepTasksQuestions(ctx, s);
  } else if (r < 74) {
    const s = authReady ? currentSession() : null;
    stepLeaderboard(s);
  } else if (r < 92) {
    if (authReady) stepProgress();
    else stepAnonCatalog(ctx);
  } else if (__ENV.WRITE_TESTS === 'true' && authReady) {
    stepSubmissions(ctx);
  } else {
    stepPathsModules(ctx, authReady ? currentSession() : null);
  }
}

export function pause() {
  // k6 exposes sleep globally; kept in one place so tests can reason about think time.
  return thinkTime();
}
