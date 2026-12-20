// Helpers for the header room-release notifications (bell + dropdown).
// Kept free of React/Supabase so relative-time formatting and unread logic can be unit-tested,
// and so guests (who have no account) can keep their read marks in localStorage.

export const GUEST_KEY = 'aq-notif-guest-v1';

function resolveStorage(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage; } catch { return null; }
}

// Arabic relative time for a release timestamp (e.g. «قبل دقيقتين», «قبل 3 أيام»).
export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const m = Math.floor(Math.max(0, now - t) / 60_000);
  if (m < 1) return 'الآن';
  if (m < 60) return m === 1 ? 'قبل دقيقة' : m === 2 ? 'قبل دقيقتين' : m <= 10 ? `قبل ${m} دقائق` : `قبل ${m} دقيقة`;
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? 'قبل ساعة' : h === 2 ? 'قبل ساعتين' : h <= 10 ? `قبل ${h} ساعات` : `قبل ${h} ساعة`;
  const d = Math.floor(h / 24);
  if (d < 30) return d === 1 ? 'قبل يوم' : d === 2 ? 'قبل يومين' : d <= 10 ? `قبل ${d} أيام` : `قبل ${d} يوماً`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return mo === 1 ? 'قبل شهر' : mo === 2 ? 'قبل شهرين' : mo <= 10 ? `قبل ${mo} أشهر` : `قبل ${mo} شهراً`;
  const y = Math.floor(d / 365);
  return y <= 1 ? 'قبل سنة' : y === 2 ? 'قبل سنتين' : `قبل ${y} سنوات`;
}

// Releases that are still unread for the current visitor: published after the visitor's baseline
// (account creation for signed-in learners, first visit for guests) and not marked read yet.
export function unreadReleases(releases, readIds, since) {
  const sinceMs = since ? Date.parse(since) : NaN;
  const read = readIds instanceof Set ? readIds : new Set(readIds || []);
  return (releases || []).filter((r) => {
    if (!r || !r.id || read.has(r.id)) return false;
    const t = Date.parse(r.published_at || '');
    if (!Number.isFinite(t)) return false;
    return !Number.isFinite(sinceMs) || t > sinceMs;
  });
}

export function badgeCount(n) {
  return n > 99 ? '99+' : String(n);
}

// Guest read state: { baseline: ISO timestamp of first visit, read: [roomId, ...] }.
export function loadGuestState(storage) {
  const s = resolveStorage(storage);
  try {
    const raw = s?.getItem(GUEST_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && typeof v.baseline === 'string' && Number.isFinite(Date.parse(v.baseline)) && Array.isArray(v.read)) {
        return { baseline: v.baseline, read: v.read.filter((x) => typeof x === 'string') };
      }
    }
  } catch { /* storage blocked or corrupt */ }
  const fresh = { baseline: new Date().toISOString(), read: [] };
  try { s?.setItem(GUEST_KEY, JSON.stringify(fresh)); } catch { /* storage blocked */ }
  return fresh;
}

export function writeGuestState(state, storage) {
  const s = resolveStorage(storage);
  try { s?.setItem(GUEST_KEY, JSON.stringify(state)); } catch { /* storage blocked */ }
}
