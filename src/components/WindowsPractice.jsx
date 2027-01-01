import { useEffect, useRef, useState } from 'react';
import { AppWindow, ArrowLeft, ArrowRight, Check, ClipboardPaste, Copy, File, FileImage, FileText, Folder, FolderPlus, Grid2X2, HardDrive, Maximize2, Minus, Monitor, MousePointer2, Pencil, RotateCcw, Scissors, Search, Trash2, Video, X } from 'lucide-react';
import { CHALLENGES, PRACTICE_FLAG, TYPES, TYPE_NAMES, children, extension, getNode, initialPractice, operate, progress } from '../lib/windowsPractice';
import FlagBox from './FlagBox';
import { canonicalFlag, normalizeFlagInput } from '../lib/flag';
import brandLogo from '../assets/logo.png';
import './windows-practice.css';

const key = 'aq-windows-practice-v1';
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(key));
    return s?.version === 1 && Array.isArray(s.nodes) && Array.isArray(s.events) && Array.isArray(s.visited) ? s : initialPractice();
  } catch { return initialPractice(); }
}
function Icon({ node, size = 22 }) {
  const C = node?.id === 'pc' ? Monitor : node?.id === 'trash' ? Trash2 : node?.kind === 'folder' ? Folder
    : ['jpg', 'png'].includes(extension(node?.name || '')) ? FileImage : extension(node?.name || '') === 'mp4' ? Video
      : ['txt', 'pdf', 'docx'].includes(extension(node?.name || '')) ? FileText : File;
  return <C size={size} aria-hidden className={'wp-icon ' + (node?.kind === 'folder' ? 'folder' : 'file')} />;
}
const desktop = ['pc', 'docs', 'pics', 'trash'];
export default function WindowsPractice({ embedded = false, storageKey = key }) {
  const [fs, setFs] = useState(() => {
    if (storageKey === key) return load();
    try {
      const s = JSON.parse(localStorage.getItem(storageKey));
      return s?.version === 1 && Array.isArray(s.nodes) && Array.isArray(s.events) && Array.isArray(s.visited) ? s : initialPractice();
    } catch { return initialPractice(); }
  });
  const [windows, setWindows] = useState([]);
  const [active, setActive] = useState(null);
  const [start, setStart] = useState(false);
  const [clip, setClip] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [flagAnswer, setFlagAnswer] = useState('');
  const [flagFeedback, setFlagFeedback] = useState('');
  const [challenge, setChallenge] = useState(0);
  const counter = useRef(0);
  const stage = useRef(null);
  const drag = useRef(null);
  const done = progress(fs);
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(fs)); } catch { /* storage unavailable */ } }, [fs, storageKey]);
  function act(action) {
    const result = operate(fs, action);
    setFs(result.state);
    setNotice(result.error || 'تم تنفيذ العملية.');
    return !result.error;
  }
  function open(id) {
    const n = getNode(fs, id);
    if (!n) return;
    setStart(false);
    if (n.kind === 'file') { setDialog({ type: 'preview', id }); return; }
    act({ type: 'visit', id });
    const wid = ++counter.current;
    setWindows(ws => [...ws, { wid, id, history: [id], index: 0, selected: [], query: '', x: 4 + (ws.length % 4) * 5, y: 5 + (ws.length % 4) * 5, minimized: false, maximized: false }]);
    setActive(wid);
  }
  const update = (wid, patch) => setWindows(ws => ws.map(w => w.wid === wid ? { ...w, ...patch } : w));
  function navigate(w, id, index) {
    if (!getNode(fs, id) || getNode(fs, id).kind !== 'folder') return;
    act({ type: 'visit', id });
    const history = index === undefined ? [...w.history.slice(0, w.index + 1), id] : w.history;
    update(w.wid, { id, history, index: index ?? history.length - 1, selected: [], query: '' });
  }
  function select(w, id, multi) {
    update(w.wid, { selected: multi ? w.selected.includes(id) ? w.selected.filter(x => x !== id) : [...w.selected, id] : [id] });
    setActive(w.wid);
  }
  function showDialog(type, w) {
    setName(type === 'rename' ? getNode(fs, w.selected[0])?.name || '' : type === 'file' ? 'New file.txt' : 'New folder');
    setDialog({ type, wid: w.wid, id: w.selected[0], parent: w.id });
  }
  function confirm() {
    if (!dialog) return;
    if (dialog.type === 'reset') {
      setFs(initialPractice()); setWindows([]); setActive(null); setClip(null); setChallenge(0); setNotice('أعيد ضبط المختبر.');
      setFlagAnswer(''); setFlagFeedback('');
    } else if (dialog.type === 'folder' || dialog.type === 'file') {
      const n = dialog.type === 'file' && !name.toLowerCase().endsWith('.txt') ? name + '.txt' : name;
      if (!act({ type: 'create', parent: dialog.parent, name: n, kind: dialog.type })) return;
    } else if (dialog.type === 'rename') {
      if (!act({ type: 'rename', id: dialog.id, name })) return;
    }
    setDialog(null);
  }
  function clipboard(type, w) {
    if (!w.selected.length) return;
    setClip({ type, ids: w.selected }); setNotice(type === 'copy' ? 'تم النسخ.' : 'تم القص.');
  }
  function paste(w) {
    if (clip && act({ type: clip.type, ids: clip.ids, parent: w.id }) && clip.type === 'move') setClip(null);
  }
  function onKey(e) {
    if (e.key === 'Escape') { setDialog(null); setStart(false); return; }
    if (dialog || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const w = windows.find(x => x.wid === active && !x.minimized);
    if (!w) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (['c', 'x', 'v', 'a'].includes(k)) e.preventDefault();
      if (k === 'c') clipboard('copy', w);
      if (k === 'x') clipboard('move', w);
      if (k === 'v') paste(w);
      if (k === 'a') update(w.wid, { selected: children(fs, w.id).map(n => n.id) });
    } else if (e.key === 'Delete') { e.preventDefault(); act({ type: 'delete', ids: w.selected }); }
    else if (e.key === 'F2' && w.selected.length === 1) { e.preventDefault(); showDialog('rename', w); }
    else if (e.key === 'Enter' && w.selected.length === 1 && e.target === stage.current) open(w.selected[0]);
  }
  function dragStart(e, w) {
    if (w.maximized || e.target.closest('button')) return;
    drag.current = { wid: w.wid, x: e.clientX, y: e.clientY, left: w.x, top: w.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function dragMove(e) {
    const d = drag.current; const box = stage.current?.getBoundingClientRect();
    if (!d || !box) return;
    update(d.wid, { x: Math.max(0, Math.min(58, d.left + (e.clientX - d.x) / box.width * 100)),
      y: Math.max(0, Math.min(28, d.top + (e.clientY - d.y) / box.height * 100)) });
  }
  function drop(e, target) {
    e.preventDefault(); e.stopPropagation();
    try { const ids = JSON.parse(e.dataTransfer.getData('application/x-aq-files')); if (Array.isArray(ids)) act({ type: 'move', ids, parent: target }); } catch { /* external drop */ }
  }
  function dropProps(id) {
    return { onDragOver: e => { if (e.dataTransfer.types.includes('application/x-aq-files')) e.preventDefault(); }, onDrop: e => drop(e, id) };
  }
  return <div className="wp-lab" dir="rtl">
    <div className="wp-intro"><div><span className="wp-eyebrow"><img className="wp-logo" src={brandLogo} alt="" width="24" height="24" /> QestoLabX · مختبر المهارات الرقمية</span><h1>Windows Practice Lab</h1><p>تدرب على سطح المكتب وإدارة الملفات في بيئة افتراضية.</p></div>
      <button className="wp-secondary" onClick={() => setDialog({ type: 'reset' })}><RotateCcw size={16} /> إعادة البدء</button></div>
    <div className="wp-layout">
      <aside className="wp-challenges">
        <h2>التحديات</h2><div className="wp-progress"><span style={{ width: done.filter(Boolean).length / 6 * 100 + '%' }} /></div>
        <p>{done.filter(Boolean).length} من 6 مكتملة</p>
        {CHALLENGES.map((t, i) => <button key={t} className={'wp-challenge ' + (challenge === i ? 'chosen' : '')} onClick={() => setChallenge(i)}>
          <span>{done[i] ? <Check size={17} /> : i + 1}</span><span>تحدي {i + 1}</span></button>)}
        <div className="wp-brief"><strong>المطلوب الآن</strong><p>{CHALLENGES[challenge]}</p></div>
        {challenge === 3 && <div className="wp-types">{['tractor', 'lecture', 'notes', 'video'].map(id => <label key={id}><bdi>{getNode(fs, id)?.name}</bdi><select value={fs.answers[id] || ''} onChange={e => act({ type: 'answer', id, value: e.target.value })}>
          <option value="" disabled>اختر النوع</option>{TYPES.map(t => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}</select></label>)}</div>}
        {done[challenge] && <p className="wp-success"><Check size={16} /> اكتمل التحدي</p>}
      </aside>
      <div className="wp-stage" ref={stage} dir="ltr" tabIndex={0} onKeyDown={onKey}>
        <div className="wp-desktop">{desktop.map(id => <button key={id} onDoubleClick={() => open(id)} onClick={e => { if (e.detail === 0 || window.matchMedia('(pointer: coarse)').matches) open(id); }} {...(id === 'trash' ? {} : dropProps(id))}>
          <Icon node={getNode(fs, id)} size={35} /><span>{getNode(fs, id)?.name}</span></button>)}</div>
        {windows.map(w => <section key={w.wid} className={'wp-window ' + (w.maximized ? 'max' : '')} hidden={w.minimized}
          style={{ left: w.maximized ? '0' : w.x + '%', top: w.maximized ? '0' : w.y + '%', zIndex: active === w.wid ? windows.length + 2 : 1 + windows.indexOf(w) }}
          onPointerDown={() => setActive(w.wid)} aria-label={getNode(fs, w.id)?.name}>
          <div className="wp-title" onPointerDown={e => dragStart(e, w)} onPointerMove={dragMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
            <span><AppWindow size={16} /> {getNode(fs, w.id)?.name}</span><div>
              <button aria-label="تصغير" onClick={() => update(w.wid, { minimized: true })}><Minus size={15} /></button>
              <button aria-label="تكبير أو استعادة" onClick={() => update(w.wid, { maximized: !w.maximized })}><Maximize2 size={15} /></button>
              <button aria-label="إغلاق" onClick={() => setWindows(ws => ws.filter(x => x.wid !== w.wid))}><X size={16} /></button>
            </div>
          </div>
          <div className="wp-address">
            <button aria-label="رجوع" disabled={w.index === 0} onClick={() => navigate(w, w.history[w.index - 1], w.index - 1)}><ArrowLeft size={16} /></button>
            <button aria-label="تقدم" disabled={w.index >= w.history.length - 1} onClick={() => navigate(w, w.history[w.index + 1], w.index + 1)}><ArrowRight size={16} /></button>
            <span><HardDrive size={15} /> {getNode(fs, w.id)?.name}</span>
          </div>
          <div className="wp-toolbar">
            <button aria-pressed={!!w.multi} onClick={() => update(w.wid, { multi: !w.multi })} title="تحديد متعدد"><Grid2X2 size={16} /> تحديد متعدد</button>
            <button disabled={w.selected.length !== 1} onClick={() => {
              const n = getNode(fs, w.selected[0]);
              if (n?.kind === 'folder') navigate(w, n.id); else if (n) open(n.id);
            }} title="Open"><MousePointer2 size={16} /> فتح</button>
            <button disabled={w.id === 'pc' || w.id === 'trash'} onClick={() => showDialog('folder', w)}><FolderPlus size={16} /> مجلد</button>
            <button disabled={w.id === 'pc' || w.id === 'trash'} onClick={() => showDialog('file', w)}><FileText size={16} /> نص</button>
            <button disabled={!w.selected.length} onClick={() => clipboard('copy', w)} title="Copy"><Copy size={16} /></button>
            <button disabled={!w.selected.length} onClick={() => clipboard('move', w)} title="Cut"><Scissors size={16} /></button>
            <button disabled={!clip || w.id === 'pc' || w.id === 'trash'} onClick={() => paste(w)} title="Paste"><ClipboardPaste size={16} /></button>
            <button disabled={w.selected.length !== 1 || w.id === 'trash'} onClick={() => showDialog('rename', w)} title="Rename"><Pencil size={16} /></button>
            {w.id === 'trash' ? <button disabled={!w.selected.length} onClick={() => act({ type: 'restore', ids: w.selected })}><RotateCcw size={16} /> استعادة</button>
              : <button disabled={!w.selected.length} onClick={() => { act({ type: 'delete', ids: w.selected }); update(w.wid, { selected: [] }); }} title="Delete"><Trash2 size={16} /></button>}
          </div>
          <div className="wp-search"><Search size={15} /><input aria-label="البحث في المجلد" placeholder="Search files" value={w.query} onChange={e => update(w.wid, { query: e.target.value })} /></div>
          <div className="wp-files" {...dropProps(w.id)}>
            {children(fs, w.id).filter(n => n.name.toLowerCase().includes(w.query.toLowerCase())).map(n =>
              <button key={n.id} className={w.selected.includes(n.id) ? 'selected' : ''} aria-pressed={w.selected.includes(n.id)}
                draggable onDragStart={e => { const ids = w.selected.includes(n.id) ? w.selected : [n.id]; e.dataTransfer.setData('application/x-aq-files', JSON.stringify(ids)); }}
                onClick={e => select(w, n.id, w.multi || e.ctrlKey || e.metaKey || e.shiftKey)}
                onDoubleClick={() => n.kind === 'folder' ? navigate(w, n.id) : open(n.id)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); n.kind === 'folder' ? navigate(w, n.id) : open(n.id); } }}
                {...(n.kind === 'folder' && w.id !== 'trash' ? dropProps(n.id) : {})}><Icon node={n} size={27} /><span>{n.name}</span></button>)}
            {!children(fs, w.id).length && <p className="wp-empty">المجلد فارغ</p>}
          </div>
          <div className="wp-window-foot">{children(fs, w.id).length} items · {w.selected.length} selected</div>
        </section>)}
        {dialog && <div className="wp-modal" dir="rtl" onMouseDown={e => { if (e.target === e.currentTarget) setDialog(null); }}>
          <form role="dialog" aria-modal="true" aria-label="عملية الملفات" onSubmit={e => { e.preventDefault(); confirm(); }}>
            <strong>{({ folder: 'إنشاء مجلد', file: 'إنشاء ملف نصي', rename: 'إعادة التسمية', reset: 'إعادة بدء المختبر', preview: 'تفاصيل الملف' })[dialog.type]}</strong>
            {dialog.type === 'reset' ? <p>سيتم حذف تقدم التدريب المحلي والبدء من جديد.</p> : dialog.type === 'preview' ?
              <p><Icon node={getNode(fs, dialog.id)} /> <bdi>{getNode(fs, dialog.id)?.name}</bdi></p> :
              <label>الاسم<input autoFocus dir="ltr" value={name} onChange={e => setName(e.target.value)} required /></label>}
            <div><button type="button" onClick={() => setDialog(null)}>إغلاق</button>
              {dialog.type !== 'preview' && <button type="submit">تأكيد</button>}</div>
          </form>
        </div>}
        {start && <div className="wp-start"><strong>Start</strong>{desktop.map(id => <button key={id} onClick={() => open(id)}><Icon node={getNode(fs, id)} /> {getNode(fs, id)?.name}</button>)}</div>}
        <div className="wp-taskbar"><button aria-label="قائمة ابدأ" aria-expanded={start} onClick={() => setStart(!start)}><Grid2X2 size={20} /></button>
          <button aria-label="فتح مستكشف الملفات" onClick={() => open('pc')}><Folder size={22} /></button>
          {windows.map(w => <button key={w.wid} title={getNode(fs, w.id)?.name} aria-label={'إظهار ' + getNode(fs, w.id)?.name}
            onClick={() => { update(w.wid, { minimized: false }); setActive(w.wid); }}><AppWindow size={17} /></button>)}
        </div>
      </div>
    </div>
    <p className="wp-notice" role="status">{notice || 'افتح الأيقونات بالنقر المزدوج، واستخدم Ctrl لتحديد عدة عناصر.'}</p>
    {done.every(Boolean) && <section className="wp-reward" aria-label="نتيجة السيناريو">
      <h2><Check size={20} aria-hidden /> اكتمل سيناريو تنظيم ملفات المشروع</h2>
      <p>أكملت التحديات الستة. انسخ العلم واكتبه في {embedded ? 'خانة إجابة المهمة أدناه' : 'خانة الإجابة'}.</p>
      <FlagBox flag={PRACTICE_FLAG} />
      {!embedded && <form onSubmit={e => {
        e.preventDefault();
        if (canonicalFlag(flagAnswer) === canonicalFlag(PRACTICE_FLAG)) {
          setFs(s => ({ ...s, flagSubmitted: true })); setFlagFeedback('الإجابة صحيحة وتم حفظ النتيجة محليا.');
        } else setFlagFeedback('العلم غير مطابق. انسخه من الحقل أعلاه وحاول مجددا.');
      }}>
        <label>إجابة المهمة<input dir="ltr" value={flagAnswer} onChange={e => setFlagAnswer(normalizeFlagInput(e.target.value))} placeholder="QLX{...}" required /></label>
        <button type="submit">إرسال الإجابة</button>
      </form>}
      {!embedded && (flagFeedback || fs.flagSubmitted) && <p role="status">{flagFeedback || 'تم حفظ الإجابة الصحيحة محليا.'}</p>}
    </section>}
  </div>;
}
