// AgriQuest Capability Score — a 0–100 growth index inspired by TryHackMe's Capability Score.
// It is computed entirely in the browser from existing reads (activity_calendar, own room_joins,
// published rooms and published paths), so no database/schema change is required.
//
// Four equally weighted dimensions:
//   الاتساق (Consistency)  — recent activity + current streak
//   الصلة   (Relevance)    — focus on one primary path + progress through it
//   التنوع  (Versatility)  — spread across paths, specializations and domains
//   العمق   (Depth)        — finishing what you start + volume of completed rooms

export const CAP_DIMS = [
  { key: 'consistency', label: 'الاتساق' },
  { key: 'relevance', label: 'الصلة' },
  { key: 'versatility', label: 'التنوع' },
  { key: 'depth', label: 'العمق' },
];

export const CAP_HINTS = {
  consistency: 'أكثر مجال يحتاج إلى تطوير الآن. أنجز غرفة قصيرة اليوم لتقوية سلسلتك.',
  relevance: 'أكثر مجال يحتاج إلى تطوير الآن. أكمل الغرفة التالية في مسارك الأساسي.',
  versatility: 'أكثر مجال يحتاج إلى تطوير الآن. استكشف غرفة من تخصص أو مجال مختلف.',
  depth: 'أكثر مجال يحتاج إلى تطوير الآن. أكمل غرفة انضممت إليها ولم تُنهِها بعد.',
};

const DAY = 86_400_000;
const clamp01 = (n) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const pct = (n) => Math.round(clamp01(n) * 100);
const parseDay = (s) => {
  if (!s) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) ? t : null;
};
const byPosition = (a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.est_minutes ?? 0) - (b.est_minutes ?? 0);

