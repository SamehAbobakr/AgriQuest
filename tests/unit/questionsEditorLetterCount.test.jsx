import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.mock('../../src/lib/supabase', () => ({ supabase: { from: vi.fn() } }));

import QuestionsEditor, {
  answerLetterCounts, countAnswerLetters, validateQuestions,
} from '../../src/pages/admin/QuestionsEditor.jsx';

const q = (patch = {}) => ({
  id: 'q1', prompt: 'سؤال', hint: '', placeholder: '', kind: 'text', answer: 'إجابة', tolerance: '', ...patch,
});

describe('QuestionsEditor letter-count standard', () => {
  it('counts letters after the same normalization as the database', () => {
    expect(countAnswerLetters('الضّخ')).toBe(4);
    expect(countAnswerLetters('الضخ')).toBe(4);
    expect(countAnswerLetters('الغاطسه')).toBe(7);
    expect(countAnswerLetters('الغاطسة')).toBe(7);
    expect(countAnswerLetters('  هوا ء ')).toBe(4);
    expect(countAnswerLetters('أإآٱىة')).toBe(6);
  });

  it('derives the allowed letter counts from every accepted alternative', () => {
    expect(answerLetterCounts('طلمبة|مضخة|الطلمبة')).toEqual([4, 5, 7]);
    expect(answerLetterCounts('الضخ|الضّخ')).toEqual([4]);
    expect(answerLetterCounts('اختبار|تجربة')).toEqual([5, 6]);
    expect(answerLetterCounts('هواء|الهواء|هواء فقط|الهواء فقط|air')).toEqual([3, 4, 6, 7, 9]);
    expect(answerLetterCounts('')).toEqual([]);
    expect(answerLetterCounts(' | ')).toEqual([]);
  });

  it('validates that every non-ack question has a usable answer key and accepts ack without one', () => {
    expect(validateQuestions([q()])).toBe('');
    expect(validateQuestions([q({ prompt: '' })])).toMatch(/اكتب نص السؤال/);
    expect(validateQuestions([q({ answer: '' })])).toMatch(/اكتب الإجابة الصحيحة/);
    expect(validateQuestions([q({ answer: ' | ' })])).toMatch(/إجابة صحيحة صالحة/);
    expect(validateQuestions([q({ kind: 'ack', answer: '' })])).toBe('');
    expect(validateQuestions([q({ kind: 'number', answer: '62.83', tolerance: '0.3' })])).toBe('');
  });

  it('shows the auto-derived letter count(s) for non-ack questions only', () => {
    const text = render(
      <QuestionsEditor value={[q({ answer: 'طلمبة|مضخة' })]} onChange={vi.fn()} />,
    );
    const line = text.container.querySelector('.qe-len');
    expect(line).toBeTruthy();
    expect(line.textContent).toContain('عدد الحروف');
    expect(line.textContent).toContain('4، 5');
    expect(line.textContent).toContain('يُحسب تلقائيًا');
    text.unmount();

    const ack = render(
      <QuestionsEditor value={[q({ kind: 'ack', answer: '' })]} onChange={vi.fn()} />,
    );
    expect(ack.container.querySelector('.qe-len')).toBeNull();
    ack.unmount();
  });
});
