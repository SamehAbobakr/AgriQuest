import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, ChevronDown, Clock, Hourglass, Layers, Lock } from 'lucide-react';
import { supabase, fmtMinutes } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Bars, Ring, Thumb } from '../components/ui';
import { fmtHoursAr } from '../lib/certSvg';
import { modulesLabel, roomsLabel } from '../lib/plural';

const STATE_LABEL = { completed: 'مكتملة', in_progress: 'قيد التنفيذ', available: 'متاحة', locked: 'مقفلة', unavailable: 'غير متاحة مؤقتًا' };
const OTHER = 'other';

// Small certificate artwork (light card + dark diagonal), shown on the left like the reference path page.
function CertPreview({ name, pathName, done }) {
  const who = (name || 'اسمك هنا').slice(0, 30);
  const size = who.length <= 14 ? 26 : who.length <= 22 ? 20 : 16;
  return (<svg className="cert-art" viewBox="0 0 400 270" role="img" aria-label={`معاينة شهادة إتمام ${pathName}`}>
    <defs><linearGradient id="cpg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#14532d" /><stop offset="1" stopColor="#0a1f13" /></linearGradient></defs>
    <rect width="400" height="270" fill="#f3f6ec" />
    <polygon points="0,0 170,0 96,270 0,270" fill="url(#cpg)" />
    <polygon points="170,0 178,0 104,270 96,270" fill="#a3ea2a" opacity=".9" />
    <g transform="translate(26 24)"><path d="M18 2 34 8v13c0 9-6 15-16 18C8 36 2 30 2 21V8z" fill="#1f7a3a" stroke="#a3ea2a" strokeWidth="2" />
      <path d="M18 26V16m0 0c0-5 4-7 8-7 0 5-3 7-8 7zm0 4c0-4-3-6-7-6 0 4 2 6 7 6z" stroke="#d9f99d" strokeWidth="1.6" fill="none" strokeLinecap="round" /></g>
    <text x="70" y="48" fill="#fff" fontSize="17" fontWeight="700" fontFamily="inherit" direction="ltr">AgriQuest</text>
    <rect x="236" y="22" width="144" height="28" rx="5" fill="#a3ea2a" />
    <text x="308" y="41" textAnchor="middle" fill="#10200a" fontSize="14" fontWeight="700" fontFamily="inherit">شهادة إتمام</text>
    <text x="380" y="124" textAnchor="end" fill="#10200a" fontSize={size} fontWeight="700" fontFamily="inherit">{who}</text>
    {name && pathName ? <text x="380" y="154" textAnchor="end" fill="#4b5563" fontSize="14" fontFamily="inherit">{pathName.slice(0, 34)}</text>
      : <g fill="#c9d0c2"><rect x="196" y="140" width="184" height="9" rx="4.5" /><rect x="268" y="160" width="112" height="9" rx="4.5" /></g>}
    <line x1="200" y1="176" x2="380" y2="176" stroke="#b6bfae" strokeWidth="1.5" strokeDasharray="2 5" strokeLinecap="round" />
    <g fill="none" stroke="#374151" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity={done ? 1 : 0.55}>
      <path d="M214 232c10-22 18-26 22-14s8 10 16-6c4 12 14 12 22-2" /><path d="M318 230c8-18 14-22 18-10 5-14 12-12 18 2s12 4 18-4" /></g>
    <text x="244" y="252" textAnchor="middle" fill="#6b7280" fontSize="10" fontFamily="inherit">مؤسس المنصة</text>
    <text x="344" y="252" textAnchor="middle" fill="#6b7280" fontSize="10" fontFamily="inherit">الإدارة الأكاديمية</text>
  </svg>);
}

