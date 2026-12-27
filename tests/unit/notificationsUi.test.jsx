import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const m = vi.hoisted(() => ({
  auth: { useAuth: vi.fn() },
  queries: { getRoomReleases: vi.fn() },
  sb: { from: vi.fn() },
}));
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: m.sb.from } }));
vi.mock('../../src/lib/queries', () => ({ getRoomReleases: m.queries.getRoomReleases }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: m.auth.useAuth }));

import Notifications from '../../src/components/Notifications.jsx';
import { GUEST_KEY } from '../../src/lib/notifications.js';

const RELEASES = [
  { id: 'r-new', slug: 'new-room', title: 'غرفة الري الذكي', published_at: '2026-02-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z' },
  { id: 'r-old', slug: 'old-room', title: 'غرفة قديمة', published_at: '2025-12-01T00:00:00Z', created_at: '2025-12-01T00:00:00Z' },
];
const PROFILE = { id: 'u1', created_at: '2026-01-15T00:00:00Z' };

function readsTable(rows = [], error = null) {
  const inFn = vi.fn(() => Promise.resolve({ data: rows, error }));
  return {
    inFn,
    select: vi.fn(() => ({ eq: vi.fn(() => ({ in: inFn })) })),
    upsert: vi.fn(() => Promise.resolve({ error: null })),
  };
}
const renderBell = () => render(<MemoryRouter><Notifications /></MemoryRouter>);

describe('header notifications bell', () => {
  beforeEach(() => {
    localStorage.clear();
    m.auth.useAuth.mockReset().mockReturnValue({ user: { id: 'u1' }, profile: PROFILE, ready: true });
    m.queries.getRoomReleases.mockReset().mockResolvedValue({ data: RELEASES, error: null });
    m.sb.from.mockReset().mockReturnValue(readsTable());
  });

  it('badges new room releases and lists them in the dropdown for a signed-in learner', async () => {
    const reads = readsTable();
    m.sb.from.mockReturnValue(reads);
    const { container } = renderBell();

    await waitFor(() => expect(container.querySelector('.hbell-badge')).toHaveTextContent('1'));
    const bell = screen.getByRole('button', { name: 'الإشعارات (1 غير مقروءة)' });
    expect(bell).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(bell);
    const dialog = screen.getByRole('dialog', { name: 'الإشعارات' });
    expect(bell).toHaveAttribute('aria-expanded', 'true');
    const items = dialog.querySelectorAll('.notif-item');
    expect(items).toHaveLength(2);
    // Only the room released after the account was created is unread.
    expect(items[0]).toHaveClass('unread');
    expect(items[0].querySelector('.notif-link')).toHaveTextContent('غرفة الري الذكي');
    expect(items[0].getAttribute('href')).toBe('/rooms/new-room');
    expect(items[1]).not.toHaveClass('unread');
    expect(items[1].querySelector('.notif-link')).toHaveTextContent('غرفة قديمة');
    expect(m.sb.from).toHaveBeenCalledWith('notification_reads');
    expect(reads.select).toHaveBeenCalledWith('room_id');
    expect(reads.inFn).toHaveBeenCalledWith('room_id', ['r-new', 'r-old']);

    fireEvent.click(screen.getByRole('button', { name: /تحديد الكل كمقروء/ }));
    await waitFor(() => expect(container.querySelector('.hbell-badge')).toBeNull());
    expect(reads.upsert).toHaveBeenCalledWith(
      [{ user_id: 'u1', room_id: 'r-new' }, { user_id: 'u1', room_id: 'r-old' }],
      { onConflict: 'user_id,room_id', ignoreDuplicates: true },
    );
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });

  it('does not badge rooms already marked read in the database', async () => {
    m.sb.from.mockReturnValue(readsTable([{ room_id: 'r-new' }]));
    renderBell();

    await waitFor(() => expect(m.sb.from).toHaveBeenCalledWith('notification_reads'));
    fireEvent.click(screen.getByRole('button', { name: /الإشعارات/ }));
    await waitFor(() => expect(document.querySelectorAll('.notif-item')).toHaveLength(2));
    expect(document.querySelector('.notif-item.unread')).toBeNull();
  });

  it('stores guest read marks in localStorage and closes after opening a room', async () => {
    m.auth.useAuth.mockReturnValue({ user: null, profile: null, ready: true });
    localStorage.setItem(GUEST_KEY, JSON.stringify({ baseline: '2026-01-15T00:00:00Z', read: [] }));
    const { container } = renderBell();

    await waitFor(() => expect(container.querySelector('.hbell-badge')).toHaveTextContent('1'));
    fireEvent.click(screen.getByRole('button', { name: /الإشعارات/ }));
    const item = await waitFor(() => {
      const el = document.querySelector('.notif-item.unread');
      expect(el).toBeTruthy();
      return el;
    });
    fireEvent.click(item);

    await waitFor(() => expect(container.querySelector('.hbell-badge')).toBeNull());
    expect(JSON.parse(localStorage.getItem(GUEST_KEY)).read).toEqual(['r-new']);
    expect(m.sb.from).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows an empty state and closes on Escape or an outside click', async () => {
    m.queries.getRoomReleases.mockResolvedValue({ data: [], error: null });
    renderBell();

    fireEvent.click(screen.getByRole('button', { name: /الإشعارات/ }));
    expect(await screen.findByText('لا توجد إشعارات بعد.')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /الإشعارات/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows an error message if the releases query fails', async () => {
    m.queries.getRoomReleases.mockResolvedValue({ data: null, error: { message: 'boom' } });
    renderBell();

    fireEvent.click(screen.getByRole('button', { name: /الإشعارات/ }));
    expect(await screen.findByText('تعذر تحميل الإشعارات.')).toBeInTheDocument();
  });
});
