// Arabic rank names for the 21 learner levels. The production `levels` table still stores the
// original English labels (migration 057), so every UI that shows a rank maps it through here.
// Unknown levels fall back to the database label and finally to «المستوى N».
export const RANKS_AR = {
  1: 'مبتدئ',
  2: 'متعلّم',
  3: 'ممارس',
  4: 'باحث',
  5: 'صاحب رؤية',
  6: 'رحّالة',
  7: 'ماهر',
  8: 'مُبتكر',
  9: 'مُبدع',
  10: 'عارف',
  11: 'أستاذ',
  12: 'مُرشد',
  13: 'أسطورة',
  14: 'حارس',
  15: 'عملاق',
  16: 'حكيم',
  17: 'رائد',
  18: 'قائد',
  19: 'سامٍ',
  20: 'أسطوري',
  21: 'سيّد الأساطير',
};

export function rankName(level, fallback = '') {
  const n = Number(level);
  return RANKS_AR[n] || fallback || (Number.isFinite(n) && n > 0 ? `المستوى ${n}` : '—');
}

export const hexOf = (n) => `0x${Number(n).toString(16).toUpperCase()}`;