function CertCard({ path, user, profile, total, done, cert, onIssue, busy, msg }) {
  const nav = useNavigate();
  const pct = total ? Math.round((done / total) * 100) : 0; const complete = user && total > 0 && done === total;
  return (<aside className="pd-cert card" aria-label="شهادة المسار">
    <CertPreview name={user ? (profile?.full_name || profile?.username) : ''} pathName={path.name} done={complete} />
    <div className="pc-body">
      {!user && <><p>سجّل الدخول لتتبع تقدمك في المسار والحصول على شهادة إتمام تحمل اسمك.</p>
        <button className="btn" onClick={() => nav('/login', { state: { from: `/paths/${path.slug}` } })}>تسجيل الدخول</button></>}
      {user && !complete && <><p><b>أكمل المسار لتحصل على شهادتك.</b> تُفتح الشهادة بعد إنهاء كل غرف المسار.</p>
        <div className="pc-prog"><span><bdi>{done}/{total}</bdi> غرفة</span><span className="muted"><bdi>{pct}%</bdi></span></div>
        <div className="mini" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدمك في المسار"><span style={{ width: `${pct}%` }} /></div>
        <button className="btn ghost" disabled>الشهادة مقفلة</button></>}
      {user && complete && !cert && <><p><b>تهانينا! أكملت كل غرف المسار.</b> اطلب شهادتك الآن.</p>
        <button className="btn" disabled={busy} onClick={onIssue}>احصل على شهادتك</button></>}
      {user && complete && cert && <><p><b>تهانينا! أكملت هذا المسار.</b> شاركها مع من يهمك بإظهار رابط التحقق.</p>
        <Link className="btn" to={`/verify/${cert.code}`}>عرض الشهادة</Link></>}
      {msg && <p className="note" role="status">{msg}</p>}
    </div>
  </aside>);
}

function StateIcon({ r }) {
  if (r.state === 'completed') return <span className="donecheck" role="img" aria-label={STATE_LABEL.completed}><Check size={16} aria-hidden /></span>;
  if (r.state === 'in_progress') return <Ring pct={r.task_count ? Math.round((r.done_count / r.task_count) * 100) : 0} />;
  if (r.state === 'locked') return <span className="st-ico" role="img" aria-label={STATE_LABEL.locked}><Lock size={14} aria-hidden /></span>;
  if (r.state === 'unavailable') return <span className="st-ico warn" role="img" aria-label={STATE_LABEL.unavailable}><Hourglass size={14} aria-hidden /></span>;
  return <span className="st-ico empty" role="img" aria-label={STATE_LABEL.available} />;
}

function RoomRow({ r }) {
  const missing = r.state === 'locked' ? (r.missing || []).map((x) => x.title).join('، ') : '';
  return (<li><Link to={`/rooms/${r.slug}`} className={`rrow ${r.state}`}>
    <StateIcon r={r} />
    <span className="rinfo"><b>{r.title}</b>
      {r.description && <small>{r.description}</small>}
      {missing && <small className="req-line">يتطلب إكمال: {missing}</small>}
      {r.state === 'unavailable' && <small className="req-line">غير متاحة مؤقتًا</small>}</span>
    <span className="rmeta"><Bars level={r.difficulty} /><span className="pill"><Clock size={13} aria-hidden /> {fmtMinutes(r.est_minutes)}</span></span>
  </Link></li>);
}

function Module({ id, title, desc, cover, seed, rooms, open, toggle }) {
  const done = rooms.filter((r) => r.state === 'completed').length; const all = rooms.length > 0 && done === rooms.length;
  return (<section className={`mod ${open ? 'open' : ''} ${all ? 'is-done' : ''}`}>
    <button type="button" className="mod-head" aria-expanded={open} aria-controls={`mod-${id}`} onClick={toggle}>
      {all ? <span className="mod-done donecheck" role="img" aria-label="موديول مكتمل"><Check size={26} aria-hidden /></span> : <Thumb src={cover} seed={seed} className="mod-thumb" />}
      <span className="mod-info"><b>{title}</b>{desc && <small>{desc}</small>}</span>
      <span className="mod-side"><span className="chip"><bdi>{done}/{rooms.length}</bdi> غرفة</span>
        <ChevronDown size={20} className="chev" aria-hidden /></span>
    </button>
    {open && <ul className="rooms" id={`mod-${id}`}>{rooms.map((r) => <RoomRow key={r.id} r={r} />)}</ul>}
  </section>);
}

