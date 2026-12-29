import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { ImageField } from './Crud';
import { LAB_TYPES, evalFormula } from '../../lib/labs';
import { presetTask } from '../../lib/workshopChallenge';
import RichEditor from './RichEditor';
import QuestionsEditor, { loadQuestions, saveQuestions, validateQuestions } from './QuestionsEditor';
import PageLoader from '../../components/PageLoader';

const uid = () => 'i' + Math.random().toString(36).slice(2, 8);
const T = (k, l, x) => ({ k, l, ...x });
const TXT = (k = 'text', l = 'النص') => T(k, l);
const CORRECT = T('k_correct', 'صحيح', { t: 'checkbox' });
const EXPL = T('k_explanation', 'الشرح الذي يظهر بعد الحل الصحيح', { t: 'textarea' });
// k_* fields are the answer key: split() moves them out of the public config into task_answers.lab_key
const SPEC = {
  image_match: { top: [], arrays: [
    { k: 'items', title: 'الصور', fields: [T('image_url', 'الصورة', { t: 'image' }), T('alt', 'وصف نصي للصورة'), T('k_option', 'الإجابة الصحيحة', { t: 'select', from: 'options' })] },
    { k: 'options', title: 'الخيارات (يمكن إضافة خيارات مشتتة)', fields: [TXT()] }] },
  drag_drop: { top: [], arrays: [
    { k: 'slots', title: 'الأماكن أو الخطوات بالترتيب', fields: [TXT('label', 'الاسم'), T('k_item', 'العنصر الصحيح', { t: 'select', from: 'items' })] },
    { k: 'items', title: 'العناصر القابلة للسحب (يمكن إضافة مشتتات)', fields: [TXT()] }] },
  multiple_choice: { top: [T('scene', 'المشهد التفاعلي', { t: 'select', options: [
      { value: 'workshop_challenge', label: 'تحدي ورشة المهندس' }, { value: '', label: 'بدون مشهد (سؤال اختيار من متعدد عادي)' },
      { value: 'solar_pump', label: 'لعبة طلمبة الطاقة الشمسية' },
      { value: 'grain_silo', label: 'صومعة الحبوب — أنقذ شحنة القمح' },
      { value: 'livestock', label: 'منشآت الإنتاج الحيواني — وصّل الصور الحقيقية' }] }),
    T('flag', 'إظهار العلم بعد الحل الصحيح', { t: 'checkbox' }), T('multiple', 'السماح بأكثر من إجابة صحيحة', { t: 'checkbox' }), EXPL], arrays: [
    { k: 'options', title: 'الخيارات', fields: [TXT(), CORRECT] }] },
  calc: { top: [T('unit', 'الوحدة (مثل kW)', { ltr: true }), T('decimals', 'المنازل العشرية المطلوبة', { t: 'number' }),
    T('k_answer', 'الإجابة الصحيحة', { t: 'number' }), T('k_tolerance', 'النطاق المقبول ±', { t: 'number' }), EXPL], arrays: [] },
  diagnosis: { top: [T('image_url', 'صورة (اختياري)', { t: 'image' }), EXPL], arrays: [
    { k: 'symptoms', title: 'الأعراض', fields: [TXT()] },
    { k: 'measurements', title: 'القياسات', fields: [TXT('label', 'القياس'), T('value', 'القيمة')] },
    { k: 'diagnoses', title: 'التشخيصات المحتملة (واحد صحيح)', fields: [TXT(), CORRECT] },
    { k: 'fixes', title: 'الإجراءات المقترحة (اختياري، واحد صحيح)', fields: [TXT(), CORRECT] }] },
  simulation: { top: [T('instruction', 'المطلوب من المتعلم', { t: 'textarea' }), EXPL], arrays: [
    { k: 'controls', title: 'عناصر التحكم (القيم الصحيحة نطاق لكل عنصر)', named: 'v', fields: [T('id', 'اسم المتغير (إنجليزي)', { ltr: true }), TXT('label', 'الاسم'), T('unit', 'الوحدة', { ltr: true }),
      T('min', 'الأدنى', { t: 'number' }), T('max', 'الأعلى', { t: 'number' }), T('step', 'الخطوة', { t: 'number' }), T('def', 'القيمة الابتدائية', { t: 'number' }),
      T('k_min', 'أدنى قيمة صحيحة', { t: 'number' }), T('k_max', 'أعلى قيمة صحيحة', { t: 'number' })] },
    { k: 'outputs', title: 'المخرجات المحسوبة', named: 'o', fields: [T('id', 'المعرف', { ltr: true }), TXT('label', 'الاسم'), T('unit', 'الوحدة', { ltr: true }),
      T('formula', 'المعادلة (مثال: 2*PI*rpm*torque/60000)', { ltr: true }), T('decimals', 'المنازل العشرية', { t: 'number' })] }] },
  hotspots: { top: [T('image_url', 'الصورة', { t: 'image' })], visual: true, arrays: [
    { k: 'prompts', title: 'ما يطلب تحديده', fields: [TXT('text', 'المطلوب'), T('k_x', '', { t: 'rect' })] }] },
  tractor: { top: [T('flag', 'إظهار العلم بعد الحل الصحيح', { t: 'checkbox' }),
    T('word_prompt', 'السؤال النظري (إجابة بكلمة واحدة)'), T('word_length', 'عدد حروف الإجابة', { t: 'number' }),
    T('word_hint', 'تلميح قصير (اختياري)'), T('k_word', 'كلمة الإجابة الصحيحة'), EXPL], arrays: [
    { k: 'options', title: 'خيارات سؤال التحدي', fields: [TXT(), CORRECT] }] },
  engine: { top: [T('flag', 'إظهار العلم بعد الحل الصحيح', { t: 'checkbox' }),
    T('challenge_prompt', 'نص التحدي العملي'), EXPL], arrays: [
    { k: 'challenge_options', title: 'خيارات التحدي العملي (المعرفات المطلوبة: piston، cylinder، rod، crankshaft)', fields: [T('id', 'المعرف (إنجليزي)', { ltr: true }), TXT(), CORRECT] }] },
  receiving: { custom: 'receiving',
    top: [T('k_answer', 'الكمية المقبولة الصحيحة', { t: 'number' }), T('k_unit', 'الوحدة (مثل كجم)', { ltr: true }),
      T('k_tolerance', 'النطاق المقبول ±', { t: 'number' }), EXPL] },
  factory: { top: [T('flag', 'إظهار العلم بعد الحل الصحيح', { t: 'checkbox' }), EXPL], arrays: [
    { k: 'stations', title: 'محطات المصنع (حدد لكل محطة ترتيبها الصحيح في خط الإنتاج من 1 إلى عدد المحطات)', fields: [
      T('id', 'المعرف (إنجليزي)', { ltr: true }), T('name', 'الاسم بالعربي'), T('en', 'الاسم بالإنجليزي', { ltr: true }),
      T('image_url', 'صورة المعدة الحقيقية', { t: 'image' }), T('short', 'وصف قصير جدًا للوظيفة (يظهر في خيارات التحدي المصغّر)'),
      T('info', 'شرح وظيفة المعدة', { t: 'textarea' }), T('fit', 'طريقة العرض: cover أو contain (اختياري)', { ltr: true }),
      T('k_step', 'الترتيب الصحيح في خط الإنتاج (1-5)', { t: 'number' })] },
    { k: 'faults', title: 'سيناريوهات الأعطال (اختبر نفسك)', fields: [
      T('id', 'المعرف (إنجليزي)', { ltr: true }), T('text', 'وصف العطل أو العَرَض', { t: 'textarea' }),
      T('k_station', 'المحطة المسؤولة', { t: 'select', from: 'stations' })] }] },
};

