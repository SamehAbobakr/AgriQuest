import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), getLevels: vi.fn(), getRoomsCatalog: vi.fn(), getRoadmapPaths: vi.fn(),
}));
const auth = vi.hoisted(() => ({
  user: { id: 'u1' },
  profile: { level: 3, xp: 600, username: 'sara' },
}));

vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/lib/queries', () => ({
  getLevels: mocks.getLevels, getRoomsCatalog: mocks.getRoomsCatalog, getRoadmapPaths: mocks.getRoadmapPaths,
}));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => auth }));

import HeaderStats from '../../src/components/HeaderStats.jsx';

const EN = ['Neophyte', 'Apprentice', 'Pathfinder', 'Seeker', 'Visionary', 'Voyager', 'Adept', 'Hacker', 'Mage', 'Wizard', 'Master', 'Guru', 'Legend', 'Guardian', 'TITAN', 'SAGE', 'VANGUARD', 'SHOGUN', 'ASCENDED', 'MYTHIC', 'GRANDMASTER'];
const LEVELS = EN.map((name_ar, i) => ({ level: i + 1, name_ar, min_xp: [0, 200, 500, 1000, 1500, 2000, 3000, 4000, 8000, 12000, 15000, 17000, 20000, 35000, 50000, 65000, 80000, 95000, 110000, 130000, 150000][i] }));

