import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  cachedQuery, invalidateCache, clearCache, hasFreshCache, getCacheStats, resetCacheStats,
} from '../../src/lib/dataCache.js';

describe('dataCache', () => {
  beforeEach(() => {
    clearCache();
    resetCacheStats();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('caches a successful result for the TTL and re-runs the loader afterwards', async () => {
    const loader = vi.fn(async () => ({ data: ['a'], error: null }));
    const first = await cachedQuery('k', 1000, loader);
    expect(first).toEqual({ data: ['a'], error: null });
    expect(hasFreshCache('k', 1000)).toBe(true);

    vi.advanceTimersByTime(500);
    const second = await cachedQuery('k', 1000, loader);
    expect(second).toEqual(first);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(getCacheStats()).toMatchObject({ hits: 1, misses: 1, deduped: 0 });

    vi.advanceTimersByTime(600); // now older than the TTL
    expect(hasFreshCache('k', 1000)).toBe(false);
    await cachedQuery('k', 1000, loader);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(getCacheStats().misses).toBe(2);
  });

  it('de-duplicates concurrent calls for the same key into one loader invocation', async () => {
    let resolve;
    const loader = vi.fn(() => new Promise((r) => { resolve = r; }));
    const p1 = cachedQuery('same', 5000, loader);
    const p2 = cachedQuery('same', 5000, loader);
    const p3 = cachedQuery('same', 5000, loader);
    // The loader is invoked synchronously (inside the async wrapper up to its first await) once; the
    // second and third callers join the same in-flight promise.
    expect(loader).toHaveBeenCalledTimes(1);
    resolve({ data: 42, error: null });
    const results = await Promise.all([p1, p2, p3]);
    expect(results.every((r) => r.data === 42)).toBe(true);
    expect(getCacheStats()).toMatchObject({ deduped: 2, misses: 1 });
  });

  it('never caches a failed result so transient errors are retried', async () => {
    const loader = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      .mockResolvedValueOnce({ data: ['ok'], error: null });
    const failed = await cachedQuery('err', 5000, loader);
    expect(failed.error).toBeTruthy();
    expect(hasFreshCache('err', 5000)).toBe(false);

    const ok = await cachedQuery('err', 5000, loader);
    expect(ok.data).toEqual(['ok']);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('force bypasses a fresh cache entry and refreshes it', async () => {
    const loader = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new');
    expect(await cachedQuery('f', 5000, loader)).toBe('old');
    expect(await cachedQuery('f', 5000, loader)).toBe('old');
    expect(await cachedQuery('f', 5000, loader, { force: true })).toBe('new');
    expect(await cachedQuery('f', 5000, loader)).toBe('new');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('invalidateCache removes only keys with the given prefix', async () => {
    await cachedQuery('leaderboard:u1:weekly:50', 10_000, async () => 1);
    await cachedQuery('leaderboard:u1:monthly:50', 10_000, async () => 2);
    await cachedQuery('levels', 10_000, async () => 3);
    invalidateCache('leaderboard:');
    expect(hasFreshCache('leaderboard:u1:weekly:50', 10_000)).toBe(false);
    expect(hasFreshCache('leaderboard:u1:monthly:50', 10_000)).toBe(false);
    expect(hasFreshCache('levels', 10_000)).toBe(true);
    invalidateCache();
    expect(hasFreshCache('levels', 10_000)).toBe(false);
  });

  it('clearCache drops every entry and in-flight marker', () => {
    clearCache();
    expect(getCacheStats()).toMatchObject({ size: 0, inflight: 0 });
  });

  it('caps the store at 200 entries by dropping the oldest keys', async () => {
    for (let i = 0; i < 205; i++) {
      await cachedQuery(`k${i}`, 60_000, async () => i);
    }
    expect(getCacheStats().size).toBe(200);
    expect(hasFreshCache('k0', 60_000)).toBe(false);
    expect(hasFreshCache('k204', 60_000)).toBe(true);
  });
});
