import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const q = vi.hoisted(() => ({
  getRoomsCatalog: vi.fn(), getRoadmapPaths: vi.fn(), getDomains: vi.fn(), getSpecializations: vi.fn(),
}));
const rpc = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ user: null, profile: null, ready: true }));

vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/lib/queries', () => q);
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => auth }));

import Home from '../../src/pages/Home.jsx';

const PATHS = [
  { id: 'p1', slug: 'agri-basics', name_ar: 'أساسيات الزراعة', description: 'مدخل إلى الزراعة', difficulty: 'easy', cover_url: '', specializations: { id: 's1', name_ar: 'الأساسيات', domains: { id: 'd1', name_ar: 'الهندسة الزراعية' } } },
  { id: 'p2', slug: 'tractor-repair', name_ar: 'صيانة الجرارات', description: 'أعطال المحرك', difficulty: 'hard', cover_url: '/labs/tractor-engine.jpg', specializations: null },
];
const ROOMS = [
  { id: 'r1', slug: 'tractor-basics', title: 'غرفة الجرار', description: 'تعرّف على أجزاء الجرار', cover_url: '', difficulty: 'medium', est_minutes: 45 },
  { id: 'r2', slug: 'smart-irrigation', title: 'الري الذكي', description: 'شبكات الري', cover_url: '/labs/water-pump-station.jpg', difficulty: 'easy', est_minutes: 30 },
  { id: 'r3', slug: 'mango-grading', title: 'تصنيف المانجو', description: 'جودة الثمار', cover_url: '', difficulty: 'easy', est_minutes: 20 },
  { id: 'r4', slug: 'fourth-room', title: 'غرفة رابعة', description: 'لا تظهر في الصفحة الرئيسية', cover_url: '', difficulty: 'hard', est_minutes: 90 },
];

function renderHome(entry = '/') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes><Route path="/" element={<Home />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Public intro page at /', () => {
  beforeEach(() => {
    auth.user = null;
    q.getRoomsCatalog.mockReset().mockResolvedValue({ data: ROOMS, error: null });
    q.getRoadmapPaths.mockReset().mockResolvedValue({ data: PATHS, error: null });
    q.getDomains.mockReset().mockResolvedValue({ data: [], error: null });
    q.getSpecializations.mockReset().mockResolvedValue({ data: [], error: null });
    rpc.mockReset().mockResolvedValue({
      data: [{ path_id: 'p1', rooms_total: 4, rooms_done: 0, modules_total: 2 }, { path_id: 'p2', rooms_total: 1, rooms_done: 0, modules_total: 0 }],
      error: null,
    });
  });

  it('renders the hero, feature checkmarks, CTAs, showcase cards and footer columns', async () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: /تعلّم الزراعة/ })).toBeInTheDocument();
    expect(screen.getByText('مختبرات تفاعلية بصور حقيقية من المزارع والجرارات')).toBeInTheDocument();
    expect(screen.getByText('نقاط خبرة وشارات وشهادة إنجاز عند إكمال المسار')).toBeInTheDocument();

    // Both the hero and the bottom call-to-action send guests to login (where they can register).
    const ctas = screen.getAllByRole('link', { name: /ابدأ التعلم مجانًا/ });
    expect(ctas.length).toBe(2);
    ctas.forEach((a) => expect(a).toHaveAttribute('href', '/login'));
    expect(screen.getByRole('link', { name: 'استكشف المسارات' })).toHaveAttribute('href', '/paths');

    // Published paths are shown as showcase cards with their difficulty stats.
    expect(await screen.findByRole('heading', { level: 3, name: 'أساسيات الزراعة' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /أساسيات الزراعة/ })).toHaveAttribute('href', '/paths/agri-basics');
    expect(screen.getByRole('link', { name: /صيانة الجرارات/ })).toHaveAttribute('href', '/paths/tractor-repair');
    expect(screen.getByText('الهندسة الزراعية')).toBeInTheDocument();

    // Only the first three rooms appear in the showcase.
    expect(await screen.findByRole('heading', { level: 3, name: 'غرفة الجرار' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /غرفة الجرار/ })).toHaveAttribute('href', '/rooms/tractor-basics');
    expect(screen.getByRole('heading', { level: 3, name: 'الري الذكي' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'غرفة رابعة' })).toBeNull();
    expect(screen.getByText('45 دقيقة')).toBeInTheDocument();

    const numbers = screen.getByRole('list', { name: 'AgriQuest بالأرقام' });
    expect(within(numbers).getByText('4')).toBeInTheDocument();
    expect(within(numbers).getByText('2')).toBeInTheDocument();

    for (const title of ['التعلّم', 'المصادر', 'الخصوصية', 'قانوني', 'تواصل معنا']) {
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'الغرف التفاعلية' })).toHaveAttribute('href', '/learn?tab=rooms');
    expect(screen.getByRole('link', { name: 'الموديولات' })).toHaveAttribute('href', '/learn?tab=modules');
    expect(screen.getByText(/جميع الحقوق محفوظة/)).toBeInTheDocument();
  });

  it('filters path cards with the difficulty chips', async () => {
    renderHome();
    expect(await screen.findByRole('heading', { level: 3, name: 'أساسيات الزراعة' })).toBeInTheDocument();

    const hard = screen.getByRole('button', { name: 'صعب' });
    fireEvent.click(hard);
    expect(hard).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 3, name: 'صيانة الجرارات' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'أساسيات الزراعة' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'مجنون' }));
    expect(screen.getByText('لا توجد مسارات بهذا المستوى حاليًا.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'عرض كل المسارات' }));
    expect(screen.getByRole('heading', { level: 3, name: 'أساسيات الزراعة' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'صيانة الجرارات' })).toBeInTheDocument();
  });

  it('redirects signed-in learners to their dashboard instead of showing the public page', async () => {
    auth.user = { id: 'u1' };
    for (const entry of ['/', '/?tab=rooms']) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/dashboard" element={<p data-testid="dashboard-route">dashboard</p>} />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByTestId('dashboard-route')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { level: 1, name: /تعلّم الزراعة/ })).toBeNull();
      expect(screen.queryByRole('link', { name: /ابدأ التعلم مجانًا/ })).toBeNull();
      unmount();
    }
  });

  it('forwards legacy /?tab=… learn URLs to /learn with the same query string', async () => {
    function ShowLocation() {
      const l = useLocation();
      return <p data-testid="learn-route">{l.pathname}{l.search}</p>;
    }
    for (const [from, to] of [['/?tab=rooms', '/learn?tab=rooms'], ['/?tab=modules', '/learn?tab=modules']]) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[from]}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/learn" element={<ShowLocation />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByTestId('learn-route')).toHaveTextContent(to);
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
      unmount();
    }
  });

  it('keeps the page usable when the showcase data fails to load', async () => {
    q.getRoadmapPaths.mockResolvedValue({ data: null, error: { message: 'offline' } });
    q.getRoomsCatalog.mockRejectedValue(new Error('offline'));
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: /تعلّم الزراعة/ })).toBeInTheDocument();
    expect(await screen.findByText('تعذر تحميل المسارات')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('تعذر تحميل الغرف')).toBeInTheDocument());
  });
});
