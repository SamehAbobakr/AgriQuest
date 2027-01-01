// Shared answer-mask helpers. They mirror the database normalization in _norm_ar:
// letters are compared case-insensitively after dropping spaces, tashkeel and tatweel,
// and normalizing hamza/ya/ta-marbuta variants.

const AR_NORM = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه' };

// Limit counted letters while retaining word separators for text answers.
export function limitAnswerLetters(value, max, allowSpaces = false) {
  const s = String(value ?? '');
  let count = 0;
  let out = '';
  for (const ch of s) {
    if (/\s/.test(ch)) {
      if (allowSpaces && out && !out.endsWith(' ') && (!(max > 0) || count < max)) out += ' ';
    } else if (/[\u064B-\u065F\u0670\u0640]/.test(ch)) out += ch;
    else if (!(max > 0) || count < max) { out += ch; count++; }
  }
  return out;
}

// Normalized counted letters of a value (same as countAnswerLetters in QuestionsEditor).
export function normalizedAnswerLetters(value) {
  const clean = String(value ?? '')
    .toLowerCase()
    .replace(/[\s\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱىة]/g, (c) => AR_NORM[c]);
  return [...clean];
}

// Word lengths of the single canonical answer key: 'مستكشف الملفات' -> [6, 7].
// Legacy '|' keys collapse to their first non-empty alternative, like _single_question_answer.
export function answerWordLengths(answer) {
  const raw = String(answer ?? '');
  const canonical = raw.split('|').map((part) => part.trim())
    .find((part) => normalizedAnswerLetters(part).length > 0) ?? '';
  return canonical.split(/\s+/)
    .map((word) => normalizedAnswerLetters(word).length)
    .filter((n) => n > 0);
}

// Underscore mask from a list of word lengths: [6, 7] -> '______ _______'.
export function wordMaskFromLengths(wordLengths) {
  const lens = Array.isArray(wordLengths)
    ? wordLengths.filter((n) => Number.isInteger(n) && n > 0)
    : [];
  if (!lens.length) return '';
  return lens.map((n) => '_'.repeat(n)).join(' ');
}

// Same mask, but only when the derived lengths agree with the displayed letter count.
export function answerWordMask(wordLengths, maxLetters) {
  const lens = Array.isArray(wordLengths)
    ? wordLengths.filter((n) => Number.isInteger(n) && n > 0)
    : [];
  if (!lens.length) return '';
  if (maxLetters && lens.reduce((a, b) => a + b, 0) !== maxLetters) return '';
  return wordMaskFromLengths(lens);
}

// True for placeholders that are only underscores/dashes/spaces (an auto mask, not custom hint text).
export function isMaskPlaceholder(value) {
  return /^[_\-\s‐‑‒–—]+$/.test(String(value ?? '').trim());
}

// Remaining underscore mask shown inline after the typed letters:
//   remainingAnswerMask('______ _______', 'مستك') -> '___ _______'
// Spaces stay where they are so word groups remain separated; typed spaces/tashkeel do not consume dashes.
// Returns '' for custom placeholder text, non-mask placeholders, or when every dash was consumed.
export function remainingAnswerMask(mask, typedValue) {
  const source = String(mask ?? '');
  if (!/^[_\s]+$/.test(source) || !source.includes('_')) return '';
  let remaining = normalizedAnswerLetters(typedValue).length;
  let out = '';
  for (const ch of source) {
    if (ch === '_' && remaining > 0) { remaining -= 1; continue; }
    out += ch;
  }
  return out.includes('_') ? out : '';
}

// Placeholder stored for a question when saving it from the admin editor.
//   * custom hint text is always kept as written;
//   * text answers of two or more words get the spaced mask (e.g. '______ _______'), which
//     keeps the word boundary visible in the public placeholder before migration 068 is applied;
//   * single-word answers clear an auto/mask-only placeholder so the UI derives it from letter_count.
export function placeholderForAnswer(currentPlaceholder, answer, kind = 'text') {
  const cur = String(currentPlaceholder ?? '').trim();
  if (kind !== 'text') return cur;
  if (cur && !isMaskPlaceholder(cur)) return cur;
  const lens = answerWordLengths(answer);
  if (lens.length > 1) return wordMaskFromLengths(lens);
  return '';
}
