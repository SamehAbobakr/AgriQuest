import { useRef, useState } from 'react';
import { Bold, Code, Film, Heading2, Heading3, Image as ImageIcon, List, ListOrdered, Minus, Quote, Table, Video } from 'lucide-react';
import RichText from '../../components/RichText';
import { uploadImage } from '../../lib/upload';
import AnimationEditor from './AnimationEditor';
import ImageHeight from './ImageHeight';

const TABLE = '| العمود الأول | العمود الثاني | العمود الثالث |\n| --- | --- | --- |\n| صف 1 | قيمة | قيمة |\n| صف 2 | قيمة | قيمة |';

// محرر شرح المهمة: أزرار إدراج (عناوين، جدول، صور، ملاحظة…) + معاينة حية بنفس شكل ما يراه المتعلم.
export default function RichEditor({ id, value, onChange, rows = 16 }) {
  const ta = useRef(null); const file = useRef(null); const sideFile = useRef(null);
  const [tab, setTab] = useState('edit'); const [msg, setMsg] = useState('');
  const [animOpen, setAnimOpen] = useState(false);
  const text = value ?? '';
  // كل صور الشرح، مع موضع رابط كل واحدة داخل النص لتعديله وحده.
  const images = [...text.matchAll(/(!\[[^\]]*\]\()([^)\s]+)/g)].map((m) => ({ at: m.index + m[1].length, url: m[2] }));
  const setUrl = (img, url) => onChange(text.slice(0, img.at) + url + text.slice(img.at + img.url.length));

  function put(before, after = '', placeholder = '', block = false) {
    const el = ta.current; const s = el ? el.selectionStart : text.length; const e = el ? el.selectionEnd : text.length;
    const sel = text.slice(s, e) || placeholder;
    const pre = block && s > 0 && text[s - 1] !== '\n' ? '\n' : '';
    const post = block && text[e] !== '\n' ? '\n' : '';
    const ins = `${pre}${before}${sel}${after}${post}`;
    onChange(text.slice(0, s) + ins + text.slice(e));
    requestAnimationFrame(() => { if (el) { el.focus(); const a = s + pre.length + before.length; el.setSelectionRange(a, a + sel.length); } });
  }
  const line = (prefix, placeholder) => put(prefix, '', placeholder, true);
  async function pickImages(e) {
    const files = [...(e.target.files || [])]; e.target.value = ''; if (!files.length) return;
    setMsg('جار رفع الصور…');
    try {
      const urls = []; for (const f of files) urls.push(await uploadImage(f, 'tasks'));
      put(urls.map((u) => `![وصف الصورة](${u} "تعليق اختياري")`).join('\n'), '', '', true); setMsg('');
    } catch (er) { setMsg(er.message); }
  }
  async function pickSide(e) {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    setMsg('جار رفع الصورة…');
    try {
      const url = await uploadImage(f, 'tasks');
      put(`:::side\n![وصف الصورة](${url}#h=260)\n`, '\n:::', 'اكتب الكلام اللي جنب الصورة هنا', true); setMsg('');
    } catch (er) { setMsg(er.message); }
  }
  const btn = (Icon, label, fn) => <button type="button" className="re-btn" title={label} aria-label={label} onClick={fn}><Icon size={16} aria-hidden /><span>{label}</span></button>;

  return (<div className="re">
    <div className="re-bar" role="toolbar" aria-label="أدوات التنسيق">
      {btn(Heading2, 'عنوان', () => line('## ', 'عنوان القسم'))}
      {btn(Heading3, 'عنوان فرعي', () => line('### ', 'عنوان فرعي'))}
      {btn(Bold, 'عريض', () => put('**', '**', 'نص عريض'))}
      {btn(List, 'قائمة', () => line('- ', 'عنصر'))}
      {btn(ListOrdered, 'مرقمة', () => line('1. ', 'الخطوة الأولى'))}
      {btn(Table, 'جدول', () => put(TABLE, '', '', true))}
      {btn(ImageIcon, 'صور', () => file.current?.click())}
      {btn(ImageIcon, 'صورة + كلام', () => sideFile.current?.click())}
      {btn(Quote, 'ملاحظة', () => line('> ', 'ملاحظة مهمة للمتعلم'))}
      {btn(Code, 'كود', () => put('```\n', '\n```', 'الكود هنا', true))}
      {btn(Video, 'فيديو', () => line('@[video](', 'https://www.youtube.com/watch?v=...)'))}
      <button type="button" className={`re-btn${animOpen ? ' on' : ''}`} title="Animation — رسوم متحركة" aria-label="Animation (رسوم متحركة)" aria-expanded={animOpen} onClick={() => setAnimOpen((v) => !v)}><Film size={16} aria-hidden /><span>Animation</span></button>
      {btn(Minus, 'فاصل', () => line('---', ''))}
      <span className="grow" />
      <button type="button" className={`re-tab ${tab === 'edit' ? 'on' : ''}`} aria-pressed={tab === 'edit'} onClick={() => setTab('edit')}>كتابة</button>
      <button type="button" className={`re-tab ${tab === 'preview' ? 'on' : ''}`} aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>معاينة</button>
    </div>
    <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={pickImages} />
    <input ref={sideFile} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickSide} />
    {animOpen && <AnimationEditor id={id} text={text} onChange={onChange} onClose={() => setAnimOpen(false)} />}
    {tab === 'edit'
      ? <textarea ref={ta} id={id} className="re-ta" rows={rows} dir="auto" value={text} onChange={(e) => onChange(e.target.value)}
          placeholder={'اكتب شرح المهمة هنا…\n\nاستخدم الأزرار أعلاه لإدراج العناوين والجداول والصور.'} />
      : <div className="re-preview task-b">{text.trim() ? <RichText text={text} /> : <p className="muted">لا يوجد شرح بعد.</p>}</div>}
    {images.length > 0 && <div className="img-h-list">{images.map((img, i) => <ImageHeight key={i} url={img.url} onChange={(u) => setUrl(img, u)} />)}</div>}
    {msg && <small className="note" role="status">{msg}</small>}
    <details className="re-help"><summary>دليل الصيغ</summary>
      <pre dir="ltr">{`## عنوان قسم        ### عنوان فرعي
**نص عريض**        \`كود قصير\`        [نص الرابط](https://...)
- عنصر في قائمة    1. خطوة مرقمة     > صندوق ملاحظة     ---  فاصل
![وصف](رابط-الصورة "تعليق")   (عدة صور متتالية تظهر جنب بعض)
@[video](رابط يوتيوب)
:::side
![وصف](رابط-الصورة)
الكلام اللي جنب الصورة
:::
:::animation
{"html":"...","css":"...","js":"...","loop":true}
:::
| عمود | عمود |
| --- | --- |
| خلية | خلية |`}</pre></details>
  </div>);
}
