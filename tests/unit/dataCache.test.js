import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cachedQuery, invalidateCache, clearCache } from '../../src/lib/dataCache.js';

describe('dataCache', () => {
  beforeEach(() => {
    clearCache();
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
    expect(loader).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(500);
    const second = await cachedQuery('k', 1000, loader);
    expect(second).toEqual(first);
    expect(loader).toHaveBeenCalledTimes(1); // served from cache

    vi.advanceTimersByTime(600); // now older than the TTL
    await cachedQuery('k', 1000, loader);
    expect(loader).toHaveBeenCalledTimes(2);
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
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('never caches a failed result so transient errors are retried', async () => {
    const loader = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      .mockResolvedValueOnce({ data: ['ok'], error: null });
    const failed = await cachedQuery('err', 5000, loader);
    expect(failed.error).toBeTruthy();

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
    const week = vi.fn(async () => 1);
    const month = vi.fn(async () => 2);
    const levels = vi.fn(async () => 3);
    await cachedQuery('leaderboard:u1:weekly:50', 10_000, week);
    await cachedQuery('leaderboard:u1:monthly:50', 10_000, month);
    await cachedQuery('levels', 10_000, levels);
    invalidateCache('leaderboard:');

    await cachedQuery('leaderboard:u1:weekly:50', 10_000, week);
    await cachedQuery('leaderboard:u1:monthly:50', 10_000, month);
    await cachedQuery('levels', 10_000, levels);
    expect(week).toHaveBeenCalledTimes(2);
    expect(month).toHaveBeenCalledTimes(2);
    expect(levels).toHaveBeenCalledTimes(1);

    invalidateCache();
    await cachedQuery('levels', 10_000, levels);
    expect(levels).toHaveBeenCalledTimes(2);
  });

  it('clearCache drops every cached entry', async () => {
    const loader = vi.fn(async () => 'v');
    await cachedQuery('c', 10_000, loader);
    await cachedQuery('c', 10_000, loader);
    expect(loader).toHaveBeenCalledTimes(1);
    clearCache();
    await cachedQuery('c', 10_000, loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('caps the store at 200 entries by dropping the oldest keys', async () => {
    const loaders = new Map();
    for (let i = 0; i < 205; i++) {
      const loader = vi.fn(async () => i);
      loaders.set(i, loader);
      await cachedQuery(`k${i}`, 60_000, loader);
    }
    // k204 is still cached; k0 was evicted as the oldest entry and must reload.
    await cachedQuery('k204', 60_000, loaders.get(204));
    expect(loaders.get(204)).toHaveBeenCalledTimes(1);
    await cachedQuery('k0', 60_000, loaders.get(0));
    expect(loaders.get(0)).toHaveBeenCalledTimes(2);
  });
});
