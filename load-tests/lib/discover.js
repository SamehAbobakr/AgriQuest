// setup()-time content discovery: find real published rooms/paths/modules/tasks so read flows hit
// real content without hard-coded ids. Falls back to env overrides and degrades to empty arrays.
import { restGet, ok } from './client.js';

export function discover() {
  const ctx = {
    rooms: [], paths: [], modules: [], tasks: [], questions: [],
    roomSlug: __ENV.ROOM_SLUG || '', pathSlug: __ENV.PATH_SLUG || '',
  };
  try {
    const roomsRes = restGet('rooms?select=id,slug,path_id,title&published=eq.true&order=position.asc&limit=20', null, { flow: 'setup' });
    if (ok(roomsRes, 'discover rooms')) {
      const rooms = roomsRes.json() || [];
      ctx.rooms = rooms;
      if (!ctx.roomSlug && rooms.length) ctx.roomSlug = rooms[0].slug;
    }
    const pathsRes = restGet('paths?select=id,slug,name_ar&published=eq.true&order=position.asc&limit=10', null, { flow: 'setup' });
    if (ok(pathsRes, 'discover paths')) {
      ctx.paths = pathsRes.json() || [];
      if (!ctx.pathSlug && ctx.paths.length) ctx.pathSlug = ctx.paths[0].slug;
    }
    const modsRes = restGet('modules?select=id,slug,title,path_id&published=eq.true&order=position.asc&limit=10', null, { flow: 'setup' });
    if (ok(modsRes, 'discover modules')) ctx.modules = modsRes.json() || [];

    const tasksRes = restGet('tasks?select=id,room_id,kind,position&order=position.asc&limit=100', null, { flow: 'setup' });
    if (ok(tasksRes, 'discover tasks')) ctx.tasks = tasksRes.json() || [];
    const qRes = restGet('task_questions?select=id,task_id,kind&limit=100', null, { flow: 'setup' });
    if (ok(qRes, 'discover task_questions')) ctx.questions = qRes.json() || [];
  } catch (e) {
    console.warn('discovery skipped: ' + e.message);
  }

  // Prefer a room that actually has tasks for the room / task flows.
  const withTasks = ctx.rooms.filter((r) => ctx.tasks.some((t) => t.room_id === r.id));
  ctx.primaryRoom = withTasks.length ? withTasks[0] : (ctx.rooms[0] || null);
  ctx.roomSlug = __ENV.ROOM_SLUG || (ctx.primaryRoom ? ctx.primaryRoom.slug : ctx.roomSlug);
  return ctx;
}

export function pick(arr) {
  return arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;
}
