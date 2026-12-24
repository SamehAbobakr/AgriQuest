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
  hint: 'كلمة واحدة من 4 حروف.', placeholder: '____', kind: 'text', letter_count: 4, letter_counts: [4],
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

describe('Room single-answer letter limit', () => {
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

  it('does not render the letter-count line, caps input at 4 letters, disables check until complete, then submits', async () => {
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    const check = within(task).getByRole('button', { name: 'تحقق' });
    expect(input).toHaveAttribute('placeholder', '____');
    expect(task.querySelector('.q-len')).toBeNull();
    expect(task.textContent).not.toContain('عدد الحروف');
    expect(task.textContent).not.toContain('المسموح');
    expect(check).toBeDisabled();

    // Typing/pasting more than 4 letters is cut to the first 4 counted letters.
    fireEvent.change(input, { target: { value: 'الضخوة' } });
    expect(input).toHaveValue('الضخ');
    expect(check).toBeEnabled();
    expect(sb.rpc).not.toHaveBeenCalledWith('submit_question', expect.anything());

    fireEvent.change(input, { target: { value: 'ضخ' } });
    expect(input).toHaveValue('ضخ');
    expect(check).toBeDisabled();

    fireEvent.change(input, { target: { value: 'الضخ' } });
    expect(check).toBeEnabled();
    fireEvent.click(check);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'q1', p_answer: 'الضخ' }));
    expect(screen.queryByRole('button', { name: 'تحقق' })).toBeNull();
    expect(within(task).getByText('إجابة صحيحة')).toBeInTheDocument();
  });

  it('does not count spaces or diacritics toward the cap and still rejects extra letters after them', async () => {
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    const check = within(task).getByRole('button', { name: 'تحقق' });

    fireEvent.change(input, { target: { value: 'ال ضّخ' } });
    expect(input).toHaveValue('ال ضّخ');
    expect(check).toBeEnabled();

    // 5 counted letters (with tashkeel and space) still capped at 4 counted letters.
    fireEvent.change(input, { target: { value: 'ال ضّخو' } });
    expect(input.value.replace(/[\s\u064B-\u065F\u0670\u0640]/g, '').length).toBeLessThanOrEqual(4);
    expect(check).toBeEnabled();

    // Once the answer is complete, trailing spaces are rejected too (typing stops at the end).
    fireEvent.change(input, { target: { value: 'الضخ' } });
    expect(input).toHaveValue('الضخ');
    fireEvent.change(input, { target: { value: 'الضخ ' } });
    expect(input).toHaveValue('الضخ');
    fireEvent.change(input, { target: { value: 'الضخ    ' } });
    expect(input).toHaveValue('الضخ');
  });

  it('keeps the question solved without any letter-count line', async () => {
    state.solved = true;
    state.savedAnswer = 'الضخ';
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    expect(input).toHaveValue('الضخ');
    expect(input).toBeDisabled();
    expect(within(task).getByText('إجابة صحيحة')).toBeInTheDocument();
    expect(task.querySelector('.q-len')).toBeNull();
    expect(task.textContent).not.toContain('عدد الحروف');
  });

  it('sizes the placeholder dashes from the answer letter count and keeps custom hint text', async () => {
    state.question = { ...QUESTION, placeholder: '________', letter_count: 3, letter_counts: [3] };
    let view = await renderRoom();
    let task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', '___');
    view.unmount();

    state.question = { ...QUESTION, placeholder: '', letter_count: 5, letter_counts: [5] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', '_____');
    view.unmount();

    state.question = { ...QUESTION, placeholder: 'اكتب الاسم بالإنجليزية', letter_count: 3, letter_counts: [3] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', 'اكتب الاسم بالإنجليزية');
  });

  it('formats typed and saved answers to upper/lower case per the correct answer', async () => {
    state.question = { ...QUESTION, answer_case: 'upper', placeholder: '', letter_count: 3, letter_counts: [3] };
    let view = await renderRoom();
    let task = view.container.querySelector('.task');
    let input = within(task).getByLabelText('إجابة السؤال 1');
    fireEvent.change(input, { target: { value: 'ssd' } });
    expect(input).toHaveValue('SSD');
    expect(within(task).getByRole('button', { name: 'تحقق' })).toBeEnabled();
    view.unmount();

    state.question = { ...QUESTION, answer_case: 'lower', letter_count: 3, letter_counts: [3] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    input = within(task).getByLabelText('إجابة السؤال 1');
    fireEvent.change(input, { target: { value: 'SSD' } });
    expect(input).toHaveValue('ssd');
    view.unmount();

    state.solved = true;
    state.savedAnswer = 'Ssd';
    state.question = { ...QUESTION, answer_case: 'upper', letter_count: 3, letter_counts: [3] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveValue('SSD');
  });

  it('derives the single cap from letter_counts when letter_count is absent and shows the server mismatch message', async () => {
    state.question = {
      ...QUESTION, id: 'q2', prompt: 'ما اسم الطلمبة التي تُغمر داخل الماء في البئر أو الخزان؟',
      placeholder: '_______', letter_count: null, letter_counts: [7],
    };
    state.rpcResponse = { correct: false, length_mismatch: true, expected_length: 7, expected_lengths: [7] };
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    fireEvent.change(input, { target: { value: 'الغاطسةال' } });
    expect(input).toHaveValue('الغاطسة');
    const check = within(task).getByRole('button', { name: 'تحقق' });
    expect(check).toBeEnabled();
    expect(task.textContent).not.toContain('عدد الحروف:');
    fireEvent.click(check);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_question', { p_question: 'q2', p_answer: 'الغاطسة' }));
    await waitFor(() => expect(within(task).getByRole('status')).toHaveTextContent('عدد الحروف غير مطابق — المطلوب 7 أحرف'));
    expect(within(task).getByRole('button', { name: 'تحقق' })).toBeInTheDocument();
  });
});