const PATHS = [
  { id: 'p1', slug: 'agri-basics', position: 0, specializations: { id: 's1', domains: { id: 'd1' } } },
  { id: 'p2', slug: 'soil', position: 1, specializations: { id: 's2', domains: { id: 'd1' } } },
  { id: 'p3', slug: 'food', position: 2, specializations: { id: 's3', domains: { id: 'd2' } } },
];
const ROOMS = [
  { id: 'r1', slug: 'r1', title: 'غرفة 1', path_id: 'p1', position: 0, est_minutes: 20, cover_url: '' },
  { id: 'r2', slug: 'r2', title: 'غرفة 2', path_id: 'p1', position: 1, est_minutes: 30, cover_url: '' },
  { id: 'r3', slug: 'r3', title: 'أساسيات الري', path_id: 'p1', position: 2, est_minutes: 25, cover_url: '' },
  { id: 'r4', slug: 'r4', title: 'غرفة 4', path_id: 'p2', position: 0, est_minutes: 40, cover_url: '' },
  { id: 'r5', slug: 'r5', title: 'غرفة 5', path_id: 'p3', position: 0, est_minutes: 30, cover_url: '' },
  { id: 'r6', slug: 'r6', title: 'غرفة 6', path_id: 'p3', position: 1, est_minutes: 50, cover_url: '' },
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

function renderStats() {
  return render(<MemoryRouter><HeaderStats /></MemoryRouter>);
}

describe('HeaderStats — level, capability score and streaks', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.rpc.mockReset().mockResolvedValue({ data: CAL, error: null });
    mocks.from.mockReset().mockImplementation(() => ({
      select: () => Promise.resolve({ data: JOINS, error: null }),
    }));
    mocks.getLevels.mockReset().mockResolvedValue({ data: LEVELS, error: null });
    mocks.getRoomsCatalog.mockReset().mockResolvedValue({ data: ROOMS, error: null });
    mocks.getRoadmapPaths.mockReset().mockResolvedValue({ data: PATHS, error: null });
  });

  it('shows the level popup with Arabic rank names instead of the English ones', async () => {
    renderStats();
    const lvBtn = await screen.findByRole('button', { name: 'ممارس' });
    fireEvent.click(lvBtn);

    const dialog = screen.getByRole('dialog', { name: 'مستواي' });
    expect(dialog).toHaveTextContent('المستوى 3 · ممارس');
    expect(dialog).toHaveTextContent('[0x3][ممارس]');
    expect(dialog).toHaveTextContent('600 / 1,000 نقطة');
    expect(dialog).toHaveTextContent('متبقٍ 400 نقطة للمستوى التالي');
    expect(dialog).toHaveTextContent('متعلّم');
    expect(dialog).toHaveTextContent('باحث');
    expect(dialog).toHaveTextContent('سيّد الأساطير');
    expect(dialog).not.toHaveTextContent(/Apprentice|Pathfinder|Seeker|GRANDMASTER/);

    const list = within(dialog).getByRole('list', { name: 'كل المستويات' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(21);
    const current = list.querySelector('li[aria-current="true"]');
    expect(current).toHaveTextContent('ممارس');

    // Escape closes the popup.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'مستواي' })).toBeNull();
  });

  it('shows the TryHackMe-style streaks popup with this week, stats and progress', async () => {
    renderStats();
    const streakBtn = await screen.findByRole('button', { name: 'سلسلة الأيام 5' });
    fireEvent.click(streakBtn);

    const dialog = screen.getByRole('dialog', { name: 'سلسلة الأيام' });
    expect(within(dialog).getByRole('heading', { name: 'السلاسل' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('5');
    expect(dialog).toHaveTextContent('أيام متتالية');
    expect(within(dialog).getByText('أطول سلسلة').closest('div')).toHaveTextContent('9');
    expect(within(dialog).getByText('إجمالي أيام التعلم').closest('div')).toHaveTextContent('20');

    const week = within(dialog).getByRole('list', { name: 'أيام هذا الأسبوع' });
    const days = within(week).getAllByRole('listitem');
    expect(days).toHaveLength(7);
    // Saturday 19 and Sunday 20 (today) are active this week.
    expect(days[0]).toHaveTextContent('سبت');
    expect(days[0]).toHaveClass('on');
    expect(days[1]).toHaveTextContent('أحد');
    expect(days[1]).toHaveClass('on', 'today');
    expect(days[2]).toHaveClass('future');
    expect(days[6]).toHaveTextContent('جمعة');
    expect(dialog).toHaveTextContent('2 / 7 أيام');
    expect(within(dialog).getByRole('img', { name: 'أيام النشاط هذا الأسبوع 2 من 7' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'عرض لوحتي' })).toHaveAttribute('href', '/dashboard');
    expect(dialog).toHaveTextContent('أنجز مهمة جديدة اليوم للحفاظ على سلسلتك.');
  });

  it('shows the Capability Score popup with gauge, dimensions, insight, suggestion and explanation', async () => {
    // Yesterday's snapshot: consistency improved from 40 to 50, the rest are unchanged.
    localStorage.setItem('aq-cap-snapshot:u1', JSON.stringify({
      day: '2026-12-19', dims: { consistency: 40, relevance: 67, versatility: 77, depth: 50 },
    }));
    renderStats();
    const capBtn = await screen.findByRole('button', { name: 'مؤشر الكفاءة 61' });
    fireEvent.click(capBtn);

    const dialog = screen.getByRole('dialog', { name: 'مؤشر الكفاءة' });
    expect(within(dialog).getByRole('heading', { name: 'مؤشر الكفاءة' })).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: 'مؤشر الكفاءة 61 من 100' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('61');

    const dims = within(dialog).getByRole('list', { name: 'أبعاد مؤشر الكفاءة' });
    const items = within(dims).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent('الاتساق');
    expect(items[0]).toHaveTextContent('50');
    expect(items[0]).toHaveClass('up');
    expect(items[1]).toHaveTextContent('الصلة');
    expect(items[1]).toHaveTextContent('67');
    expect(items[1]).toHaveClass('flat');
    expect(items[2]).toHaveTextContent('التنوع');
    expect(items[2]).toHaveTextContent('77');
    expect(items[3]).toHaveTextContent('العمق');
    expect(items[3]).toHaveTextContent('50');

    expect(dialog).toHaveTextContent('الاتساق أكثر مجال يحتاج إلى تطوير الآن.');
    const sug = within(dialog).getByRole('link', { name: /أساسيات الري/ });
    expect(sug).toHaveAttribute('href', '/rooms/r3');
    expect(sug).toHaveTextContent('يرفع الاتساق · 25 دقيقة');
    expect(within(dialog).getByText('كيف يُحسب؟')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('16 يومًا = الدرجة الكاملة');
    expect(dialog).toHaveTextContent('12 غرفة = الدرجة الكاملة');

    // The snapshot is refreshed for today so tomorrow compares against today's dimensions.
    await waitFor(() => {
      const snap = JSON.parse(localStorage.getItem('aq-cap-snapshot:u1'));
      expect(snap.day).toBe('2026-12-20');
      expect(snap.dims).toEqual({ consistency: 50, relevance: 67, versatility: 77, depth: 50 });
    });

    fireEvent.click(sug);
    expect(screen.queryByRole('dialog', { name: 'مؤشر الكفاءة' })).toBeNull();
  });

  it('closes popups on an outside pointerdown and keeps working when activity data fails', async () => {
    mocks.rpc.mockRejectedValue(new Error('offline'));
    renderStats();
    const capBtn = await screen.findByRole('button', { name: /^مؤشر الكفاءة \d+$/ });
    fireEvent.click(capBtn);
    const dialog = screen.getByRole('dialog', { name: 'مؤشر الكفاءة' });
    expect(within(dialog).getByRole('img', { name: /مؤشر الكفاءة \d+ من 100/ })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'مؤشر الكفاءة' })).toBeNull();
  });
});
