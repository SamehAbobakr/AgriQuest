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
  id: 'r1', slug: 'water-room', title: 'هندسة نظم المياه والري', description: '', cover_url: null,
  difficulty: 'easy', est_minutes: 30, completion_points: 20, access_status: 'open',
  paths: { slug: 'agri-eng-level-1', name_ar: 'المستوى الأول' },
  tasks: [
    {
      id: 't2', position: 2, title: 'كيف تصل المياه إلى المزرعة؟',
      body: '## الشرح\n\n**الوظيفة الأساسية للطلمبة هي الضخ.**', kind: 'question', points: 15,
      hint: null, image_url: null, links: [], lab_type: null, lab_config: null, main_answer: false,
    },
  ],
};

const QUESTION = {
  id: 'q1', task_id: 't2', position: 1, prompt: 'ما الوظيفة الأساسية لطلمبة المياه في نظام الري؟',
  hint: 'كلمة واحدة من 4 حروف.', placeholder: '____', kind: 'text', letter_count: 4,
};

const state = { solved: false, rpcResponse: null, question: QUESTION, savedAnswer: 'الضخ' };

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
      data: table === 'task_questions' ? [state.question]
        : table === 'task_completions' ? (state.solved ? [{ task_id: 't2' }] : [])
        : table === 'question_completions' ? (state.solved ? [{ question_id: state.question.id, answer: state.savedAnswer }] : [])
        : null,
      error: null,
    }).then(resolve, reject),
  };
  return q;
}

async function renderRoom() {
  const utils = render(
    <MemoryRouter initialEntries={['/rooms/water-room']}>
      <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(utils.container.querySelectorAll('.task')).toHaveLength(1));
  return utils;
}

describe('Room short-answer letter-count condition', () => {
  beforeEach(() => {
    state.solved = false;
    state.rpcResponse = null;
    state.question = QUESTION;
    state.savedAnswer = 'الضخ';
    auth.useAuth.mockReturnValue({ user: { id: 'u1' }, refreshProfile: vi.fn() });
    sb.from.mockImplementation(mockFrom);
    sb.rpc.mockImplementation((fn, params) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      if (fn === 'submit_question') {
        if (state.rpcResponse) return Promise.resolve({ data: state.rpcResponse, error: null });
        state.solved = true;
        state.savedAnswer = params?.p_answer ?? 'الضخ';
        return Promise.resolve({ data: { correct: true, task_completed: false, remaining: 1, points: 0, room_completed: false, new_badges: [] }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
  });

  it('shows the underscore placeholder, counts letters, disables check until the count matches, then submits', async () => {
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    expect(input).toHaveAttribute('placeholder', '____');
    const check = within(task).getByRole('button', { name: 'تحقق' });
    expect(within(task).getByText(/عدد الحروف:/)).toHaveTextContent('0/4');
    expect(check).toBeDisabled();

    fireEvent.change(input, { target: { value: 'ضخ' } });
    expect(within(task).getByText(/عدد الحروف:/)).toHaveTextContent('2/4');
    expect(check).toBeDisabled();
    expect(sb.rpc).not.toHaveBeenCalledWith('submit_question', expect.anything());

    fireEvent.change(input, { target: { value: 'الضخ' } });
    expect(within(task).getByText(/عدد الحروف:/)).toHaveTextContent('4/4');
    expect(check).toBeEnabled();
    fireEvent.click(check);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'q1', p_answer: 'الضخ' }));
    expect(screen.queryByRole('button', { name: 'تحقق' })).toBeNull();
    expect(within(task).getByText('إجابة صحيحة')).toBeInTheDocument();
  });

  it('keeps showing the letter count after the question is solved', async () => {
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    fireEvent.change(within(task).getByLabelText('إجابة السؤال 1'), { target: { value: 'الضخ' } });
    fireEvent.click(within(task).getByRole('button', { name: 'تحقق' }));
    await waitFor(() => expect(within(task).getByText('إجابة صحيحة')).toBeInTheDocument());
    expect(task.querySelector('.q-len')).toHaveTextContent('4/4');
  });

  it('supports every question with multiple allowed answer lengths and lists them', async () => {
    state.question = {
      ...QUESTION, id: 'q2', prompt: 'ما الوسيلة التي تُرفع بها المياه الجوفية من البئر إلى الحقل؟',
      placeholder: 'اكتب الإجابة', letter_count: null, letter_counts: [4, 5, 6, 7, 8, 9, 11],
    };
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    const check = within(task).getByRole('button', { name: 'تحقق' });
    const len = task.querySelector('.q-len');
    expect(len).toHaveTextContent('عدد الحروف: 0');
    expect(len).toHaveTextContent('المسموح: 4، 5، 6، 7، 8، 9، 11');
    expect(check).toBeDisabled();

    fireEvent.change(input, { target: { value: 'ضخ' } });
    expect(task.querySelector('.q-len')).toHaveTextContent('عدد الحروف: 2');
    expect(check).toBeDisabled();

    fireEvent.change(input, { target: { value: 'مضخة' } });
    expect(task.querySelector('.q-len')).toHaveTextContent('عدد الحروف: 4');
    expect(task.querySelector('.q-len')).toHaveClass('ok');
    expect(check).toBeEnabled();
    fireEvent.click(check);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'q2', p_answer: 'مضخة' }));

    // Still visible after solving, together with the allowed lengths.
    await waitFor(() => expect(within(task).getByText('إجابة صحيحة')).toBeInTheDocument());
    expect(task.querySelector('.q-len')).toHaveTextContent('عدد الحروف: 4');
    expect(task.querySelector('.q-len')).toHaveTextContent('المسموح: 4، 5، 6، 7، 8، 9، 11');
  });

  it('also accepts another allowed length (طلمبة = 5) and shows the server multi-length mismatch', async () => {
    state.question = {
      ...QUESTION, id: 'q2', prompt: 'ما الوسيلة التي تُرفع بها المياه الجوفية من البئر إلى الحقل؟',
      placeholder: 'اكتب الإجابة', letter_count: null, letter_counts: [4, 5, 6, 7, 8, 9, 11],
    };
    state.rpcResponse = { correct: false, length_mismatch: true, expected_length: null, expected_lengths: [4, 5, 6, 7, 8, 9, 11] };
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    fireEvent.change(within(task).getByLabelText('إجابة السؤال 1'), { target: { value: 'طلمبة' } });
    expect(task.querySelector('.q-len')).toHaveTextContent('عدد الحروف: 5');
    expect(within(task).getByRole('button', { name: 'تحقق' })).toBeEnabled();
    fireEvent.click(within(task).getByRole('button', { name: 'تحقق' }));
    await waitFor(() => expect(within(task).getByRole('status')).toHaveTextContent('عدد الحروف غير مطابق — المسموح 4، 5، 6، 7، 8، 9، 11 حرفًا'));
  });

  it('ignores diacritics in the live letter count and shows the server length mismatch message', async () => {
    state.rpcResponse = { correct: false, length_mismatch: true, expected_length: 4 };
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    fireEvent.change(input, { target: { value: 'الضّخ' } });
    expect(within(task).getByText(/عدد الحروف:/)).toHaveTextContent('4/4');
    const check = within(task).getByRole('button', { name: 'تحقق' });
    expect(check).toBeEnabled();
    fireEvent.click(check);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'q1', p_answer: 'الضّخ' }));
    await waitFor(() => expect(within(task).getByRole('status')).toHaveTextContent('عدد الحروف غير مطابق — المطلوب 4 أحرف'));
    expect(within(task).getByRole('button', { name: 'تحقق' })).toBeInTheDocument();
  });
});
