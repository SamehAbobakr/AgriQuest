import { describe, it, expect } from 'vitest';
import {
  timeAgo, unreadReleases, badgeCount, loadGuestState, writeGuestState, GUEST_KEY,
} from '../../src/lib/notifications.js';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const MIN = 60_000, H = 60 * MIN, D = 24 * H;
const ago = (ms) => new Date(NOW - ms).toISOString();

describe('room-release notification helpers', () => {
  it('formats relative times in Arabic with dual/plural forms', () => {
    expect(timeAgo(ago(20_000), NOW)).toBe('الآن');
    expect(timeAgo(ago(MIN), NOW)).toBe('قبل دقيقة');
    expect(timeAgo(ago(2 * MIN), NOW)).toBe('قبل دقيقتين');
    expect(timeAgo(ago(5 * MIN), NOW)).toBe('قبل 5 دقائق');
    expect(timeAgo(ago(40 * MIN), NOW)).toBe('قبل 40 دقيقة');
    expect(timeAgo(ago(H), NOW)).toBe('قبل ساعة');
    expect(timeAgo(ago(2 * H), NOW)).toBe('قبل ساعتين');
    expect(timeAgo(ago(5 * H), NOW)).toBe('قبل 5 ساعات');
    expect(timeAgo(ago(2 * D), NOW)).toBe('قبل يومين');
    expect(timeAgo(ago(4 * D), NOW)).toBe('قبل 4 أيام');
    expect(timeAgo(ago(15 * D), NOW)).toBe('قبل 15 يوماً');
    expect(timeAgo(ago(60 * D), NOW)).toBe('قبل شهرين');
    expect(timeAgo(ago(240 * D), NOW)).toBe('قبل 8 أشهر');
    expect(timeAgo(ago(400 * D), NOW)).toBe('قبل سنة');
    expect(timeAgo(ago(3 * 365 * D), NOW)).toBe('قبل 3 سنوات');
    expect(timeAgo('not-a-date', NOW)).toBe('');
  });

  it('marks only releases published after the baseline and not yet read', () => {
    const releases = [
      { id: 'old', published_at: '2026-01-01T00:00:00Z' },
      { id: 'new', published_at: '2026-02-01T00:00:00Z' },
      { id: 'read', published_at: '2026-03-01T00:00:00Z' },
      { id: 'nodate', published_at: null },
    ];
    expect(unreadReleases(releases, new Set(['read']), '2026-01-15T00:00:00Z').map((r) => r.id)).toEqual(['new']);
    // Missing baseline: every valid published release counts unless read.
    expect(unreadReleases(releases, [], null).map((r) => r.id)).toEqual(['old', 'new', 'read']);
    expect(unreadReleases(null, [], null)).toEqual([]);
  });

  it('caps large badge counts', () => {
    expect(badgeCount(1)).toBe('1');
    expect(badgeCount(12)).toBe('12');
    expect(badgeCount(150)).toBe('99+');
  });

  it('loads, creates and updates the guest read state in storage', () => {
    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    const fresh = loadGuestState(storage);
    expect(Math.abs(Date.parse(fresh.baseline) - Date.now())).toBeLessThan(5000);
    expect(fresh.read).toEqual([]);
    expect(JSON.parse(mem.get(GUEST_KEY)).baseline).toBe(fresh.baseline);

    writeGuestState({ baseline: fresh.baseline, read: ['r1'] }, storage);
    expect(loadGuestState(storage)).toEqual({ baseline: fresh.baseline, read: ['r1'] });

    // Corrupt data is replaced safely.
    mem.set(GUEST_KEY, '{oops');
    expect(loadGuestState(storage).read).toEqual([]);

    // Storage that throws (private mode / blocked) must never crash the header.
    const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(loadGuestState(blocked).read).toEqual([]);
    expect(() => writeGuestState({ baseline: fresh.baseline, read: ['x'] }, blocked)).not.toThrow();
  });
});
