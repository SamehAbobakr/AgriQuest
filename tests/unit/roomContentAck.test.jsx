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

const ACK_PROMPT = 'راجعت بطاقات المواد والمسارات المهنية.';
const ROOM = {
  id: 'r1', slug: 'water-room', title: 'هندسة نظم المياه والري', description: '', cover_url: null,
  difficulty: 'easy', est_minutes: 30, completion_points: 20, access_status: 'open',
  paths: { slug: 'agri-eng-level-1', name_ar: 'المستوى الأول' },
  tasks: [
    {
      id: 't3', position: 3, title: 'ماذا يدرس مهندس نظم المياه والري وأين يعمل؟',
      body: '## بطاقات المواد والمسارات\n\nمحتوى المهمة', kind: 'question', points: 10,
      hint: null, image_url: null, links: [], lab_type: null, lab_config: null, main_answer: false,
    },
  ],
};

const state = { completed: false, placeholder: 'content_done' };

function mockFrom(table) {
  const q = {
    select: () => q, eq: () => q, in: () => q, order: () => q,
    maybeSingle: async () => ({
      data: table === 'rooms' ? ROOM
        : table === 'room_joins' ? { room_id: 'r1', user_id: 'u1' }
        : null,
      error: null,
    }),
    then: (resolve, reject) => Promise.resolve({
      data: table === 'task_questions'
        ? [{ id: 'qa', task_id: 't3', position: 1, prompt: ACK_PROMPT, hint: null, placeholder: state.placeholder, kind: 'ack' }]
        : table === 'task_completions'
          ? (state.completed ? [{ task_id: 't3' }] : [])
          : table === 'question_completions'
            ? (state.completed ? [{ question_id: 'qa', answer: '' }] : [])
            : null,
      error: null,
    }).then(resolve, reject),
  };
  return q;
}

describe('Room reading-only task completion', () => {
  beforeEach(() => {
    state.completed = false;
    state.placeholder = 'content_done';
    auth.useAuth.mockReturnValue({ user: { id: 'u1' }, refreshProfile: vi.fn() });
    sb.from.mockImplementation(mockFrom);
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'submit_question') {
        state.completed = true;
        return Promise.resolve({ data: { correct: true, task_completed: true, points: 10, room_completed: false, new_badges: [] }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
  });

  it('renders the ack-only content task as a single reading-complete button, not a question form', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/rooms/water-room']}>
        <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(1));
    const task = container.querySelector('.task');
    expect(within(task).queryByText('أجب عن الأسئلة التالية')).toBeNull();
    expect(container.querySelector('.q-input')).toBeNull();
    expect(within(task).getByText(ACK_PROMPT)).toBeInTheDocument();
    expect(within(task).getByText('محتوى المهمة')).toBeInTheDocument();

    const button = within(task).getByRole('button', { name: 'أنهيت قراءة المهمة' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'qa', p_answer: '' }));
    await waitFor(() => expect(within(task).getByText('تمت المهمة')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'أنهيت قراءة المهمة' })).toBeNull();
  });

  it('renders the finish_task placeholder as a single «إنهاء المهمة» button and shows the completed state', async () => {
    state.placeholder = 'finish_task';
    const { container, unmount } = render(
      <MemoryRouter initialEntries={['/rooms/water-room']}>
        <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(1));
    const task = container.querySelector('.task');
    expect(within(task).queryByText('أجب عن الأسئلة التالية')).toBeNull();
    expect(within(task).queryByRole('button', { name: 'أنهيت قراءة المهمة' })).toBeNull();
    const button = within(task).getByRole('button', { name: 'إنهاء المهمة' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'qa', p_answer: '' }));
    await waitFor(() => expect(within(task).getByText('تمت المهمة')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'إنهاء المهمة' })).toBeNull();
    unmount();

    // Already completed on load: shows the completed state without a finish button.
    state.completed = true;
    const again = render(
      <MemoryRouter initialEntries={['/rooms/water-room']}>
        <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(again.container.querySelectorAll('.task')).toHaveLength(1));
    expect(within(again.container.querySelector('.task')).getByText('تمت المهمة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إنهاء المهمة' })).toBeNull();
  });
});
