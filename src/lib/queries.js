// Cached Supabase reads for stable/public data and the shared leaderboard RPC.
// User-specific progress reads (room_joins, task_completions, path_map, paths_overview,
// activity_calendar, badge_status, ...) are intentionally NOT cached here: they must always reflect
// the latest write for the signed-in learner.
import { supabase } from './supabase';
import { cachedQuery, invalidateCache } from './dataCache';

// TTLs (milliseconds)
export const TTL = {
  STATIC: 5 * 60_000, // levels, domains, specializations: almost never change
  CONTENT: 60_000, // published paths / modules / rooms / certificate settings
  RELEASES: 20_000, // room-release notifications: polled every 30s by the header bell
  LEADERBOARD: 10_000, // per-user short TTL; the server-side cache is refreshed at most every 30s
};

// Columns of the published-room catalogue shared by the landing page rooms tab and the dashboard.
const ROOM_CATALOG_COLS = 'id,slug,title,description,cover_url,difficulty,est_minutes,path_id,module_id,domain_id,domains(id,name_ar,slug),position,created_at,published,access_status';
// Publication is inherited down the catalogue tree: a path is public only when its specialization and
// that specialization's domain are published too. Admin reads bypass RLS, so filter explicitly as well.
const PATH_PARENT_COLS = 'specializations(id,published,domain_id,domains(id,published))';

const specIsPublic = (sp) => !!sp
  && sp.published !== false
  && (!sp.domain_id || (!!sp.domains && sp.domains.published !== false));
const pathIsPublic = (p) => !p?.specializations || specIsPublic(p.specializations);

export const getLevels = () =>
  cachedQuery('levels', TTL.STATIC, () => supabase.from('levels').select('*').order('level'));

export const getPublishedPaths = () =>
  cachedQuery('paths:published', TTL.CONTENT, async () => {
    const res = await supabase.from('paths')
      .select(`id,slug,name_ar,description,cover_url,difficulty,position,published,${PATH_PARENT_COLS}`)
      .eq('published', true).order('position');
    if (res.error || !Array.isArray(res.data)) return res;
    return { ...res, data: res.data.filter(pathIsPublic).map(({ specializations: _sp, ...p }) => p) };
  });

export const getRoadmapPaths = () =>
  cachedQuery('paths:roadmap', TTL.CONTENT, async () => {
    const res = await supabase.from('paths')
      .select('id,slug,name_ar,description,cover_url,certificate_url,difficulty,access_status,position,specializations(id,name_ar,is_foundation,published,domain_id,domains(id,name_ar,position,published))')
      .eq('published', true).order('position');
    if (res.error || !Array.isArray(res.data)) return res;
    return { ...res, data: res.data.filter(pathIsPublic) };
  });

export const getDomains = () =>
  cachedQuery('domains', TTL.STATIC, () =>
    supabase.from('domains').select('id,name_ar,position').eq('published', true));

export const getSpecializations = () =>
  cachedQuery('specializations', TTL.STATIC, async () => {
    const res = await supabase.from('specializations')
      .select('id,name_ar,is_foundation,published,domain_id,domains(id,name_ar,position,published)')
      .eq('published', true);
    if (res.error || !Array.isArray(res.data)) return res;
    return {
      ...res,
      data: res.data.filter(specIsPublic).map(({ published: _p, domain_id: _d, domains, ...sp }) => ({
        ...sp,
        ...(domains ? { domains: { id: domains.id, name_ar: domains.name_ar, position: domains.position } } : {}),
      })),
    };
  });

export const getRoomsCatalog = () =>
  cachedQuery('rooms:catalog', TTL.CONTENT, () =>
    supabase.from('rooms').select(ROOM_CATALOG_COLS).eq('published', true).order('position'));

// Latest released (published) rooms for the header notifications bell.
// Fetches only the newest NOTIF_LIMIT rows and only the columns rendered in the dropdown
// so Postgres can satisfy it from the covering partial index `rooms_releases_feed_idx` (migration 078).
export const NOTIF_LIMIT = 8;
export const getRoomReleases = (limit = NOTIF_LIMIT) =>
  cachedQuery(`rooms:releases:${limit}`, TTL.RELEASES, () =>
    supabase.from('rooms')
      .select('id,slug,title,published_at,created_at')
      .eq('published', true)
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(limit));

export const getModulePaths = () =>
  cachedQuery('modules:paths', TTL.CONTENT, async () => {
    const res = await supabase.from('paths').select(`id,slug,name_ar,position,${PATH_PARENT_COLS}`).eq('published', true);
    if (res.error || !Array.isArray(res.data)) return res;
    return { ...res, data: res.data.filter(pathIsPublic).map(({ specializations: _sp, ...p }) => p) };
  });

export const getPublishedModules = () =>
  cachedQuery('modules:published', TTL.CONTENT, () =>
    supabase.from('modules').select('id,slug,title,description,cover_url,position,path_id').eq('published', true).order('position'));

export const getModuleRooms = () =>
  cachedQuery('modules:rooms', TTL.CONTENT, () =>
    supabase.from('rooms').select('id,module_id,difficulty,position').eq('published', true));

// A shared module can point at an unpublished/deleted path via modules.path_id while still
// living in published paths through module_paths (which is what path_map serves). The Modules
// list must follow module_paths so such a module is not dropped from the catalogue.
export const getModulePathLinks = () =>
  cachedQuery('modules:path-links', TTL.CONTENT, () =>
    supabase.from('module_paths').select('module_id,path_id,position').order('position'));

// The leaderboard RPC result includes a per-caller "me" row, so the cache key includes the caller id
// (or "anon"). Short TTL keeps the UI responsive without serving noticeably stale rankings; the
// server also expires its snapshot every 30 seconds.
export const getLeaderboard = (period, limit, userId) =>
  cachedQuery(`leaderboard:${userId || 'anon'}:${period}:${limit}`, TTL.LEADERBOARD, () =>
    supabase.rpc('leaderboard', { p_period: period, p_limit: limit }));

export const invalidateLeaderboard = () => invalidateCache('leaderboard:');
