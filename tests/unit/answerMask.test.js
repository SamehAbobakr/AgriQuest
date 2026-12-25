import { describe, it, expect } from 'vitest';
import {
  answerWordLengths, answerWordMask, isMaskPlaceholder, normalizedAnswerLetters,
  placeholderForAnswer, wordMaskFromLengths,
} from '../../src/lib/answerMask.js';

describe('answerMask helpers', () => {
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

  it('keeps custom hint placeholders and fills auto masks for multi-word text answers', () => {
    expect(placeholderForAnswer('', 'مستكشف الملفات')).toBe('______ _______');
    expect(placeholderForAnswer('_____________', 'مستكشف الملفات')).toBe('______ _______');
    expect(placeholderForAnswer('______ _______', 'مستكشف الملفات')).toBe('______ _______');
    expect(placeholderForAnswer('', 'الضخ')).toBe('');
    expect(placeholderForAnswer('____', 'الضخ')).toBe('');
    expect(placeholderForAnswer('اكتب الاسم', 'مستكشف الملفات')).toBe('اكتب الاسم');
    expect(placeholderForAnswer('kW', '62.83', 'number')).toBe('kW');
    expect(placeholderForAnswer('', 'AQ{test_flag}', 'flag')).toBe('');
    expect(isMaskPlaceholder('______ _______')).toBe(true);
    expect(isMaskPlaceholder('___{________}')).toBe(false);
    expect(isMaskPlaceholder('اكتب الاسم')).toBe(false);
  });
});
