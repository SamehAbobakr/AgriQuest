import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const sb = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: sb.from, rpc: sb.rpc } }));
vi.mock('../../src/lib/dataCache', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, invalidateCache: vi.fn() };
});
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ profile: { role: 'admin' }, refreshProfile: vi.fn() }) }));

import Admin from '../../src/pages/admin/Admin.jsx';

const REPORT = {
  summary: [
    {
      room_id: 'r1', title: 'هندسة نظم المياه والري', slug: 'water', published: true,
      count: 2, average: 8.5, promoters: 1, detractors: 0, last_at: '2026-01-02T10:00:00Z',
      distribution: { 7: 1, 10: 1 },
    },
  ],
  ratings: [
    {
      user_id: 'u9', room_id: 'r1', score: 10, room_title: 'هندسة نظم المياه والري',
      username: 'ibrahim', full_name: 'إبراهيم', created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-02T10:00:00Z',
    },
  ],
};

function renderAdmin() {
  return render(
    <MemoryRouter initialEntries={['/admin/ratings']}>
      <Routes><Route path="/admin/:section" element={<Admin />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Admin room ratings section', () => {
  beforeEach(() => {
    sb.from.mockReset();
    sb.rpc.mockReset();
  });

  it('links to the ratings section from the admin tabs and shows per-room averages plus the ratings table', async () => {
    sb.rpc.mockResolvedValue({ data: REPORT, error: null });
    renderAdmin();
    const nav = screen.getByRole('navigation', { name: 'أقسام الإدارة' });
    expect(within(nav).getByRole('link', { name: 'تقييمات الغرف' })).toHaveAttribute('href', '/admin/ratings');

    const card = (await screen.findByRole('heading', { level: 3, name: 'هندسة نظم المياه والري' })).closest('.rate-admin-card');
    expect(card).toBeTruthy();
    expect(within(card).getByText('8.5')).toBeInTheDocument();
    expect(card).toHaveTextContent('2 تقييم');
    expect(card).toHaveTextContent('موصون (9–10): 1');
    expect(card).toHaveTextContent('غير موصين (1–6): 0');
    expect(within(card).getByRole('img', { name: /توزيع التقييمات/ })).toHaveAccessibleName(/10: 1/);

    const row = within(screen.getByRole('table')).getAllByRole('row')[1];
    expect(row).toHaveTextContent('إبراهيم');
    expect(row).toHaveTextContent('@ibrahim');
    expect(row).toHaveTextContent('هندسة نظم المياه والري');
    expect(row).toHaveTextContent(/10\s*\/\s*10/);
    expect(sb.rpc).toHaveBeenCalledWith('room_ratings_report');

    // refresh button fetches the report again
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }));
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledTimes(2));
  });

  it('shows an empty state before anyone rates a room', async () => {
    sb.rpc.mockResolvedValue({ data: { summary: [], ratings: [] }, error: null });
    renderAdmin();
    expect(await screen.findByText('لم يرسل المتعلمون تقييمات للغرف بعد.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('explains how to apply migration 066 when the report function is missing', async () => {
    sb.rpc.mockResolvedValue({ data: null, error: { message: 'Could not find the function public.room_ratings_report without parameters in the schema cache' } });
    renderAdmin();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('066_room_ratings_reset_progress.sql');
  });

  it('tells non-admin errors apart (forbidden message)', async () => {
    sb.rpc.mockResolvedValue({ data: null, error: { message: 'forbidden' } });
    renderAdmin();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('هذا القسم للمشرفين فقط.');
  });
});
