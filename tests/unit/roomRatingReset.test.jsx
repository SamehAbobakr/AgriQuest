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
  default: () => null,
}));

import Room from '../../src/pages/Room.jsx';

const ROOM = {
  id: 'r1', slug: 'rate-room', title: 'غرفة التقييم', description: '', cover_url: null,
  difficulty: 'easy', est_minutes: 30, completion_points: 10, access_status: 'open',
  paths: { slug: 'path-1', name_ar: 'المستوى الأول' },
  tasks: [
    { id: 't1', position: 1, title: 'المهمة الأولى', body: '', kind: 'question', points: 10, hint: '', image_url: null, links: [], main_answer: true },
  ],
};

const state = { joined: true, completed: true, ratingScore: null };

function mockFrom(table) {
  const q = {
    select: () => q, eq: () => q, in: () => q, order: () => q,
    maybeSingle: async () => {
      let data = null;
      if (table === 'rooms') data = ROOM;
      else if (table === 'room_joins') data = state.joined ? { room_id: 'r1', user_id: 'u1', completed_at: state.completed ? '2026-01-01T00:00:00Z' : null } : null;
      else if (table === 'saved_rooms') data = null;
      else if (table === 'room_ratings') data = state.ratingScore ? { score: state.ratingScore } : null;
      return { data, error: null };
    },
    then: (resolve, reject) => {
      let data = [];
      if (table === 'task_completions') data = state.completed ? [{ task_id: 't1' }] : [];
      return Promise.resolve({ data, error: null }).then(resolve, reject);
    },
  };
  return q;
}

