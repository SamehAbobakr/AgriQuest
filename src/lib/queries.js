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
  LEADERBOARD: 10_000, // per-user short TTL; the server-side cache is refreshed at most every 30s
};

// Columns of the published-room catalogue shared by the landing page rooms tab and the dashboard.
const ROOM_CATALOG_COLS = 'id,slug,title,description,cover_url,difficulty,est_minutes,path_id,position,created_at,published';

export const getLevels = () =>
  cachedQuery('levels', TTL.STATIC, () => supabase.from('levels').select('*').order('level'));

export const getPublishedPaths = () =>
  cachedQuery('paths:published', TTL.CONTENT, () =>
    supabase.from('paths').select('id,slug,name_ar,description,cover_url,difficulty,position,published').eq('published', true).order('position'));

export const getRoadmapPaths = () =>
  cachedQuery('paths:roadmap', TTL.CONTENT, () =>
    supabase.from('paths')
      .select('id,slug,name_ar,description,cover_url,certificate_url,difficulty,access_status,position,specializations(id,name_ar,is_foundation,domains(id,name_ar,position))')
      .eq('published', true).order('position'));

export const getDomains = () =>
  cachedQuery('domains', TTL.STATIC, () => supabase.from('domains').select('id,name_ar,position'));

export const getSpecializations = () =>
  cachedQuery('specializations', TTL.STATIC, () =>
    supabase.from('specializations').select('id,name_ar,is_foundation,domains(id,name_ar,position)'));

export const getRoomsCatalog = () =>
  cachedQuery('rooms:catalog', TTL.CONTENT, () =>
    supabase.from('rooms').select(ROOM_CATALOG_COLS).eq('published', true).order('position'));

export const getModulePaths = () =>
  cachedQuery('modules:paths', TTL.CONTENT, () =>
    supabase.from('paths').select('id,slug,name_ar,position').eq('published', true));

export const getPublishedModules = () =>
  cachedQuery('modules:published', TTL.CONTENT, () =>
    supabase.from('modules').select('id,slug,title,description,cover_url,position,path_id').eq('published', true).order('position'));

// A module can belong to several paths (module_paths, migration 042); each link has its own position in that path.
export const getModuleLinks = () =>
  cachedQuery('modules:links', TTL.CONTENT, () =>
    supabase.from('module_paths').select('module_id,path_id,position'));

export const getModuleRooms = () =>
  cachedQuery('modules:rooms', TTL.CONTENT, () =>
    supabase.from('rooms').select('id,module_id,difficulty,position').eq('published', true));

// The leaderboard RPC result includes a per-caller "me" row, so the cache key includes the caller id
// (or "anon"). Short TTL keeps the UI responsive without serving noticeably stale rankings; the
// server also expires its snapshot every 30 seconds.
export const getLeaderboard = (period, limit, userId) =>
  cachedQuery(`leaderboard:${userId || 'anon'}:${period}:${limit}`, TTL.LEADERBOARD, () =>
    supabase.rpc('leaderboard', { p_period: period, p_limit: limit }));

export const invalidateLeaderboard = () => invalidateCache('leaderboard:');
