import { Link } from 'react-router-dom';
import { Check, Search, X } from 'lucide-react';
import { Ring, Thumb } from './ui';

export const DIFFS = [['easy', 'سهل'], ['medium', 'متوسط'], ['hard', 'صعب'], ['insane', 'مجنون']];
const diffLabel = (d) => (DIFFS.find(([k]) => k === d) || DIFFS[0])[1];
// Arabic-insensitive comparison so «زراعة» finds «زراعه» and «أ/إ/آ» match «ا».
export const normAr = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

// Shared search + difficulty + status toolbar for the Paths and Modules browse pages.
export function BrowseToolbar({ q, setQ, diff, setDiff, status, setStatus, placeholder, searchLabel }) {
  return (<div className="lc-tools">
    <div className="lc-search">
      <Search size={18} aria-hidden />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={searchLabel} />
      {q && <button type="button" className="lc-clear" onClick={() => setQ('')} aria-label="مسح البحث"><X size={16} aria-hidden /></button>}
    </div>
    <div className="lc-filters">
      <select value={diff} onChange={(e) => setDiff(e.target.value)} aria-label="تصفية حسب الصعوبة">
        <option value="">الصعوبة: الكل</option>
        {DIFFS.map(([v, l]) => <option key={v} value={v}>{`الصعوبة: ${l}`}</option>)}
      </select>
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="تصفية حسب الحالة">
        <option value="">الحالة: الكل</option>
        <option value="todo">الحالة: لم يبدأ</option>
        <option value="progress">الحالة: قيد التقدم</option>
        <option value="done">الحالة: مكتمل</option>
      </select>
    </div>
  </div>);
}

// Browse card: cover with a progress ring (or done check) in the corner, «difficulty · type», title, description and a small footer.
export function LearnCard({ to, cover, seed, title, desc, diff, kind, foot, user, pct = 0, done = false }) {
  return (<Link to={to} className="lc-card">
    <span className="lc-cover">
      <Thumb src={cover} seed={seed} className="lc-cover-img" sizes="(max-width: 640px) 100vw, 360px" />
      {done ? <span className="lc-state donecheck" role="img" aria-label="مكتمل"><Check size={18} aria-hidden /></span>
        : user && pct > 0 ? <span className="lc-state" role="img" aria-label={`أنجزت ${pct}%`}><Ring pct={pct} size={44} /></span> : null}
    </span>
    <span className="lc-body">
      <span className="lc-meta"><span className={`lc-diff ${diff}`}>{diffLabel(diff)}</span> · {kind}</span>
      <h3 className="lc-title">{title}</h3>
      {desc && <span className="lc-desc">{desc}</span>}
      {foot && <span className="lc-foot">{foot}</span>}
    </span>
  </Link>);
}
