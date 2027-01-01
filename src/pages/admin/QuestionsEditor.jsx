import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { placeholderForAnswer } from '../../lib/answerMask';
import { normalizeFlagInput } from '../../lib/flag';

const KINDS = [{ value: 'text', label: 'نص (كلمة أو جملة قصيرة)' }, { value: 'number', label: 'رقم (مع نطاق مقبول)' }, { value: 'flag', label: 'Flag (مطابقة حرفية)' }, { value: 'ack', label: 'بدون إجابة (تأكيد فقط)' }];
const tmp = () => `new-${Math.random().toString(36).slice(2, 9)}`;
const blankQuestion = () => ({ id: tmp(), isNew: true, prompt: '', hint: '', placeholder: '', kind: 'text', answer: '', tolerance: '' });
const AR_NORM = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه' };

// نفس طريقة عد الحروف في قاعدة البيانات (_norm_ar): تجاهل المسافات والتشكيل والتطويل
// وتوحيد الهمزات والألف المقصورة والتاء المربوطة.
export function countAnswerLetters(value) {
  const clean = String(value ?? '').replace(/[\s\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱىة]/g, (c) => AR_NORM[c]);
  return [...clean].length;
}

// السؤال يقبل إجابة واحدة فقط: عدد حروفها بعد التطبيع نفسه المستخدم في قاعدة البيانات.
export function answerLetterCount(answer) {
  return countAnswerLetters(String(answer ?? '').toLowerCase());
}

export async function loadQuestions(taskId) {
  const { data: qs } = await supabase.from('task_questions').select('*').eq('task_id', taskId).order('position');
  if (!qs?.length) return [];
  const { data: as } = await supabase.from('task_question_answers').select('question_id,answer,tolerance').in('question_id', qs.map((q) => q.id));
  const m = Object.fromEntries((as || []).map((a) => [a.question_id, a]));
  return qs.map((q) => ({ ...q, hint: q.hint ?? '', placeholder: q.placeholder ?? '', answer: m[q.id]?.answer ?? '', tolerance: m[q.id]?.tolerance ?? '' }));
}

// رسالة خطأ بالعربية أو '' إن كانت الأسئلة سليمة
export function validateQuestions(list) {
  for (let i = 0; i < list.length; i += 1) {
    const q = list[i]; const n = `السؤال ${i + 1}`;
    if (!String(q.prompt).trim()) return `${n}: اكتب نص السؤال`;
    if (q.kind !== 'ack' && !String(q.answer).trim()) return `${n}: اكتب الإجابة الصحيحة`;
    if (q.kind !== 'ack' && String(q.answer).includes('|')) return `${n}: كل سؤال يقبل إجابة واحدة فقط — اكتب إجابة واحدة بدون |`;
    if (q.kind !== 'ack' && answerLetterCount(q.answer) === 0) return `${n}: اكتب إجابة صحيحة صالحة`;
    if (q.kind === 'number') {
      if (Number.isNaN(Number(String(q.answer).replace(',', '.')))) return `${n}: الإجابة يجب أن تكون رقما`;
      if (q.tolerance !== '' && q.tolerance != null && Number.isNaN(Number(q.tolerance))) return `${n}: النطاق المقبول رقم`;
    }
  }
  return '';
}

export async function saveQuestions(taskId, list) {
  const { data: old } = await supabase.from('task_questions').select('id').eq('task_id', taskId);
  const keep = new Set(list.filter((q) => !q.isNew).map((q) => q.id));
  const gone = (old || []).map((o) => o.id).filter((id) => !keep.has(id));
  if (gone.length) { const { error } = await supabase.from('task_questions').delete().in('id', gone); if (error) throw error; }
  for (let i = 0; i < list.length; i += 1) {
    const q = list[i];
    // Multi-word text answers get a spaced auto mask in the public placeholder (e.g. '______ _______');
    // custom hint text is preserved, and single-word answers rely on the automatic letter-count mask.
    const placeholder = placeholderForAnswer(q.placeholder, q.answer, q.kind);
    const row = { task_id: taskId, position: i + 1, prompt: String(q.prompt).trim(), hint: String(q.hint || '').trim() || null, placeholder: placeholder || null, kind: q.kind };
    let id = q.id;
    if (q.isNew) { const { data, error } = await supabase.from('task_questions').insert(row).select('id').single(); if (error) throw error; id = data.id; }
    else { const { error } = await supabase.from('task_questions').update(row).eq('id', id); if (error) throw error; }
    const tol = q.kind === 'number' ? (q.tolerance === '' || q.tolerance == null ? 0 : Number(q.tolerance)) : null;
    const answer = q.kind === 'ack' ? 'ack' : (q.kind === 'flag' ? normalizeFlagInput(q.answer).trim() : String(q.answer).trim());
    const { error } = await supabase.from('task_question_answers').upsert({ question_id: id, answer, tolerance: tol });
    if (error) throw error;
  }
}