function renderRoom() {
  return render(
    <MemoryRouter initialEntries={['/rooms/rate-room']}>
      <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Room rating + reset progress', () => {
  let refreshProfile;

  beforeEach(() => {
    state.joined = true; state.completed = true; state.ratingScore = null;
    refreshProfile = vi.fn();
    auth.useAuth.mockReturnValue({ user: { id: 'u1' }, refreshProfile });
    sb.from.mockImplementation(mockFrom);
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'rate_room') return Promise.resolve({ data: null, error: null });
      if (fn === 'reset_room_progress') return Promise.resolve({ data: { tasks: 1 }, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
  });

  it('shows the 1–10 recommendation widget after the tasks only once the room is completed', async () => {
    state.completed = false;
    const { container, unmount } = renderRoom();
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(1));
    expect(screen.queryByText('ما مدى احتمالية أن توصي بهذه الغرفة للآخرين؟')).toBeNull();
    unmount();

    state.completed = true;
    const again = renderRoom();
    await waitFor(() => expect(again.container.querySelector('.room-rate')).toBeTruthy());
    const panel = again.container.querySelector('.room-rate');
    expect(within(panel).getByText('ما مدى احتمالية أن توصي بهذه الغرفة للآخرين؟')).toBeInTheDocument();
    // the widget sits right after the task list
    const pane = again.container.querySelector('.pane-content');
    expect(pane.lastElementChild).toBe(panel);
    for (let n = 1; n <= 10; n += 1) expect(within(panel).getByRole('button', { name: `${n} من 10` })).toBeEnabled();
    expect(within(panel).getByRole('button', { name: 'أرسل الآن' })).toBeDisabled();
  });

  it('submits the picked score through rate_room and confirms the thank-you message', async () => {
    sb.rpc.mockImplementation((fn, args) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'rate_room') return Promise.resolve({ data: { score: args.p_score, updated: false }, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelector('.room-rate')).toBeTruthy());
    const panel = container.querySelector('.room-rate');
    const submit = within(panel).getByRole('button', { name: 'أرسل الآن' });
    expect(submit).toBeDisabled();
    fireEvent.click(within(panel).getByRole('button', { name: '9 من 10' }));
    expect(within(panel).getByRole('button', { name: '9 من 10' })).toHaveAttribute('aria-pressed', 'true');
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('rate_room', { p_room: 'r1', p_score: 9 }));
    await waitFor(() => expect(within(panel).getByText('تم إرسال تقييمك، شكرًا لك!')).toBeInTheDocument());
    expect(within(panel).getByRole('button', { name: 'تحديث التقييم' })).toBeEnabled();
  });

  it('preloads an existing rating, lets the learner change it and reports an update', async () => {
    state.ratingScore = 7;
    sb.rpc.mockImplementation((fn, args) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'rate_room') return Promise.resolve({ data: { score: args.p_score, updated: true }, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelector('.room-rate')).toBeTruthy());
    const panel = container.querySelector('.room-rate');
    expect(within(panel).getByRole('button', { name: '7 من 10' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel).getByRole('button', { name: 'تحديث التقييم' })).toBeEnabled();
    expect(within(panel).getByText(/تقييمك الحالي/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: '10 من 10' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'تحديث التقييم' }));
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('rate_room', { p_room: 'r1', p_score: 10 }));
    await waitFor(() => expect(within(panel).getByText('تم تحديث تقييمك، شكرًا لك!')).toBeInTheDocument());
  });

  it('shows a helpful message when the rating RPC is not deployed yet', async () => {
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'rate_room') return Promise.resolve({ data: null, error: { message: 'Could not find the function public.rate_room' } });
      return Promise.resolve({ data: null, error: null });
    });
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelector('.room-rate')).toBeTruthy());
    const panel = container.querySelector('.room-rate');
    fireEvent.click(within(panel).getByRole('button', { name: '8 من 10' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'أرسل الآن' }));
    await waitFor(() => expect(within(panel).getByRole('alert')).toHaveTextContent('066_room_ratings_reset_progress.sql'));
  });

  it('hides the Options menu for visitors/joiners and exposes Reset Progress only after joining', async () => {
    state.joined = false;
    const { container, unmount } = renderRoom();
    await waitFor(() => expect(container.querySelector('.join-bar')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /الخيارات/ })).toBeNull();
    unmount();

    state.joined = true;
    const again = renderRoom();
    await waitFor(() => expect(again.container.querySelectorAll('.task')).toHaveLength(1));
    expect(screen.getByRole('button', { name: /الخيارات/ })).toBeInTheDocument();
  });

  it('arms and confirms Reset Progress in a dialog: calls reset_room_progress, clears progress and reloads the room', async () => {
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'reset_room_progress') { state.completed = false; return Promise.resolve({ data: { tasks: 1, points: 20 }, error: null }); }
      return Promise.resolve({ data: null, error: null });
    });
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(1));
    expect(container.querySelector('.room-rate')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /الخيارات/ }));
    const menu = screen.getByRole('menu', { name: 'خيارات الغرفة' });
    fireEvent.click(within(menu).getByRole('menuitem', { name: /إعادة ضبط التقدم/ }));
    // nothing is reset until the learner confirms in the modal
    expect(sb.rpc).not.toHaveBeenCalledWith('reset_room_progress', expect.anything());
    expect(screen.queryByRole('menu')).toBeNull();
    const dialog = screen.getByRole('dialog', { name: 'إعادة ضبط تقدمك' });
    expect(dialog).toHaveTextContent('ستحتفظ بنقاطك في بقية الغرف');
    expect(within(dialog).getByText(/سيتم حذف جميع إجاباتك/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء' }));
    expect(screen.queryByRole('dialog', { name: 'إعادة ضبط تقدمك' })).toBeNull();
    expect(sb.rpc).not.toHaveBeenCalledWith('reset_room_progress', expect.anything());

    fireEvent.click(screen.getByRole('button', { name: /الخيارات/ }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /إعادة ضبط التقدم/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'إعادة ضبط تقدمك' })).getByRole('button', { name: /نعم، أعد ضبط تقدمي/ }));
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('reset_room_progress', { p_room: 'r1' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('تمت إعادة ضبط تقدمك في هذه الغرفة'));
    expect(screen.queryByRole('dialog', { name: 'إعادة ضبط تقدمك' })).toBeNull();
    // reloaded room is back in progress: task is not marked done, widget is hidden
    await waitFor(() => expect(container.querySelector('.task').classList.contains('done')).toBe(false));
    expect(container.querySelector('.room-rate')).toBeNull();
    expect(refreshProfile).toHaveBeenCalled();
  });

  it('keeps progress untouched and shows an error inside the reset dialog when reset_room_progress fails', async () => {
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'reset_room_progress') return Promise.resolve({ data: null, error: { message: 'Could not find the function public.reset_room_progress' } });
      return Promise.resolve({ data: null, error: null });
    });
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: /الخيارات/ }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /إعادة ضبط التقدم/ }));
    const dialog = screen.getByRole('dialog', { name: 'إعادة ضبط تقدمك' });
    fireEvent.click(within(dialog).getByRole('button', { name: /نعم، أعد ضبط تقدمي/ }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('066_room_ratings_reset_progress.sql'));
    expect(container.querySelector('.task').classList.contains('done')).toBe(true);
    expect(container.querySelector('.room-rate')).toBeTruthy();
    expect(refreshProfile).not.toHaveBeenCalled();
  });
});
