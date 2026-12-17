// Small in-memory TTL cache + in-flight de-duplication for Supabase reads.
//
// Why: stable, public reference data (levels, published paths/rooms/modules, domains, certificate
// settings) and short-lived shared RPCs (leaderboard) were re-fetched on every page mount and after
// every tab switch. React StrictMode also mounts effects twice in development, doubling requests.
// This module keeps one promise per cache key while a request is in flight and reuses the result
// for a short TTL. It never touches localStorage/sessionStorage: the cache dies with the tab.
//
// Rules of use:
//   * Only wrap queries whose result is the same for every visitor, or key user-specific results by
//     user id (e.g. leaderboard:<uid>:<period>:<limit>).
//   * Only successful results are cached ({ data, error } with no error). Errors are returned to the
//     caller and never stored, so a transient failure is retried on the next call.
//   * Use invalidateCache(prefix) after a mutation that changes a cached value.

const store = new Map(); // key -> { at: number, value: any }
const inflight = new Map(); // key -> Promise<any>
const MAX_ENTRIES = 200;
const stats = { hits: 0, misses: 0, deduped: 0 };

function prune() {
  while (store.size > MAX_ENTRIES) {
    // Drop the oldest inserted entry (Map preserves insertion order; refreshes re-insert).
    store.delete(store.keys().next().value);
  }
}

/**
 * Return a cached result for `key` if it is younger than `ttlMs`; otherwise call `loader` once and
 * share that single in-flight promise between concurrent callers.
 *
 * @template T
 * @param {string} key
 * @param {number} ttlMs
 * @param {() => Promise<T>} loader
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<T>}
 */
export async function cachedQuery(key, ttlMs, loader, { force = false } = {}) {
  const now = Date.now();
  const hit = store.get(key);
  if (!force && hit && now - hit.at < ttlMs) {
    stats.hits++;
    return hit.value;
  }
  if (inflight.has(key)) {
    stats.deduped++;
    return inflight.get(key);
  }
  stats.misses++;
  const promise = (async () => {
    try {
      const value = await loader();
      const failed = value && typeof value === 'object' && 'error' in value && value.error;
      if (!failed) {
        if (store.has(key)) store.delete(key);
        store.set(key, { at: Date.now(), value });
        prune();
      }
      return value;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, promise);
  return promise;
}

/** Remove every cached entry whose key starts with `prefix` (or all entries when omitted). */
export function invalidateCache(prefix = '') {
  for (const key of [...store.keys()]) {
    if (!prefix || key.startsWith(prefix)) store.delete(key);
  }
  if (!prefix) inflight.clear();
}

/** Drop everything (used on sign-out so no user-scoped result survives a session change). */
export function clearCache() {
  store.clear();
  inflight.clear();
}

/** Read-only inspection helpers for tests and diagnostics. */
export function hasFreshCache(key, ttlMs) {
  const hit = store.get(key);
  return !!hit && Date.now() - hit.at < ttlMs;
}
export function getCacheStats() {
  return { ...stats, size: store.size, inflight: inflight.size };
}
export function resetCacheStats() {
  stats.hits = 0; stats.misses = 0; stats.deduped = 0;
}