// قائمة الأسئلة الفرعية للمهمة: لكل سؤال نص (يقبل جداول وصور) وإجابة سرية وتلميح اختياري.
export default function QuestionsEditor({ value, onChange }) {
  const list = Array.isArray(value) ? value : [];
  const up = (i, p) => onChange(list.map((q, n) => (n === i ? { ...q, ...p } : q)));
  const move = (i, d) => { const a = [...list]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
  return (<fieldset className="rows qe">
    <legend>أسئلة المهمة (كل سؤال بخانة إجابة مستقلة)</legend>
    {list.length === 0 && <p className="muted">لا توجد أسئلة. أضف أسئلة ليجيب عنها المتعلم بعد قراءة الشرح، أو اترك المهمة بإجابة واحدة كالمعتاد.</p>}
    {list.map((q, i) => {
      const letters = q.kind === 'ack' ? 0 : answerLetterCount(q.answer);
      return (<div key={q.id} className="card row-edit qe-item">
      <div className="row"><strong>السؤال {i + 1}</strong>
        <span className="acts">
          <button type="button" className="btn ghost sm" aria-label="تحريك للأعلى" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} aria-hidden /></button>
          <button type="button" className="btn ghost sm" aria-label="تحريك للأسفل" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} aria-hidden /></button>
          <button type="button" className="btn ghost danger sm" onClick={() => onChange(list.filter((_, n) => n !== i))}><Trash2 size={14} aria-hidden /> حذف</button></span></div>
      <label>نص السؤال<textarea rows={3} dir="auto" value={q.prompt} onChange={(e) => up(i, { prompt: e.target.value })} placeholder="مثال: ما اسم الجزء الذي يحول الحركة الترددية إلى دورانية؟" /></label>
      <div className="qe-grid">
        <label>نوع الإجابة<select value={q.kind} onChange={(e) => up(i, { kind: e.target.value })}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
        {q.kind !== 'ack' && <label>الإجابة الصحيحة<input dir={q.kind === 'flag' ? 'ltr' : 'auto'} placeholder={q.kind === 'flag' ? 'QLX{...}' : undefined} value={q.answer} onChange={(e) => up(i, { answer: q.kind === 'flag' ? normalizeFlagInput(e.target.value) : e.target.value })} /></label>}
        {q.kind === 'number' && <label>النطاق المقبول ±<input type="number" step="any" min="0" value={q.tolerance} onChange={(e) => up(i, { tolerance: e.target.value })} /></label>}
        <label>نص داخل الخانة (اختياري)<input dir="auto" value={q.placeholder} onChange={(e) => up(i, { placeholder: e.target.value })} placeholder="مثال: ______ أو ___{________}" /></label>
      </div>
      {q.kind === 'text' && <small className="muted">اتركه فارغا لقناع تلقائي بعدد الحروف. الإجابات المكونة من أكثر من كلمة تحفظ بمسافة تلقائية بين مجموعات الشرطات، والنص المخصص يبقى كما هو.</small>}
      {q.kind !== 'ack' && <p className="muted qe-len">عدد الحروف: <bdi>{letters > 0 ? letters : '—'}</bdi> <small>(إجابة واحدة فقط، يحسب تلقائيا ويحدد به طول خانة الإجابة)</small></p>}
      {q.kind === 'text' && <small className="muted">كل سؤال يقبل إجابة واحدة فقط. لا يفرق الفحص بين الحروف الكبيرة والصغيرة ولا بين أ وا وة وه ولا بين الحركات والمسافات.</small>}
      {q.kind === 'flag' && <small className="muted">صيغة العلم الموحدة في المنصة: QLX{'{...}'} — المقارنة حرفية.</small>}
      <label>تلميح مجاني (اختياري)<textarea rows={2} dir="auto" value={q.hint} onChange={(e) => up(i, { hint: e.target.value })} /></label>
    </div>); })}
    <button type="button" className="btn ghost" onClick={() => onChange([...list, blankQuestion()])}><Plus size={16} aria-hidden /> إضافة سؤال</button>
    <small className="muted">الإجابات الصحيحة تحفظ في جدول سري ولا تصل للمتعلمين. تكتمل المهمة بعد حل كل الأسئلة (وإنجاز الجزء الرئيسي إن وجد).</small>
  </fieldset>);
}
