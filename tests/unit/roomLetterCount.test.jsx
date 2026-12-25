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

const state = {
  solved: false, rpcResponse: null, question: QUESTION, savedAnswer: 'الضخ', missingWordLengths: false,
  answerKey: 'مستكشف الملفات', updates: [],
};

function mockFrom(table) {
  let cols = '';
  const q = {
    select: (c) => { cols = c || ''; return q; }, eq: () => q, in: () => q, order: () => q,
    update: (patch) => ({
      eq: (col, val) => { state.updates.push({ id: val, ...patch }); return Promise.resolve({ error: null }); },
    }),
    maybeSingle: async () => ({
      data: table === 'rooms' ? ROOM
        : table === 'room_joins' ? { room_id: 'r1', user_id: 'u1' }
        : null,
      error: null,
    }),
    then: (resolve, reject) => {
      const missing = state.missingWordLengths && table === 'task_questions' && /word_lengths/.test(cols);
      const legacyCols = table === 'task_questions' && !/word_lengths/.test(cols);
      const question = legacyCols ? { ...state.question, word_lengths: undefined } : state.question;
      return Promise.resolve({
        data: missing ? null
          : table === 'task_questions' ? [question]
          : table === 'task_question_answers' ? [{ question_id: question.id, answer: state.answerKey }]
          : table === 'task_completions' ? (state.solved ? [{ task_id: 't2' }] : [])
          : table === 'question_completions' ? (state.solved ? [{ question_id: state.question.id, answer: state.savedAnswer }] : [])
          : null,
        error: missing ? { message: 'column task_questions.word_lengths does not exist' } : null,
      }).then(resolve, reject);
    },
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
    state.missingWordLengths = false;
    state.answerKey = 'مستكشف الملفات';
    state.updates = [];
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

  it('never accepts spaces or diacritics in the answer input and caps counted letters', async () => {
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    const check = within(task).getByRole('button', { name: 'تحقق' });

    // Spaces are stripped immediately, while tashkeel stays and is not counted.
    fireEvent.change(input, { target: { value: 'ال ضّخ' } });
    expect(input).toHaveValue('الضّخ');
    expect(check).toBeEnabled();

    // 5 counted letters (with tashkeel and space) still capped at 4 counted letters.
    fireEvent.change(input, { target: { value: 'ال ضّخو' } });
    expect(input).toHaveValue('الضّخ');
    expect(check).toBeEnabled();

    fireEvent.change(input, { target: { value: 'الضخ' } });
    expect(input).toHaveValue('الضخ');
    fireEvent.change(input, { target: { value: 'الضخ ' } });
    expect(input).toHaveValue('الضخ');
    fireEvent.change(input, { target: { value: 'الضخ    ' } });
    expect(input).toHaveValue('الضخ');
    fireEvent.change(input, { target: { value: ' ال ض خ ' } });
    // The space key itself is blocked before it can add anything.
    expect(fireEvent.keyDown(input, { key: ' ' })).toBe(false);
    expect(input).toHaveValue('الضخ');
    expect(check).toBeEnabled();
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

  it('shrinks the remaining mask inline as the student types instead of hiding it', async () => {
    state.question = {
      ...QUESTION, placeholder: '', letter_count: 13, letter_counts: [13], word_lengths: [6, 7],
    };
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    expect(input).toHaveAttribute('placeholder', '______ _______');
    expect(task.querySelector('.q-mask-ghost')).toBeNull();

    fireEvent.change(input, { target: { value: 'مستكشف' } });
    expect(input).toHaveValue('مستكشف');
    expect(task.querySelector('.q-mask-rest')).toHaveTextContent('_______');
    expect(task.querySelector('.q-mask-rest').textContent).toBe(' _______');
    expect(task.querySelector('.q-mask-ghost')).toHaveAttribute('aria-hidden', 'true');

    fireEvent.change(input, { target: { value: 'مستكشف الملفا' } });
    expect(input).toHaveValue('مستكشفالملفا');
    expect(task.querySelector('.q-mask-rest').textContent).toBe(' _');

    // Completing all letters consumes the last dash and removes the overlay.
    fireEvent.change(input, { target: { value: 'مستكشف الملفات' } });
    expect(task.querySelector('.q-mask-ghost')).toBeNull();

    // Custom hint placeholders do not get an inline dash overlay.
    state.question = { ...QUESTION, placeholder: 'اكتب الاسم', letter_count: 13, letter_counts: [13] };
    const view2 = await renderRoom();
    const task2 = view2.container.querySelector('.task');
    const input2 = within(task2).getByLabelText('إجابة السؤال 1');
    fireEvent.change(input2, { target: { value: 'مستكشف' } });
    expect(task2.querySelector('.q-mask-ghost')).toBeNull();
  });

  it('spaces underscore groups by answer words and keeps spaced input working while a letter is missing', async () => {
    state.question = {
      ...QUESTION, placeholder: '', letter_count: 13, letter_counts: [13], word_lengths: [6, 7],
    };
    const { container } = await renderRoom();
    const task = container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    const check = within(task).getByRole('button', { name: 'تحقق' });
    expect(input).toHaveAttribute('placeholder', '______ _______');
    expect(check).toBeDisabled();

    // 12 of 13 letters: the remaining dash stays visible while one letter is still missing.
    fireEvent.change(input, { target: { value: 'مستكشف الملفا' } });
    expect(input).toHaveValue('مستكشفالملفا');
    expect(check).toBeDisabled();

    // Spaces typed or pasted are stripped, so the letter count stays unchanged.
    fireEvent.change(input, { target: { value: 'مستكشف  الملفا' } });
    expect(input).toHaveValue('مستكشفالملفا');
    expect(check).toBeDisabled();

    // The 13th letter completes the answer and enables Check.
    fireEvent.change(input, { target: { value: 'مستكشف الملفات' } });
    expect(input).toHaveValue('مستكشفالملفات');
    expect(check).toBeEnabled();

    // Spaces remain rejected even after the 13th letter completes the answer.
    fireEvent.change(input, { target: { value: 'مستكشف الملفات ' } });
    expect(input).toHaveValue('مستكشفالملفات');
    expect(check).toBeEnabled();
  });

  it('uses the word mask only for auto masks and falls back cleanly before migration 068', async () => {
    // A mask-only admin placeholder is replaced by the spaced auto mask.
    state.question = { ...QUESTION, placeholder: '_____________', letter_count: 13, letter_counts: [13], word_lengths: [6, 7] };
    let view = await renderRoom();
    let task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', '______ _______');
    view.unmount();

    // Custom hint text is kept as-is.
    state.question = { ...QUESTION, placeholder: 'اكتب الاسم', letter_count: 13, letter_counts: [13], word_lengths: [6, 7] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', 'اكتب الاسم');
    view.unmount();

    // A mismatched total is ignored in favour of the normalized letter count.
    state.question = { ...QUESTION, placeholder: '', letter_count: 10, letter_counts: [10], word_lengths: [6, 7] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', '__________');
    view.unmount();

    // Old database without word_lengths: questions still load with the legacy contiguous mask.
    state.missingWordLengths = true;
    state.question = { ...QUESTION, placeholder: '', letter_count: 13, letter_counts: [13], word_lengths: [6, 7] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', '_____________');
    expect(state.updates).toEqual([]);
    view.unmount();

    // A spaced mask already persisted in the public placeholder shows for non-admin users too.
    state.question = { ...QUESTION, placeholder: '______ _______', letter_count: 13, letter_counts: [13], word_lengths: undefined };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', '______ _______');
    expect(state.updates).toEqual([]);
    view.unmount();

    // Flags keep the AQ{...} mask regardless of any word lengths.
    state.missingWordLengths = false;
    state.question = { ...QUESTION, placeholder: '', kind: 'flag', letter_count: 13, letter_counts: [13], word_lengths: [6, 7] };
    view = await renderRoom();
    task = view.container.querySelector('.task');
    expect(within(task).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', 'AQ{_________}');
    view.unmount();
  });

  it('lets an admin derive and persist the spaced mask from protected answers before migration 068', async () => {
    auth.useAuth.mockReturnValue({ user: { id: 'u1' }, profile: { role: 'admin' }, refreshProfile: vi.fn() });
    state.missingWordLengths = true;
    state.question = { ...QUESTION, placeholder: '', letter_count: 13, letter_counts: [13], word_lengths: [6, 7] };
    state.answerKey = 'مستكشف الملفات';
    const view = await renderRoom();
    const task = view.container.querySelector('.task');
    const input = within(task).getByLabelText('إجابة السؤال 1');
    expect(input).toHaveAttribute('placeholder', '______ _______');
    expect(state.updates).toEqual([{ id: 'q1', placeholder: '______ _______' }]);
    view.unmount();

    // A custom hint placeholder is never overwritten by the admin backfill.
    state.updates = [];
    state.question = { ...QUESTION, placeholder: 'اكتب الاسم', letter_count: 13, letter_counts: [13] };
    const view2 = await renderRoom();
    const task2 = view2.container.querySelector('.task');
    expect(within(task2).getByLabelText('إجابة السؤال 1')).toHaveAttribute('placeholder', 'اكتب الاسم');
    expect(state.updates).toEqual([]);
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