const init = (type) => ({ ...Object.fromEntries(SPEC[type].top.filter((f) => !f.k.startsWith('k_')).map((f) => [f.k, f.t === 'checkbox' ? false : ''])), ...Object.fromEntries(SPEC[type].arrays.map((a) => [a.k, []])), ...(type === 'tractor' ? { word_length: 6, word_hint: 'يبدأ بحرف الألف' } : {}), ...(type === 'engine' ? { k_parts: ['piston', 'cylinder', 'rod', 'crankshaft'] } : {}), ...(type === 'receiving' ? { groups: [{ id: 'g1', title: '', weight: 0, options: [{ id: 'a', text: '' }, { id: 'b', text: '' }] }] } : {}), ...(type === 'factory' ? { stations: [{ id: 'washing', name: '', en: '', image_url: '', short: '', info: '', fit: '', k_step: 1 }], faults: [{ id: 'f1', text: '', k_station: '' }] } : {}) });
function splitGroupRow(r) {
  const { options = [], ...rest } = r;
  const row = { ...rest };
  if (options.length) row.options = options.map((o) => { const c = { ...o }; delete c.k_correct; return c; });
  const kk = {};
  for (const [f, x] of Object.entries(rest)) if (f.startsWith('k_') && x !== '' && x != null) kk[f.slice(2)] = x;
  if (options.length) kk.options = Object.fromEntries(options.map((o) => [o.id, { correct: !!o.k_correct }]));
  return { row, kk };
}
function split(d) {
  const cfg = {}; const key = {};
  for (const [k, v] of Object.entries(d)) {
    if (k.startsWith('k_')) { if (v !== '' && v != null) key[k.slice(2)] = v; continue; }
    if (!Array.isArray(v)) { cfg[k] = v; continue; }
    if (k === 'groups') {
      cfg[k] = v.map((r) => { const { row, kk } = splitGroupRow(r); if (Object.keys(kk).length) (key[k] ??= {})[r.id] = kk; return row; });
      continue;
    }
    cfg[k] = v.map((r) => { const o = {}; const kk = {};
      for (const [f, x] of Object.entries(r)) { if (f.startsWith('k_')) { if (x !== '' && x != null) kk[f.slice(2)] = x; } else o[f] = x; }
      if (Object.keys(kk).length) (key[k] ??= {})[r.id] = kk; return o; });
  }
  return { cfg, key };
}
function merge(cfg, key) {
  const d = { ...cfg };
  for (const [k, v] of Object.entries(key || {})) {
    if (k === 'groups' && v && typeof v === 'object') {
      d[k] = (cfg[k] || []).map((r) => {
        const gk = v[r.id] || {};
        return { ...r, options: (r.options || []).map((o) => ({ ...o, ...(gk.options?.[o.id] ? { k_correct: gk.options[o.id].correct } : {}) })) };
      });
      continue;
    }
    if (Array.isArray(cfg[k]) && v && typeof v === 'object') d[k] = cfg[k].map((r) => ({ ...r, ...Object.fromEntries(Object.entries(v[r.id] || {}).map(([f, x]) => [`k_${f}`, x])) }));
    else d[`k_${k}`] = v;
  }
  return d;
}
const num = (x) => x !== '' && x != null && !Number.isNaN(Number(x));
function validate(type, d) {
  const A = (k) => d[k] || [];
  for (const a of SPEC[type].arrays) if (A(a.k).some((r) => 'text' in r && !String(r.text).trim())) return 'املأ نصوص كل العناصر أو احذف الفارغ منها';
  const one = (rows) => rows.filter((o) => o.k_correct).length === 1;
  switch (type) {
    case 'image_match': return A('items').length < 1 ? 'أضف صورة واحدة على الأقل' : A('options').length < 2 ? 'أضف خيارين على الأقل' : A('items').some((i) => !i.image_url || !i.k_option) ? 'لكل صورة رابط وإجابة صحيحة' : '';
    case 'drag_drop': return A('slots').length < 2 || A('items').length < A('slots').length ? 'أضف مكانين على الأقل وعناصر بعددهم أو أكثر' : A('slots').some((s) => !s.k_item) ? 'حدد العنصر الصحيح لكل مكان' : new Set(A('slots').map((s) => s.k_item)).size < A('slots').length ? 'لا يصح تكرار العنصر نفسه في مكانين' : '';
    case 'multiple_choice': { const c = A('options').filter((o) => o.k_correct).length; return A('options').length < 2 ? 'أضف خيارين على الأقل' : c < 1 ? 'حدد إجابة صحيحة واحدة على الأقل' : !d.multiple && c > 1 ? 'فعل «أكثر من إجابة» أو اترك إجابة واحدة' : ''; }
    case 'calc': return num(d.k_answer) ? '' : 'أدخل الإجابة الصحيحة رقما';
    case 'diagnosis': return A('diagnoses').length < 2 || !one(A('diagnoses')) ? 'أضف تشخيصين على الأقل مع تحديد واحد صحيح' : A('fixes').length && !one(A('fixes')) ? 'حدد إجراء صحيحا واحدا' : '';
    case 'simulation': { const ids = A('controls').map((c) => c.id);
      if (!ids.length || ids.some((i) => !/^[a-z_][a-z0-9_]*$/.test(i)) || new Set(ids).size < ids.length) return 'أسماء المتغيرات فريدة وبحروف إنجليزية صغيرة';
      if (A('controls').some((c) => !num(c.min) || !num(c.max) || c.min >= c.max)) return 'حدد أدنى وأعلى صحيحين لكل عنصر تحكم';
      if (!A('controls').some((c) => num(c.k_min) || num(c.k_max))) return 'حدد نطاق قيم صحيحا لعنصر تحكم واحد على الأقل';
      const vars = Object.fromEntries(A('controls').map((c) => [c.id, Number(c.def ?? c.min)]));
      return A('outputs').some((o) => Number.isNaN(evalFormula(o.formula, vars))) ? 'معادلة مخرج غير صالحة (استخدم أسماء المتغيرات فقط)' : ''; }
    case 'hotspots': return !d.image_url ? 'ارفع الصورة' : !A('prompts').length ? 'أضف مطلوبا واحدا على الأقل' : A('prompts').some((p) => !num(p.k_x)) ? 'ارسم منطقة لكل مطلوب' : '';
    case 'tractor': { const c = A('options').filter((o) => o.k_correct).length;
      if (A('options').length < 2 || c !== 1) return 'أضف خيارين على الأقل مع تحديد إجابة صحيحة واحدة لسؤال التحدي';
      if (!String(d.word_prompt || '').trim()) return 'اكتب نص السؤال النظري';
      const w = Array.from(String(d.k_word || '').replace(/\s/g, ''));
      if (!w.length) return 'اكتب كلمة الإجابة الصحيحة للسؤال النظري';
      return Number(d.word_length) === w.length ? '' : `عدد الحروف لازم يساوي طول كلمة الإجابة (${w.length})`; }
    case 'engine': { const one = (rows) => rows.length >= 2 && rows.filter((o) => o.k_correct).length === 1 && rows.every((o) => String(o.id || '').trim()) && new Set(rows.map((o) => o.id)).size === rows.length;
      if (!one(A('challenge_options'))) return 'التحدي العملي: أضف خيارين على الأقل بمعرفات فريدة وحدد إجابة صحيحة واحدة';
      const ids = A('challenge_options').map((o) => o.id);
      return ['piston', 'cylinder', 'rod', 'crankshaft'].every((x) => ids.includes(x)) ? '' : 'خيارات التحدي العملي لازم تشمل المعرفات: piston و cylinder و rod و crankshaft'; }
    case 'receiving': {
      if (!num(d.k_answer)) return 'أدخل الكمية المقبولة الصحيحة رقما';
      if (!A('groups').length) return 'أضف مجموعة واحدة على الأقل';
      if (A('groups').some((g) => !String(g.title || '').trim() || !num(g.weight))) return 'املأ اسم ووزن كل مجموعة';
      if (A('groups').some((g) => g.options.length < 2 || g.options.filter((o) => o.k_correct).length !== 1)) return 'كل مجموعة تحتاج خيارين على الأقل وإجابة صحيحة واحدة';
      return '';
    }
    case 'factory': {
      const st = A('stations');
      if (st.length < 2) return 'أضف محطتين على الأقل للمصنع';
      if (st.some((s) => !/^[a-z_][a-z0-9_]*$/.test(String(s.id || '').trim()))) return 'معرفات المحطات لازم تكون بحروف إنجليزية صغيرة وأرقام وشرطة سفلية';
      if (new Set(st.map((s) => s.id)).size !== st.length) return 'معرفات المحطات لازم تكون فريدة';
      if (st.some((s) => !String(s.name || '').trim() || !String(s.en || '').trim() || !s.image_url || !String(s.short || '').trim() || !String(s.info || '').trim())) return 'املأ لكل محطة: الاسم بالعربي والإنجليزي والصورة والوصف القصير والشرح';
      const steps = st.map((s) => Number(s.k_step));
      if (st.some((s, i) => !num(s.k_step) || !Number.isInteger(steps[i]) || steps[i] < 1 || steps[i] > st.length) || new Set(steps).size !== st.length) return `حدد ترتيبًا صحيحًا فريدًا لكل محطة من 1 إلى ${st.length}`;
      const fl = A('faults');
      if (!fl.length) return 'أضف سيناريو عطل واحدًا على الأقل';
      if (fl.some((f) => !/^[a-z_][a-z0-9_]*$/.test(String(f.id || '').trim()))) return 'معرفات الأعطال لازم تكون بحروف إنجليزية صغيرة وأرقام وشرطة سفلية';
      if (new Set(fl.map((f) => f.id)).size !== fl.length) return 'معرفات الأعطال لازم تكون فريدة';
      if (fl.some((f) => !String(f.text || '').trim() || !st.some((s) => s.id === f.k_station))) return 'لكل عطل اكتب الوصف واختر المحطة المسؤولة';
      return '';
    }
    default: return 'نوع غير معروف';
  }
}