export function computeCapability({ cal, joins, rooms, paths } = {}) {
  const roomList = Array.isArray(rooms) ? rooms : [];
  const pathList = Array.isArray(paths) ? paths : [];
  const roomById = new Map(roomList.map((r) => [r.id, r]));
  const pathById = new Map(pathList.map((p) => [p.id, p]));
  const roomPath = (r) => (r?.path_id ? pathById.get(r.path_id) : null);

  const joinList = Array.isArray(joins) ? joins : [];
  const joinedKnown = joinList.filter((j) => roomById.has(j.room_id));
  const completedJoins = joinedKnown.filter((j) => j.completed_at);
  const completedIds = new Set(completedJoins.map((j) => j.room_id));
  const completedRooms = [...completedIds].map((id) => roomById.get(id)).filter(Boolean);

  // 1) Consistency: active days in the last 30 days (60%) + current streak (40%).
  const streak = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) };
  const today = parseDay(cal?.today);
  const active30 = today == null ? 0 : (cal?.days || []).filter((d) => {
    const t = parseDay(d.day);
    return t != null && t <= today && t > today - 30 * DAY && (d.actions || 0) > 0;
  }).length;
  const consistency = pct(0.6 * clamp01(active30 / 16) + 0.4 * clamp01(streak.cur / 10));

  // 2) Relevance: primary path = published path with the most completed rooms.
  const doneByPath = new Map();
  for (const r of completedRooms) if (r.path_id && pathById.has(r.path_id)) doneByPath.set(r.path_id, (doneByPath.get(r.path_id) || 0) + 1);
  const primary = [...doneByPath.entries()].sort((a, b) =>
    b[1] - a[1] || (pathById.get(a[0])?.position ?? 0) - (pathById.get(b[0])?.position ?? 0))[0];
  const primaryPathId = primary ? primary[0] : null;
  const primaryDone = primary ? primary[1] : 0;
  const primaryRooms = primaryPathId
    ? roomList.filter((r) => r.path_id === primaryPathId).sort(byPosition)
    : [];
  const relevance = completedRooms.length
    ? pct(0.6 * clamp01(primaryDone / completedRooms.length) + 0.4 * clamp01(primaryRooms.length ? primaryDone / primaryRooms.length : 0))
    : 0;

  // 3) Versatility: paths / specializations / domains touched by completed rooms.
  const donePaths = new Set();
  const doneSpecs = new Set();
  const doneDomains = new Set();
  for (const r of completedRooms) {
    const p = roomPath(r);
    if (!p) continue;
    donePaths.add(p.id);
    if (p.specializations?.id) doneSpecs.add(p.specializations.id);
    if (p.specializations?.domains?.id) doneDomains.add(p.specializations.domains.id);
  }
  const allSpecs = new Set();
  const allDomains = new Set();
  for (const p of pathList) {
    if (p.specializations?.id) allSpecs.add(p.specializations.id);
    if (p.specializations?.domains?.id) allDomains.add(p.specializations.domains.id);
  }
  const spread = (covered, total, target) => (total > 0 ? clamp01(covered / Math.min(target, total)) : 0);
  const versatility = pct(
    0.4 * spread(donePaths.size, pathList.length, 4)
    + 0.3 * spread(doneSpecs.size, allSpecs.size, 3)
    + 0.3 * spread(doneDomains.size, allDomains.size, 2),
  );

  // 4) Depth: completion rate of joined rooms (50%) + volume of completed rooms (50%).
  const joinedCount = joinedKnown.length;
  const completedCount = completedJoins.length;
  const depth = pct(0.5 * clamp01(joinedCount ? completedCount / joinedCount : 0) + 0.5 * clamp01(completedCount / 12));

  const dims = { consistency, relevance, versatility, depth };
  const weakKey = CAP_DIMS.map((d) => d.key)
    .reduce((a, b) => (dims[b] < dims[a] ? b : a), CAP_DIMS[0].key);
  const score = Math.round((consistency + relevance + versatility + depth) / 4);

  // Suggested next room for the weakest dimension (based on the learner's real remaining rooms).
  const openRooms = roomList.filter((r) => r?.slug && !completedIds.has(r.id));
  const quickest = [...openRooms].sort((a, b) => (a.est_minutes ?? 999) - (b.est_minutes ?? 999) || byPosition(a, b))[0] || null;
  let next = null;
  if (openRooms.length) {
    if (weakKey === 'consistency') {
      next = quickest;
    } else if (weakKey === 'relevance') {
      next = primaryRooms.find((r) => !completedIds.has(r.id))
        || openRooms.filter((r) => r.path_id === primaryPathId).sort(byPosition)[0]
        || quickest;
    } else if (weakKey === 'versatility') {
      const weight = (r) => {
        const p = roomPath(r);
        if (!p) return -1;
        let w = 1 / (1 + (doneByPath.get(p.id) || 0));
        if (p.specializations?.id && !doneSpecs.has(p.specializations.id)) w += 3;
        if (p.specializations?.domains?.id && !doneDomains.has(p.specializations.domains.id)) w += 2;
        return w;
      };
      next = [...openRooms].sort((a, b) => weight(b) - weight(a) || byPosition(a, b))[0];
    } else {
      const started = joinedKnown
        .filter((j) => !j.completed_at && roomById.has(j.room_id))
        .map((j) => roomById.get(j.room_id))
        .sort(byPosition);
      next = started[0]
        || primaryRooms.find((r) => !completedIds.has(r.id))
        || quickest;
    }
  }

  return {
    score,
    dims,
    weakKey,
    suggestion: next ? { room: next, dim: weakKey } : null,
    active30,
    streak,
  };
}

// Compare today's dimensions with a previous snapshot to draw THM-style trend arrows.
export function diffTrends(dims, prevDims) {
  const out = {};
  for (const { key } of CAP_DIMS) {
    const base = prevDims?.[key];
    const now = Number(dims?.[key]) || 0;
    out[key] = typeof base === 'number' ? (now > base ? 'up' : now < base ? 'down' : 'flat') : 'flat';
  }
  return out;
}

const snapKey = (uid) => `aq-cap-snapshot:${uid}`;

export function readCapSnapshot(uid) {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(snapKey(uid));
    const j = raw ? JSON.parse(raw) : null;
    return j && typeof j === 'object' ? j : null;
  } catch { return null; }
}

export function writeCapSnapshot(uid, snap) {
  if (!uid) return;
  try { localStorage.setItem(snapKey(uid), JSON.stringify(snap)); } catch { /* storage blocked */ }
}
