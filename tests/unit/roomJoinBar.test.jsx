import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const sb = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const auth = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: sb.from, rpc: sb.rpc },
  DIFFICULTY: { easy: 'سهل', medium: 'متوسط', hard: 'صعب' },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: auth.useAuth }));
vi.mock('../../src/lib/queries', () => ({ invalidateLeaderboard: vi.fn() }));
vi.mock('../../src/components/labs/Lab', () => ({
  labInit: () => ({}),
  default: ({ task }) => <div data-testid={`lab-${task.id}`}>{task.title}</div>,
}));

import Room from '../../src/pages/Room.jsx';

const ROOM = {
  id: 'r1', slug: 'join-room', title: 'غرفة الانضمام', description: '', cover_url: null,
  difficulty: 'easy', est_minutes: 30, completion_points: 10, access_status: 'open',
  paths: { slug: 'path-1', name_ar: 'المستوى الأول' },
  tasks: [
    { id: 't1', position: 1, title: 'المختبر الأول', body: '', kind: 'lab', points: 10, hint: '', image_url: null, links: [], lab_type: 'factory', lab_config: {}, main_answer: true },
  ],
};

let joined = false;
let status = { unavailable: false, missing: [] };

function mockFrom(table) {
  const q = {
    select: () => q, eq: () => q, in: () => q, order: () => q,
    maybeSingle: async () => ({
      data: table === 'rooms' ? ROOM : table === 'room_joins' && joined ? { room_id: 'r1', user_id: 'u1' } : null,
      error: null,
    }),
    then: (resolve, reject) => Promise.resolve({ data: null, error: null }).then(resolve, reject),
  };
  return q;
}

function renderRoom() {
  return render(
    <MemoryRouter initialEntries={['/rooms/join-room']}>
      <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
    </MemoryRouter>,
  );
}

const JOIN_TEXT = 'للوصول إلى المحتوى والإجابة عن الأسئلة وفتح المختبرات، يجب عليك الانضمام إلى هذه الغرفة!';

describe('Room join card', () => {
  beforeEach(() => {
    joined = false;
    status = { unavailable: false, missing: [] };
    auth.useAuth.mockReturnValue({ user: { id: 'u1' }, refreshProfile: vi.fn() });
    sb.from.mockImplementation(mockFrom);
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: status, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
  });

  it('shows the join card (text + join button) right under the progress bar, and the header carries no join or lab button', async () => {
    const { container } = renderRoom();
    const card = await waitFor(() => { const c = container.querySelector('.join-bar'); expect(c).toBeTruthy(); return c; });
    expect(card).toHaveTextContent(JOIN_TEXT);
    expect(within(card).getByRole('button', { name: 'انضم إلى الغرفة' })).toBeEnabled();

    // first thing in the content pane, before everything else
    expect(container.querySelector('.pane-content').firstElementChild).toBe(card);

    // progress bar is visible even before joining, at 0%
    const bar = screen.getByRole('progressbar', { name: 'تقدم الغرفة' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar).toHaveTextContent('تقدم الغرفة: 0%');

    // the old green sentence is gone, and the header has neither the join button nor «عرض المختبر»
    expect(screen.queryByText(/اقرأ المهام براحتك/)).toBeNull();
    const actions = container.querySelector('.rh-actions');
    expect(actions).not.toHaveTextContent('انضم');
    expect(actions).not.toHaveTextContent('المختبر');
    expect(within(actions).getByRole('button', { name: /حفظ الغرفة/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /عرض المختبر/ })).toBeNull();
  });

  it('joins the room from the card', async () => {
    const { container } = renderRoom();
    const card = await waitFor(() => { const c = container.querySelector('.join-bar'); expect(c).toBeTruthy(); return c; });
    fireEvent.click(within(card).getByRole('button', { name: 'انضم إلى الغرفة' }));
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('join_room', { p_room: 'r1' }));
  });

  it('asks a visitor without an account to sign in, with the link inside the card', async () => {
    auth.useAuth.mockReturnValue({ user: null, refreshProfile: vi.fn() });
    const { container } = renderRoom();
    const card = await waitFor(() => { const c = container.querySelector('.join-bar'); expect(c).toBeTruthy(); return c; });
    expect(card).toHaveTextContent('سجّل الدخول ثم انضم إلى هذه الغرفة!');
    expect(within(card).getByRole('link', { name: 'سجّل الدخول للانضمام' })).toHaveAttribute('href', '/login');
    expect(container.querySelector('.rh-actions')).not.toHaveTextContent('سجل الدخول للانضمام');
  });

  it('disables the button and explains why when prerequisite rooms are missing or the room is unavailable', async () => {
    status = { unavailable: true, missing: [{ id: 'p1', slug: 'other-room', title: 'غرفة أخرى' }] };
    const { container } = renderRoom();
    const card = await waitFor(() => { const c = container.querySelector('.join-bar'); expect(c).toBeTruthy(); expect(c).toHaveTextContent('أكمل أولا'); return c; });
    expect(within(card).getByRole('button', { name: 'انضم إلى الغرفة' })).toBeDisabled();
    expect(card).toHaveTextContent('هذه الغرفة غير متاحة مؤقتا.');
    expect(within(card).getByRole('link', { name: 'غرفة أخرى' })).toHaveAttribute('href', '/rooms/other-room');
  });

  it('hides the card once the learner has joined, and the lab opens only from its task', async () => {
    joined = true;
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(1));
    expect(container.querySelector('.join-bar')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'تقدم الغرفة' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /عرض المختبر/ })).toBeNull();
    expect(container.querySelector('.rh-actions')).not.toHaveTextContent('المختبر');
    expect(within(container.querySelector('.task')).getByRole('button', { name: /افتح المختبر/ })).toBeEnabled();
  });
});
