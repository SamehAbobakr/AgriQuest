import { describe, it, expect, beforeEach, vi } from 'vitest';

const sb = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: sb.from, rpc: sb.rpc } }));

import { clearCache } from '../../src/lib/dataCache.js';
import {
  getLevels, getRoadmapPaths, getRoomsCatalog, getRoomReleases, getLeaderboard, invalidateLeaderboard, TTL,
} from '../../src/lib/queries.js';

// Minimal PostgREST-like builder: every method returns `this` and the object is awaitable.
function builder(result) {
  const b = {
    select: vi.fn(() => b), eq: vi.fn(() => b), order: vi.fn(() => b), in: vi.fn(() => b),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return b;
}

describe('queries', () => {
  beforeEach(() => {
    clearCache();
    sb.from.mockReset();
    sb.rpc.mockReset();
  });

  it('caches public reference data (levels) and shares one request between callers', async () => {
    const b = builder({ data: [{ level: 1, name_ar: 'مستوى' }], error: null });
    sb.from.mockReturnValue(b);
    await getLevels();
    await getLevels();
    expect(sb.from).toHaveBeenCalledTimes(1);
    expect(sb.from).toHaveBeenCalledWith('levels');
    expect(b.eq).not.toHaveBeenCalled();
  });

  it('getRoomsCatalog only selects published rooms', async () => {
    const b = builder({ data: [], error: null });
    sb.from.mockReturnValue(b);
    await getRoomsCatalog();
    expect(sb.from).toHaveBeenCalledWith('rooms');
    expect(b.eq).toHaveBeenCalledWith('published', true);
    expect(b.order).toHaveBeenCalledWith('position');
  });

  it('getRoomReleases selects the latest published room releases for the notifications bell', async () => {
    const b = builder({ data: [{ id: 'r1', published_at: '2026-01-01T00:00:00Z' }], error: null });
    b.limit = vi.fn(() => b);
    sb.from.mockReturnValue(b);
    const res = await getRoomReleases();
    expect(sb.from).toHaveBeenCalledWith('rooms');
    expect(b.select.mock.calls[0][0]).toContain('published_at');
    expect(b.eq).toHaveBeenCalledWith('published', true);
    expect(b.order.mock.calls[0][0]).toBe('published_at');
    expect(b.order.mock.calls[0][1]).toMatchObject({ ascending: false, nullsFirst: false });
    expect(b.limit).toHaveBeenCalledWith(20);
    expect(res.data).toHaveLength(1);
    expect(TTL.RELEASES).toBeLessThan(TTL.CONTENT);
  });

  it('getRoadmapPaths selects the roadmap columns and published paths only', async () => {
    const b = builder({ data: [], error: null });
    sb.from.mockReturnValue(b);
    await getRoadmapPaths();
    expect(b.select.mock.calls[0][0]).toContain('specializations(');
    expect(b.eq).toHaveBeenCalledWith('published', true);
  });

  it('keys cached leaderboard results by caller, period and limit', async () => {
    sb.rpc.mockResolvedValue({ data: { rows: [], me: null }, error: null });
    await getLeaderboard('weekly', 50, 'u1');
    await getLeaderboard('weekly', 50, 'u1');
    await getLeaderboard('weekly', 50, 'u2');
    await getLeaderboard('weekly', 50, null);
    await getLeaderboard('monthly', 50, 'u1');
    expect(sb.rpc).toHaveBeenCalledTimes(4);
    expect(sb.rpc).toHaveBeenCalledWith('leaderboard', { p_period: 'weekly', p_limit: 50 });
    expect(sb.rpc).toHaveBeenCalledWith('leaderboard', { p_period: 'monthly', p_limit: 50 });
    expect(TTL.LEADERBOARD).toBe(10_000);
  });

  it('invalidateLeaderboard clears every user/period entry', async () => {
    sb.rpc.mockResolvedValue({ data: { rows: [] }, error: null });
    await getLeaderboard('weekly', 50, 'u1');
    await getLeaderboard('monthly', 50, 'u1');
    invalidateLeaderboard();
    await getLeaderboard('weekly', 50, 'u1');
    expect(sb.rpc).toHaveBeenCalledTimes(3);
  });
});
