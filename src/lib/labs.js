export const LAB_TYPES = {
  image_match: 'مطابقة الصور', drag_drop: 'السحب والإفلات', multiple_choice: 'اختيار من متعدد',
  calc: 'حسابات هندسية', diagnosis: 'تشخيص الأعطال', simulation: 'محاكاة تفاعلية', hotspots: 'نقاط على الصورة',
  tractor: 'جولة داخل الجرار', engine: 'داخل محرك الجرار',
  receiving: 'استلام وفحص الشحنة',
  factory: 'جولة داخل مصنع العصائر',
  watercards: 'تحدي البطاقات الزمني',
  pathfinder: 'اكتشاف المسار التعليمي',
  pcbuild: 'مكونات الكمبيوتر',
  workshop_safety: 'جولة تفتيش الورشة',
  explore_network: 'اكتشف الشبكة',
  tractor_workshop: 'ورشة صيانة الجرارات',
  engineering_drawing: 'تحدي اللوحة الهندسية',
};
const FN = { sqrt: Math.sqrt, pow: Math.pow, min: Math.min, max: Math.max, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log, exp: Math.exp, PI: Math.PI };
// Only digits, operators, parentheses and whitelisted identifiers are allowed; ^ means power.
export function evalFormula(formula, vars) {
  if (typeof formula !== 'string' || !/^[\w+\-*/().,\s^]*$/.test(formula)) return NaN;
  const ids = formula.match(/[A-Za-z_]\w*/g) || [];
  if (ids.some((i) => !Object.hasOwn(vars, i) && !Object.hasOwn(FN, i))) return NaN;
  try {
    const v = new Function(...Object.keys(FN), ...Object.keys(vars), `"use strict";return (${formula.replace(/\^/g, '**')});`)(...Object.values(FN), ...Object.values(vars));
    return Number.isFinite(v) ? v : NaN;
  } catch { return NaN; }
}
