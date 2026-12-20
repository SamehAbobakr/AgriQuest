import { describe, it, expect } from 'vitest';
import {
  CAP_DIMS, computeCapability, diffTrends, readCapSnapshot, writeCapSnapshot,
} from '../../src/lib/capability.js';
import { rankName, hexOf } from '../../src/lib/ranks.js';

const PATHS = [
  { id: 'p1', slug: 'agri-basics', position: 0, specializations: { id: 's1', domains: { id: 'd1' } } },
  { id: 'p2', slug: 'soil', position: 1, specializations: { id: 's2', domains: { id: 'd1' } } },
  { id: 'p3', slug: 'food', position: 2, specializations: { id: 's3', domains: { id: 'd2' } } },
];
const ROOMS = [
  { id: 'r1', slug: 'r1', title: 'غرفة 1', path_id: 'p1', position: 0, est_minutes: 20 },
  { id: 'r2', slug: 'r2', title: 'غرفة 2', path_id: 'p1', position: 1, est_minutes: 30 },
  { id: 'r3', slug: 'r3', title: 'غرفة 3', path_id: 'p1', position: 2, est_minutes: 25 },
  { id: 'r4', slug: 'r4', title: 'غرفة 4', path_id: 'p2', position: 0, est_minutes: 40 },
  { id: 'r5', slug: 'r5', title: 'غرفة 5', path_id: 'p3', position: 0, est_minutes: 30 },
  { id: 'r6', slug: 'r6', title: 'غرفة 6', path_id: 'p3', position: 1, est_minutes: 50 },
];
const CAL = {
  today: '2026-12-20',
  streak: { cur: 5, best: 9, total: 20 },
  days: [
    { day: '2026-12-20', actions: 2 }, { day: '2026-12-19', actions: 1 }, { day: '2026-12-17', actions: 3 },
    { day: '2026-12-10', actions: 1 }, { day: '2026-12-05', actions: 1 }, { day: '2026-12-01', actions: 1 },
    { day: '2026-11-28', actions: 1 }, { day: '2026-11-25', actions: 1 },
    { day: '2026-11-01', actions: 4 }, { day: '2026-12-25', actions: 1 },
  ],
};
const JOINS = [
  { room_id: 'r1', completed_at: '2026-12-01T10:00:00Z' },
  { room_id: 'r2', completed_at: '2026-12-10T10:00:00Z' },
  { room_id: 'r5', completed_at: '2026-12-15T10:00:00Z' },
  { room_id: 'r4', completed_at: null },
];

describe('Arabic rank names', () => {
  it('maps the 21 levels to Arabic names regardless of the stored English labels', () => {
    expect(rankName(1)).toBe('مبتدئ');
    expect(rankName(2, 'Apprentice')).toBe('متعلّم');
    expect(rankName(3, 'Pathfinder')).toBe('ممارس');
    expect(rankName(13, 'Legend')).toBe('أسطورة');
    expect(rankName(21, 'GRANDMASTER')).toBe('سيّد الأساطير');
  });

  it('falls back to a custom label or «المستوى N» for unknown levels and keeps hex codes', () => {
    expect(rankName(30, 'Rank X')).toBe('Rank X');
    expect(rankName(30)).toBe('المستوى 30');
    expect(rankName(0)).toBe('—');
    expect(hexOf(10)).toBe('0xA');
    expect(hexOf(12)).toBe('0xC');
  });
});

describe('Capability score', () => {
  it('returns a zeroed score and no suggestion for a brand-new learner', () => {
    const cap = computeCapability({ cal: null, joins: [], rooms: [], paths: [] });
    expect(cap.score).toBe(0);
    expect(cap.dims).toEqual({ consistency: 0, relevance: 0, versatility: 0, depth: 0 });
    expect(cap.weakKey).toBe('consistency');
    expect(cap.suggestion).toBeNull();
  });

  it('computes the four dimensions from real activity, joins, rooms and paths', () => {
    const cap = computeCapability({ cal: CAL, joins: JOINS, rooms: ROOMS, paths: PATHS });
    // 8 active days in the last 30 days (one old + one future ignored) and a 5-day streak.
    expect(cap.active30).toBe(8);
    expect(cap.dims).toEqual({ consistency: 50, relevance: 67, versatility: 77, depth: 50 });
    expect(cap.score).toBe(61);
    expect(cap.weakKey).toBe('consistency');
    // Consistency is weakest → the quickest unfinished room is suggested.
    expect(cap.suggestion.room.id).toBe('r3');
    expect(cap.suggestion.dim).toBe('consistency');
  });

  it('suggests the next room in the primary path when relevance is the weakest', () => {
    const activeDays = Array.from({ length: 16 }, (_, i) => ({ day: `2026-12-${String(5 + i).padStart(2, '0')}`, actions: 1 }));
    const cal = { today: '2026-12-20', streak: { cur: 12, best: 12, total: 30 }, days: activeDays };
    const joins = [
      { room_id: 'r1', completed_at: '2026-12-01T10:00:00Z' },
      { room_id: 'r5', completed_at: '2026-12-02T10:00:00Z' },
    ];
    const cap = computeCapability({ cal, joins, rooms: ROOMS, paths: PATHS });
    expect(cap.dims.consistency).toBe(100);
    expect(cap.dims.relevance).toBe(43);
    expect(cap.weakKey).toBe('relevance');
    expect(cap.suggestion.room.id).toBe('r2');
  });

  it('tracks trends against the previous snapshot and stores one snapshot per user per day', () => {
    expect(diffTrends(
      { consistency: 60, relevance: 50, versatility: 50, depth: 40 },
      { consistency: 50, relevance: 50, versatility: 55, depth: 40 },
    )).toEqual({ consistency: 'up', relevance: 'flat', versatility: 'down', depth: 'flat' });
    expect(diffTrends({ consistency: 1, relevance: 1, versatility: 1, depth: 1 }, null))
      .toEqual({ consistency: 'flat', relevance: 'flat', versatility: 'flat', depth: 'flat' });

    localStorage.clear();
    expect(readCapSnapshot('u1')).toBeNull();
    writeCapSnapshot('u1', { day: '2026-12-19', dims: { consistency: 10, relevance: 20, versatility: 30, depth: 40 } });
    expect(readCapSnapshot('u1')).toEqual({ day: '2026-12-19', dims: { consistency: 10, relevance: 20, versatility: 30, depth: 40 } });
    expect(readCapSnapshot('u2')).toBeNull();
    expect(CAP_DIMS.map((d) => d.key)).toEqual(['consistency', 'relevance', 'versatility', 'depth']);
  });
});
