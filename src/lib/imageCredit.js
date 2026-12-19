// تعليقات الصور في المحتوى قد تحمل سطر المصدر والترخيص («— صورة: فلان، CC BY-SA 4.0، ويكيميديا كومنز»).
// المصادر كلها تُعرض في صفحة الخصوصية («مصادر الصور»)، فنحذف هذا الجزء من النص الظاهر تحت الصورة.
const DASH_CREDIT = /\s*[—–-]\s*(?:الصورة|صورة)\s*:.*$/u;
const PAREN_CREDIT = /\s*\([^()]*(?:CC\s*BY|Flickr|Wikimedia|ويكيميديا|فليكر)[^()]*\)\s*$/iu;
export function stripCredit(text) {
  if (!text) return '';
  return String(text).replace(DASH_CREDIT, '').replace(PAREN_CREDIT, '').trim();
}

// «Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز» ← { author, license, source }
const LICENSE = /CC\s*BY|CC0|ملكية عامة|public domain/i;
const SOURCE = /ويكيميديا|wikimedia|flickr/i;
export function parseCredit(credit) {
  const parts = String(credit || '').split(/[،,]/).map((p) => p.trim().replace(/^رخصة\s+/, '')).filter(Boolean);
  const license = parts.find((p) => LICENSE.test(p)) || '';
  const source = parts.find((p) => !LICENSE.test(p) && SOURCE.test(p)) || '';
  const author = parts.find((p) => !LICENSE.test(p) && !SOURCE.test(p)) || source;
  return { author, license, source };
}

// يجمّع نتائج image_credits() حسب المصدر ثم صاحب الصورة والرخصة، ويتجاهل من ذُكر مسبقا في `known`.
export function groupCredits(rows, known = []) {
  const map = new Map();
  (Array.isArray(rows) ? rows : []).forEach((r) => {
    const c = parseCredit(r.credit);
    if (!c.author || known.some((k) => k.toLowerCase() === c.author.toLowerCase())) return;
    const src = c.source || 'مصادر أخرى';
    const key = `${c.author}|${c.license}`;
    if (!map.has(src)) map.set(src, new Map());
    const g = map.get(src);
    if (!g.has(key)) g.set(key, { author: c.author, license: c.license, labels: new Set() });
    if (r.label) g.get(key).labels.add(r.label);
  });
  return [...map.entries()].map(([source, g]) => ({ source, items: [...g.values()].map((x) => ({ ...x, labels: [...x.labels] })) }));
}