export default function PathDetail() {
  const { slug } = useParams(); const { user, profile } = useAuth(); const nav = useNavigate();
  const [data, setData] = useState(undefined); const [cert, setCert] = useState(null); const [open, setOpen] = useState(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('path_map', { p_slug: slug });
    if (error) return setData(false); setData(d || null);
    if (user && d) { const { data: c } = await supabase.rpc('my_certificates'); setCert((c || []).find((x) => x.path_id === d.path.id) || null); } else setCert(null);
  }, [slug, user?.id]); // eslint-disable-line
  useEffect(() => { setData(undefined); setOpen(null); setMsg(''); load(); }, [load]);

  const groups = useMemo(() => {
    if (!data) return [];
    const mods = (data.modules || []).map((m) => ({ id: m.id, slug: m.slug, title: m.title, desc: m.description, cover: m.cover_url, rooms: data.rooms.filter((r) => r.module_id === m.id) })).filter((g) => g.rooms.length > 0);
    const ids = new Set((data.modules || []).map((m) => m.id)); const rest = data.rooms.filter((r) => !r.module_id || !ids.has(r.module_id));
    if (rest.length) mods.push({ id: OTHER, slug: `${slug}-${OTHER}`, title: mods.length ? 'غرف أخرى' : 'غرف المسار', desc: '', cover: null, rooms: rest });
    return mods;
  }, [data, slug]);
  // open the first module that still has work to do
  useEffect(() => {
    if (!groups.length || open !== null) return;
    const g = groups.find((x) => x.rooms.some((r) => r.state !== 'completed')) || groups[0]; setOpen(new Set([g.id]));
  }, [groups, open]);

  if (data === undefined) return <p className="muted">جارٍ التحميل…</p>;
  if (!data) return (<><p className="err" role="alert">لم نجد هذا المسار أو أنه غير منشور.</p><Link to="/paths" className="btn ghost">العودة إلى المسارات</Link></>);

  const { path, rooms } = data; const total = rooms.length; const done = rooms.filter((r) => r.state === 'completed').length;
  const mins = rooms.reduce((s, r) => s + (r.est_minutes || 0), 0); const set = open || new Set();
  const toggle = (id) => setOpen((o) => { const n = new Set(o || []); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOpen = groups.length > 0 && groups.every((g) => set.has(g.id));
  async function issue() {
    setMsg(''); setBusy(true); const { data: c, error } = await supabase.rpc('issue_certificate', { p_path: path.id }); setBusy(false);
    if (error) setMsg('تعذر إصدار الشهادة'); else nav(`/verify/${c.code}`);
  }

  return (<>
    <nav className="crumbs" aria-label="مسار التنقل"><Link to="/paths">المسارات</Link><span aria-hidden>‹</span><span>{path.name}</span></nav>
    <header className="pd-head">
      <Thumb src={path.cover_url} seed={path.slug} className="pd-cover" />
      <div className="pd-title"><h1>{path.name}</h1>
        {path.description && <p className="muted">{path.description}</p>}
        <div className="meta"><Bars level={path.difficulty} />
          <span className="pill"><Layers size={13} aria-hidden /> {modulesLabel(groups.filter((g) => g.id !== OTHER).length || groups.length)}</span>
          <span className="pill">{roomsLabel(total)}</span><span className="pill"><Clock size={13} aria-hidden /> {fmtHoursAr(mins)}</span>
          {path.access_status === 'unavailable' && <span className="pill warnpill">غير متاح مؤقتًا</span>}</div></div>
    </header>
    <div className="pd-grid">
      <section className="pd-mods" aria-label="موديولات المسار">
        {groups.length > 1 && <div className="row pd-tools"><span className="grow" /><button type="button" className="btn ghost sm" onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.id)))}>{allOpen ? 'طيّ الكل' : 'فتح الكل'}</button></div>}
        {groups.length === 0 && <p className="muted">لا توجد غرف منشورة في هذا المسار بعد.</p>}
        <div className="mods">{groups.map((g) => <Module key={g.id} id={g.id} title={g.title} desc={g.desc} cover={g.cover} seed={g.slug} rooms={g.rooms} open={set.has(g.id)} toggle={() => toggle(g.id)} />)}</div>
      </section>
      <CertCard path={path} user={user} profile={profile} total={total} done={done} cert={cert} onIssue={issue} busy={busy} msg={msg} />
    </div>
  </>);
}
