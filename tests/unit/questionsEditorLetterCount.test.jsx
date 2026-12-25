import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.mock('../../src/lib/supabase', () => ({ supabase: { from: vi.fn() } }));

import { supabase } from '../../src/lib/supabase';
import QuestionsEditor, {
  answerLetterCount, countAnswerLetters, saveQuestions, validateQuestions,
} from '../../src/pages/admin/QuestionsEditor.jsx';

const q = (patch = {}) => ({
  id: 'q1', prompt: 'سؤال', hint: '', placeholder: '', kind: 'text', answer: 'إجابة', tolerance: '', ...patch,
});

describe('QuestionsEditor single-answer letter count', () => {
  it('counts letters after the same normalization as the database', () => {
    expect(countAnswerLetters('الضّخ')).toBe(4);
    expect(countAnswerLetters('الضخ')).toBe(4);
    expect(countAnswerLetters('الغاطسه')).toBe(7);
    expect(countAnswerLetters('الغاطسة')).toBe(7);
    expect(countAnswerLetters('  هوا ء ')).toBe(4);
    expect(countAnswerLetters('أإآٱىة')).toBe(6);
  });

  it('derives one letter count from the single stored answer', () => {
    expect(answerLetterCount('طلمبة')).toBe(5);
    expect(answerLetterCount('الضخ')).toBe(4);
    expect(answerLetterCount('62.83')).toBe(5);
    expect(answerLetterCount('')).toBe(0);
    expect(answerLetterCount('   ')).toBe(0);
  });

  it('validates one answer per question and rejects multi-answer keys', () => {
    expect(validateQuestions([q()])).toBe('');
    expect(validateQuestions([q({ prompt: '' })])).toMatch(/اكتب نص السؤال/);
    expect(validateQuestions([q({ answer: '' })])).toMatch(/اكتب الإجابة الصحيحة/);
    expect(validateQuestions([q({ answer: ' | ' })])).toMatch(/إجابة واحدة فقط/);
    expect(validateQuestions([q({ answer: 'طلمبة|مضخة' })])).toMatch(/إجابة واحدة فقط/);
    expect(validateQuestions([q({ answer: 'الضخ|الضّخ' })])).toMatch(/إجابة واحدة فقط/);
    expect(validateQuestions([q({ kind: 'ack', answer: '' })])).toBe('');
    expect(validateQuestions([q({ kind: 'number', answer: '62.83', tolerance: '0.3' })])).toBe('');
  });

  it('shows the auto-derived single letter count for non-ack questions only', () => {
    const text = render(
      <QuestionsEditor value={[q({ answer: 'طلمبة' })]} onChange={vi.fn()} />,
    );
    const line = text.container.querySelector('.qe-len');
    expect(line).toBeTruthy();
    expect(line.textContent).toContain('عدد الحروف');
    expect(line.textContent).toContain('5');
    expect(line.textContent).toContain('إجابة واحدة فقط');
    expect(text.container.textContent).not.toContain('لقبول أكثر من صياغة');
    text.unmount();

    const ack = render(
      <QuestionsEditor value={[q({ kind: 'ack', answer: '' })]} onChange={vi.fn()} />,
    );
    expect(ack.container.querySelector('.qe-len')).toBeNull();
    ack.unmount();
  });

  it('saves a spaced placeholder for multi-word text answers and preserves custom placeholders', async () => {
    const calls = [];
    supabase.from.mockReset();
    supabase.from.mockImplementation((table) => {
      if (table === 'task_questions') {
        return {
          select: () => ({ eq: async () => ({ data: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }], error: null }) }),
          update: (row) => { calls.push({ table, op: 'update', row }); return { eq: async () => ({ error: null }) }; },
        };
      }
      return {
        upsert: async (row) => { calls.push({ table, op: 'upsert', row }); return { error: null }; },
      };
    });
    await saveQuestions('t1', [
      q({ id: 'q1', placeholder: '', answer: 'مستكشف الملفات' }),
      q({ id: 'q2', placeholder: 'اكتب الاسم', answer: 'مستكشف الملفات' }),
      q({ id: 'q3', placeholder: '____', answer: 'الضخ' }),
    ]);
    const placeholders = calls.filter((c) => c.table === 'task_questions').map((c) => c.row.placeholder);
    expect(placeholders).toEqual(['______ _______', 'اكتب الاسم', null]);
  });
});