function Cell({ f, r, draft, onChange }) {
  const v = r[f.k] ?? '';
  if (f.t === 'checkbox') return <label className="inline"><input type="checkbox" checked={!!v} onChange={(e) => onChange(e.target.checked)} />{f.l}</label>;
  if (f.t === 'rect') return <span className={r.k_x != null ? 'ok' : 'note'}>{r.k_x != null ? 'حددت المنطقة' : 'لم تحدد المنطقة'}</span>;
  if (f.t === 'image') return <div><label>{f.l}</label><ImageField value={v} onChange={onChange} /></div>;
  if (f.t === 'select') { const opts = f.options || (draft[f.from] || []).map((o) => ({ value: o.id, label: o.text || o.name || o.label || o.id }));
    return <label>{f.l}<select value={v} onChange={(e) => onChange(e.target.value)}>
      {!f.options && <option value="">—</option>}
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>; }
  if (f.t === 'textarea') return <label>{f.l}<textarea rows={3} value={v} onChange={(e) => onChange(e.target.value)} /></label>;
  return <label>{f.l}<input type={f.t === 'number' ? 'number' : 'text'} step={f.t === 'number' ? 'any' : undefined} dir={f.ltr ? 'ltr' : undefined} value={v}
    onChange={(e) => onChange(f.t === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} /></label>;
}

function Rows({ a, draft, setD }) {
  const rows = draft[a.k] || [];
  const up = (i, p) => setD({ [a.k]: rows.map((r, n) => (n === i ? { ...r, ...p } : r)) });
  const add = () => setD({ [a.k]: [...rows, { id: a.named ? `${a.named}${rows.length + 1}` : uid(), ...Object.fromEntries(a.fields.filter((f) => !f.k.startsWith('k_') && f.k !== 'id').map((f) => [f.k, f.t === 'checkbox' ? false : (a.named && f.k === 'step' ? 1 : '')])) }] });
  return (<fieldset className="rows"><legend>{a.title}</legend>
    {rows.map((r, i) => (<div key={i} className="card row-edit">
      {a.fields.map((f) => <Cell key={f.k} f={f} r={r} draft={draft} onChange={(v) => up(i, { [f.k]: v })} />)}
      <button type="button" className="btn ghost danger" onClick={() => setD({ [a.k]: rows.filter((_, n) => n !== i) })}>حذف</button></div>))}
    <button type="button" className="btn ghost" onClick={add}>إضافة</button></fieldset>);
}

function ReceivingEditor({ draft, setD }) {
  const groups = draft.groups || [];
  const patchGroup = (id, p) => setD({ groups: groups.map((g) => g.id === id ? { ...g, ...p } : g) });
  const patchOption = (gid, oid, p) => setD({ groups: groups.map((g) => g.id === gid ? { ...g, options: g.options.map((o) => o.id === oid ? { ...o, ...p } : o) } : g) });
  const setCorrect = (gid, oid) => setD({ groups: groups.map((g) => g.id === gid ? { ...g, options: g.options.map((o) => ({ ...o, k_correct: o.id === oid })) } : g) });
  const addGroup = () => setD({ groups: [...groups, { id: `g${groups.length + 1}-${Math.random().toString(36).slice(2, 6)}`, title: '', weight: 0, options: [{ id: 'a', text: '' }, { id: 'b', text: '' }] }] });
  const addOption = (gid) => { const g = groups.find((x) => x.id === gid); if (!g) return; const id = `o${g.options.length + 1}-${Math.random().toString(36).slice(2, 5)}`; patchGroup(gid, { options: [...g.options, { id, text: '' }] }); };
  const removeGroup = (gid) => setD({ groups: groups.filter((g) => g.id !== gid) });
  const removeOption = (gid, oid) => patchGroup(gid, { options: groups.find((g) => g.id === gid)?.options.filter((o) => o.id !== oid) || [] });
  return (<fieldset className="rows"><legend>مجموعات الشحنة والقرار الصحيح</legend>
    {groups.map((g, gi) => (<div key={g.id} className="card row-edit">
      <div className="qe-grid">
        <label>اسم المجموعة {gi + 1}<input value={g.title} onChange={(e) => patchGroup(g.id, { title: e.target.value })} /></label>
        <label>الوزن (كغ)<input type="number" min="0" value={g.weight} onChange={(e) => patchGroup(g.id, { weight: Number(e.target.value) })} /></label>
      </div>
      <div className="recv-opts" style={{ marginTop: 8 }}>
        {g.options.map((o, oi) => (<div className="recv-opt" key={o.id}>
          <input type="radio" name={`correct-${g.id}`} checked={!!o.k_correct} onChange={() => setCorrect(g.id, o.id)} aria-label={`الخيار ${oi + 1} هو الإجابة الصحيحة`} />
          <input value={o.text} placeholder="نص الخيار" onChange={(e) => patchOption(g.id, o.id, { text: e.target.value })} />
          <button type="button" className="btn ghost danger sm" onClick={() => removeOption(g.id, o.id)}>حذف</button>
        </div>))}
      </div>
      <div className="row"><button type="button" className="btn ghost sm" onClick={() => addOption(g.id)}>إضافة خيار</button><button type="button" className="btn ghost danger sm" onClick={() => removeGroup(g.id)}>حذف المجموعة</button></div>
    </div>))}
    <button type="button" className="btn ghost" onClick={addGroup}>إضافة مجموعة</button>
  </fieldset>);
}

function HotspotDraw({ draft, setD }) {
  const [act, setAct] = useState(null); const [from, setFrom] = useState(null);
  const ps = draft.prompts || []; const cur = act || ps[0]?.id;
  if (!draft.image_url || !ps.length) return <p className="muted">ارفع الصورة وأضف المطلوبات ثم ارسم مناطقها هنا.</p>;
  const pt = (e) => { const r = e.currentTarget.getBoundingClientRect(); return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) }; };
  const set = (a, b) => { const q = (n) => +n.toFixed(2); setD({ prompts: ps.map((p) => (p.id === cur ? { ...p, k_x: q(Math.min(a.x, b.x)), k_y: q(Math.min(a.y, b.y)), k_w: q(Math.abs(a.x - b.x)), k_h: q(Math.abs(a.y - b.y)) } : p)) }); };
  return (<div><label>المنطقة التي ترسمها الآن<select value={cur} onChange={(e) => setAct(e.target.value)}>{ps.map((p, i) => <option key={p.id} value={p.id}>{i + 1}. {p.text}</option>)}</select></label>
    <p className="muted">اسحب على الصورة لرسم مستطيل المنطقة الصحيحة.</p>
    <div className="hs-wrap draw" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = pt(e); setFrom(p); set(p, p); }}
      onPointerMove={(e) => from && set(from, pt(e))} onPointerUp={() => setFrom(null)}>
      <img src={draft.image_url} alt="" draggable={false} />
      {ps.map((p, i) => p.k_x != null && <span key={p.id} className={`rect ${p.id === cur ? 'on' : ''}`} style={{ left: `${p.k_x}%`, top: `${p.k_y}%`, width: `${p.k_w}%`, height: `${p.k_h}%` }}>{i + 1}</span>)}
    </div></div>);
}

