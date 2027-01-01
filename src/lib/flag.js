// Shared flag helpers. Every flag on the platform is written as QLX{...}; legacy
// AGRI{...} / AQ{...} prefixes are rewritten to QLX{...} and Arabic diacritics (tashkeel)
// are never kept in flag input. The server applies the same normalisation in _canon_flag.
export const FLAG_PREFIX = 'QLX{';

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const FLAG_START = /^\s*(?:AGRI|AQ|QLX)\s*\{/i;

export function stripTashkeel(value) {
  return String(value ?? '').replace(DIACRITICS, '');
}

// Normalises a flag while the learner/admin types it: no tashkeel, QLX{ prefix.
export function normalizeFlagInput(value) {
  return stripTashkeel(value).replace(FLAG_START, FLAG_PREFIX);
}

// Canonical form used for flag comparison (trimmed, no tashkeel, QLX{ prefix).
export function canonicalFlag(value) {
  const s = normalizeFlagInput(value).trim();
  const m = s.match(/^QLX\{(.*)\}$/i);
  return m ? `${FLAG_PREFIX}${m[1]}}` : s;
}
