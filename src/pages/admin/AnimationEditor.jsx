import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import AnimationBlock from '../../components/AnimationBlock';
import { encodeAnimation, findAnimationBlocks, normalizeAnimation, updateAnimationBlock } from '../../lib/animationBlock';

const BLANK = { html: '', css: '', js: '', loop: true };

// محرر بلوك Animation داخل شرح المهمة: إضافة/تعديل/حذف مع معاينة حية.
// المحتوى يُحفظ داخل نص tasks.body نفسه بين :::animation و ::: بدون أي تغيير في قاعدة البيانات.
export default function AnimationEditor({ id = 're', text, onChange, onClose }) {
  const safeId = String(id).replace(/[^\w-]/g, '-');
  const blocks = useMemo(() => findAnimationBlocks(text), [text]);
  const [editIndex, setEditIndex] = useState(null);
  const [draft, setDraft] = useState(BLANK);
  const [msg, setMsg] = useState('');

  // لو تغيّر النص خارجيا (مثلا حذف المستخدم سطرا من الشرح) نعود لوضع الإضافة إن اختفى البلوك المحدد.
  useEffect(() => {
    if (editIndex != null && !blocks[editIndex]) { setEditIndex(null); setDraft(BLANK); }
  }, [blocks, editIndex]);

  const editing = editIndex != null && blocks[editIndex]?.data ? blocks[editIndex] : null;
  const set = (k, v) => setDraft((o) => ({ ...o, [k]: v }));
  const startNew = () => { setEditIndex(null); setDraft(BLANK); setMsg(''); };

  function insert() {
    const block = encodeAnimation(draft);
    const src = String(text ?? '');
    let sep = '';
    if (src.trim()) {
      if (/\r?\n\r?\n$/.test(src)) sep = '';
      else if (/\r?\n$/.test(src)) sep = '\n';
      else sep = '\n\n';
    }
    const index = blocks.length;
    onChange(`${src}${sep}${block}`);
    setEditIndex(index);
    setMsg('تمت إضافة الرسم المتحرك إلى الشرح.');
  }

  function save() {
    if (editIndex == null || !blocks[editIndex]) return;
    onChange(updateAnimationBlock(text, editIndex, draft));
    setMsg('تم حفظ تعديل الرسم المتحرك.');
  }

  function remove(index) {
    onChange(updateAnimationBlock(text, index, null));
    if (editIndex === index) startNew();
    else if (editIndex != null && editIndex > index) setEditIndex(editIndex - 1);
    setMsg('تم حذف الرسم المتحرك من الشرح.');
  }

  function edit(index) {
    const data = blocks[index]?.data;
    setEditIndex(index);
    setDraft(data ? normalizeAnimation(data) : BLANK);
    setMsg('');
  }

  return (<section className="re-anim" aria-label="محرر Animation (رسوم متحركة)">
    <div className="re-anim-h">
      <strong>Animation (رسوم متحركة)</strong>
      <button type="button" className="re-tab" aria-label="إغلاق محرر Animation" onClick={onClose}><X size={15} aria-hidden /> إغلاق</button>
    </div>

    {blocks.length > 0 && (<div className="re-anim-list">
      <span className="re-anim-list-t">الرسوم المتحركة في الشرح ({blocks.length})</span>
      {blocks.map((b, i) => (<div key={`${b.start}:${i}`} className={`re-anim-item${editIndex === i ? ' on' : ''}`}>
        <span>Animation {i + 1}{b.data?.loop === false ? ' — بدون تكرار' : ' — Loop'}</span>
        <span className="acts">
          <button type="button" className="btn ghost sm" aria-label={`تعديل Animation ${i + 1}`} onClick={() => edit(i)}><Pencil size={13} aria-hidden /> تعديل</button>
          <button type="button" className="btn ghost danger sm" aria-label={`حذف Animation ${i + 1}`} onClick={() => remove(i)}><Trash2 size={13} aria-hidden /> حذف</button>
        </span>
      </div>))}
    </div>)}

    <div className="re-anim-grid">
      <div className="re-anim-fields">
        <div className="re-anim-status">{editing ? `تعديل Animation ${editIndex + 1}` : 'Animation جديد'}</div>
        <label htmlFor={`${safeId}-anim-html`}>HTML</label>
        <textarea id={`${safeId}-anim-html`} className="re-anim-code" dir="ltr" rows={5} spellCheck={false} value={draft.html} onChange={(e) => set('html', e.target.value)} placeholder="<div class=&quot;plant&quot;></div>" />
        <label htmlFor={`${safeId}-anim-css`}>CSS</label>
        <textarea id={`${safeId}-anim-css`} className="re-anim-code" dir="ltr" rows={5} spellCheck={false} value={draft.css} onChange={(e) => set('css', e.target.value)} placeholder=".plant { animation: grow 2s ease-in-out; }" />
        <label htmlFor={`${safeId}-anim-js`}>JavaScript</label>
        <textarea id={`${safeId}-anim-js`} className="re-anim-code" dir="ltr" rows={5} spellCheck={false} value={draft.js} onChange={(e) => set('js', e.target.value)} placeholder="// اختياري: تحريك يدوي أو تفاعل" />
        <label className="re-anim-loop"><input type="checkbox" checked={draft.loop} onChange={(e) => set('loop', e.target.checked)} /> Loop (تكرار الحركة تلقائيًا)</label>
        <div className="row re-anim-actions">
          {editing ? (<>
            <button type="button" className="btn sm" onClick={save}><Check size={15} aria-hidden /> حفظ تعديل Animation</button>
            <button type="button" className="btn ghost sm" onClick={startNew}><Plus size={15} aria-hidden /> Animation جديد</button>
          </>) : (
            <button type="button" className="btn sm" onClick={insert}><Plus size={15} aria-hidden /> إضافة Animation إلى الشرح</button>
          )}
          <button type="button" className="btn ghost sm" onClick={onClose}>إلغاء</button>
        </div>
        <small className="muted">HTML وCSS وJavaScript يعملون تلقائيًا داخل iframe معزول (sandbox) ولا يصلون لبيانات الموقع أو المستخدم. Loop يكرر حركات CSS، ويمكن لكود JavaScript قراءة <code dir="ltr">window.agriAnimation.loop</code>.</small>
        {msg && <small className="note" role="status">{msg}</small>}
      </div>
      <div className="re-anim-preview">
        <span className="re-anim-list-t">معاينة حية</span>
        <AnimationBlock data={draft} />
      </div>
    </div>
  </section>);
}