export default function LabEditor() {
  const [rooms, setRooms] = useState([]); const [room, setRoom] = useState(''); const [rows, setRows] = useState(null);
  const [f, setF] = useState(null); const [editing, setEditing] = useState(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.from('rooms').select('id,title').order('title').then(({ data }) => { setRooms(data || []); if (data?.length) setRoom(data[0].id); }); }, []);
  const load = async () => { if (!room) return setRows([]); const { data } = await supabase.from('tasks').select('*').eq('room_id', room).eq('kind', 'lab').order('position'); setRows(data || []); };
  useEffect(() => { load(); }, [room]); // eslint-disable-line
  async function open(t) {
    setMsg(''); setEditing(t || null);
    if (!t) return setF({ title: '', body: '', hint: '', image_url: '', links: '', points: 10, position: (rows?.length || 0) + 1, lab_type: 'multiple_choice', draft: init('multiple_choice'), questions: [] });
    const { data } = await supabase.from('task_answers').select('lab_key').eq('task_id', t.id).maybeSingle();
    setF({ title: t.title, body: t.body || '', hint: t.hint || '', image_url: t.image_url || '', links: t.links || '', points: t.points, position: t.position, lab_type: t.lab_type, draft: merge(t.lab_config, data?.lab_key), questions: await loadQuestions(t.id) });
  }
  async function save(e) {
    e.preventDefault(); const err = (SPEC[f.lab_type] ? validate(f.lab_type, f.draft) : '') || validateQuestions(f.questions || []); if (err) return setMsg(err);
    setBusy(true); setMsg('');
    try {
      const locked = !SPEC[f.lab_type]; const { cfg, key } = locked ? {} : split(f.draft);
      const row = { room_id: room, kind: 'lab', lab_type: f.lab_type, ...(locked ? {} : { lab_config: cfg }), title: f.title, body: f.body || null, hint: f.hint || null, image_url: f.image_url || null, links: f.links || null, points: Number(f.points), position: Number(f.position) };
      const q = editing ? supabase.from('tasks').update(row).eq('id', editing.id) : supabase.from('tasks').insert(row);
      const { data, error } = await q.select().single(); if (error) throw error;
      // Keep an existing flag answer when editing a lab; only clear it for a brand-new task.
      if (!locked) { const { error: e2 } = await supabase.from('task_answers').upsert({ task_id: data.id, lab_key: key, ...(editing ? {} : { answer: null }) }); if (e2) throw e2; }
      await saveQuestions(data.id, f.questions || []);
      setF(null); await load();
    } catch (er) { setMsg(er.message); } finally { setBusy(false); }
  }
  async function remove(t) { if (!window.confirm('حذف اللاب نهائيا؟')) return; const { error } = await supabase.from('tasks').delete().eq('id', t.id); if (error) setMsg('تعذر الحذف'); else load(); }
  const setD = (p) => setF((x) => ({ ...x, draft: { ...x.draft, ...p } }));
  const spec = f && (SPEC[f.lab_type] || { top: [], arrays: [], locked: true });
  return (<section>
    <div className="row"><label className="inline">الغرفة<select value={room} onChange={(e) => setRoom(e.target.value)}>{rooms.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
      <button className="btn" onClick={() => open(null)} disabled={!room}>إضافة لاب</button></div>
    {msg && !f && <p className="err" role="alert">{msg}</p>}
    {rows === null && <PageLoader compact text="جار التحميل…" />}
    {rows?.length === 0 && <p className="muted">لا توجد لابات في هذه الغرفة بعد.</p>}
    <ul className="list">{rows?.map((r) => <li key={r.id} className="card row"><span>{r.position}. {r.title} — {LAB_TYPES[r.lab_type]} ({r.points} XP)</span>
      <span className="acts"><button className="btn ghost" onClick={() => open(r)}>تعديل</button><button className="btn ghost danger" onClick={() => remove(r)}>حذف</button></span></li>)}</ul>
    {f && (<form className="card form" onSubmit={save}>
      <h3>{editing ? 'تعديل لاب' : 'لاب جديد'}</h3>
      {!editing && <button type="button" className="btn" onClick={() => setF({ ...f, ...presetTask() })}>تعبئة قالب تحدي ورشة المهندس</button>}
      <div className="field"><label htmlFor="lt">نوع اللاب</label><select id="lt" value={f.lab_type} disabled={!!editing} onChange={(e) => setF({ ...f, lab_type: e.target.value, draft: init(e.target.value) })}>
        {Object.entries(LAB_TYPES).filter(([k]) => SPEC[k] || k === f.lab_type).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="field"><label htmlFor="lti">العنوان</label><input id="lti" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
      <div className="field"><label htmlFor="lb">شرح المهمة (يظهر بجانب التطبيق، ويقبل جداول وصورا ورسوم Animation)</label><RichEditor id="lb" value={f.body} onChange={(x) => setF((o) => ({ ...o, body: x }))} /></div>
      <div className="field"><QuestionsEditor value={f.questions} onChange={(x) => setF((o) => ({ ...o, questions: x }))} /></div>
      <div className="field"><label htmlFor="lh">تلميح مجاني (اختياري)</label><textarea id="lh" rows={2} value={f.hint} onChange={(e) => setF({ ...f, hint: e.target.value })} /></div>
      <div className="field"><label>صورة المهمة (اختياري)</label><ImageField resizable value={f.image_url} onChange={(x) => setF({ ...f, image_url: x })} /></div>
      <div className="field"><label htmlFor="ll">روابط (اختياري)</label><textarea id="ll" rows={3} dir="auto" value={f.links} onChange={(e) => setF({ ...f, links: e.target.value })} /><small className="muted">رابط في كل سطر بصيغة: العنوان | https://example.com</small></div>
      <div className="row"><label>النقاط<input type="number" min="0" required value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></label>
        <label>الترتيب<input type="number" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></label></div>
      {spec.top.map((t) => <Cell key={t.k} f={t} r={f.draft} draft={f.draft} onChange={(v) => setD({ [t.k]: v })} />)}
      {spec.custom === 'receiving' ? <ReceivingEditor draft={f.draft} setD={setD} /> : spec.arrays.map((a) => <Rows key={a.k} a={a} draft={f.draft} setD={setD} />)}
      {spec.visual && <HotspotDraw draft={f.draft} setD={setD} />}
      {spec.locked ? <small className="muted">إعدادات هذا النوع (الجولات ومفتاح الإجابة) تُعدَّل من ملف SQL، ويمكنك هنا تعديل الشرح والأسئلة والتلميح فقط.</small> : <small className="muted">الحقول الخاصة بالإجابة الصحيحة تحفظ في جدول سري ولا تصل للمتعلمين.</small>}
      {msg && <p className="err" role="alert">{msg}</p>}
      <div className="row"><button className="btn" disabled={busy}>حفظ</button><button type="button" className="btn ghost" onClick={() => setF(null)}>إلغاء</button></div>
    </form>)}
  </section>);
}
