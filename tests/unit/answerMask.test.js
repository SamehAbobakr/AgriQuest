import { describe, it, expect } from 'vitest';
import {
  answerWordLengths, answerWordMask, isMaskPlaceholder, limitAnswerLetters, normalizedAnswerLetters,
  placeholderForAnswer, remainingAnswerMask, wordMaskFromLengths,
} from '../../src/lib/answerMask.js';

describe('answerMask helpers', () => {
  it('allows spaces in text answers without counting them as letters', () => {
    expect(limitAnswerLetters('System ', 17, true)).toBe('System ');
    expect(limitAnswerLetters('System Information', 17, true)).toBe('System Information');
    expect(limitAnswerLetters('System InformationX', 17, true)).toBe('System Information');
    expect(limitAnswerLetters('مستكشف الملفات', 13, true)).toBe('مستكشف الملفات');
    expect(limitAnswerLetters('QLX{A B}', 7)).toBe('QLX{AB}');
  });
  it('derives normalized word lengths from the single canonical answer', () => {
    expect(answerWordLengths('مستكشف الملفات')).toEqual([6, 7]);
    expect(answerWordLengths('  مستكشِف   الملفــات  ')).toEqual([6, 7]);
    expect(answerWordLengths('Operating  System')).toEqual([9, 6]);
    expect(answerWordLengths('الضّخ')).toEqual([4]);
    expect(answerWordLengths('اختبار|تجربة')).toEqual([6]);
    expect(answerWordLengths('')).toEqual([]);
    expect(answerWordLengths('   ')).toEqual([]);
    expect(normalizedAnswerLetters('أإآٱىة')).toHaveLength(6);
  });

  it('builds spaced underscore masks and rejects a mismatched total', () => {
    expect(wordMaskFromLengths([6, 7])).toBe('______ _______');
    expect(wordMaskFromLengths([4])).toBe('____');
    expect(wordMaskFromLengths([0, -1, 3, 1.5, '6'])).toBe('___');
    expect(answerWordMask([6, 7], 13)).toBe('______ _______');
    expect(answerWordMask([6, 7], 12)).toBe('');
    expect(answerWordMask(null, 13)).toBe('');
  });

  it('shrinks the underscore mask inline as letters are typed', () => {
    expect(remainingAnswerMask('___________', '')).toBe('___________');
    expect(remainingAnswerMask('___________', 'ddd')).toBe('________');
    expect(remainingAnswerMask('___________', 'd d')).toBe('_________');
    expect(remainingAnswerMask('___________', 'd d d')).toBe('________');
    expect(remainingAnswerMask('___________', 'الضّخ')).toBe('_______');
    expect(remainingAnswerMask('___________', 'الضخ')).toBe('_______');
    expect(remainingAnswerMask('______ _______', 'مستكشف')).toBe(' _______');
    expect(remainingAnswerMask('______ _______', 'مستكشف الملفا')).toBe(' _');
    expect(remainingAnswerMask('______ _______', 'مستكشف الملفات')).toBe('');
    expect(remainingAnswerMask('______ _______', 'مستكشف  ')).toBe(' _______');
    expect(remainingAnswerMask('______ _______', '   ')).toBe('______ _______');
    expect(remainingAnswerMask('اكتب الاسم', 'اكتب')).toBe('');
    expect(remainingAnswerMask('QLX{________}', 'QLX{')).toBe('');
  });

  it('keeps custom hint placeholders and fills auto masks for multi-word text answers', () => {
    expect(placeholderForAnswer('', 'مستكشف الملفات')).toBe('______ _______');
    expect(placeholderForAnswer('_____________', 'مستكشف الملفات')).toBe('______ _______');
    expect(placeholderForAnswer('______ _______', 'مستكشف الملفات')).toBe('______ _______');
    expect(placeholderForAnswer('', 'الضخ')).toBe('');
    expect(placeholderForAnswer('____', 'الضخ')).toBe('');
    expect(placeholderForAnswer('اكتب الاسم', 'مستكشف الملفات')).toBe('اكتب الاسم');
    expect(placeholderForAnswer('kW', '62.83', 'number')).toBe('kW');
    expect(placeholderForAnswer('', 'QLX{test_flag}', 'flag')).toBe('');
    expect(isMaskPlaceholder('______ _______')).toBe(true);
    expect(isMaskPlaceholder('___{________}')).toBe(false);
    expect(isMaskPlaceholder('اكتب الاسم')).toBe(false);
  });
});
