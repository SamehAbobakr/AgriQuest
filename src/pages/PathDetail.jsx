import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp, ClipboardList, Clock, Hourglass, Layers, Lock } from 'lucide-react';
import { supabase, fmtMinutes } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Bars, Thumb } from '../components/ui';
import { certificateSvg, fmtHoursAr } from '../lib/certSvg';
import { useCertSettings } from '../lib/certSettings';
import PageLoader from '../components/PageLoader';
import SessionPlanner from '../components/SessionPlanner';
import LinkedInButtons from '../components/LinkedInButtons';
import { modulesLabel, roomsLabel, levelName } from '../lib/plural';
import { orderModuleRooms } from '../lib/moduleRoomOrder';
import { rememberPath } from '../lib/roomPath';
import NotFound from '../components/NotFound';

const STATE_LABEL = { completed: 'مكتملة', in_progress: 'قيد التنفيذ', available: 'متاحة', locked: 'مقفلة', unavailable: 'غير متاحة مؤقتا' };
const OTHER = 'other';

// Same generator as the real certificate (admin design settings), with placeholders: what the learner sees here is what they will get.
// The path's certificate_url image is only the thumbnail on the paths map and never replaces this preview.
function CertPreview({ name, pathName, pathId, done }) {
  const settings = useCertSettings();
  const [specialty, setSpecialty] = useState('');
  useEffect(() => {
    let active = true;
    supabase.from('paths').select('specializations(name_ar)').eq('id', pathId).maybeSingle()
      .then(({ data }) => { if (active) setSpecialty(data?.specializations?.name_ar || ''); });
    return () => { active = false; };
  }, [pathId]);
  const svg = useMemo(() => certificateSvg({ preview: true, name, path: pathName, specialty, done, settings }), [name, pathName, specialty, done, settings]);
  return <div className="cert-art" role="img" aria-label={`معاينة شهادة إتمام ${pathName}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function CertCard({ path, certificatePathName, user, profile, total, done, cert, onIssue, busy, msg }) {
  const nav = useNavigate();
  const pct = total ? Math.round((done / total) * 100) : 0; const complete = user && total > 0 && done === total;
  return (<aside className="pd-cert card" aria-label="شهادة المسار">
    <CertPreview name={user ? (profile?.full_name || profile?.username) : ''} pathName={certificatePathName} pathId={path.id} done={complete} />
    <div className="pc-body">
      {!user && <><p>سجل الدخول لتتبع تقدمك في المسار والحصول على شهادة إتمام تحمل اسمك.</p>
        <button className="btn" onClick={() => nav('/login', { state: { from: `/paths/${path.slug}` } })}>تسجيل الدخول</button></>}
      {user && !complete && <><p><b>أكمل المسار لتحصل على شهادتك.</b> تفتح الشهادة بعد إنهاء كل غرف المسار.</p>
        <div className="pc-prog"><span><bdi>{done}/{total}</bdi> غرفة</span><span className="muted"><bdi>{pct}%</bdi></span></div>
        <div className="mini" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدمك في المسار"><span style={{ width: `${pct}%` }} /></div>
        <button className="btn ghost" disabled>الشهادة مقفلة</button></>}
      {user && complete && !cert && <><p><b>تهانينا! أكملت كل غرف المسار.</b> اطلب شهادتك الآن.</p>
        <button className="btn" disabled={busy} onClick={onIssue}>احصل على شهادتك</button></>}
      {user && complete && cert && <><p><b>تهانينا! أكملت هذا المسار.</b> شاركها مع من يهمك بإظهار رابط التحقق.</p>
        <Link className="btn" to={`/verify/${cert.code}`}>عرض الشهادة</Link>
        {!cert.revoked && <LinkedInButtons cert={cert} compact />}</>}
      {msg && <p className="note" role="status">{msg}</p>}
    </div>
  </aside>);
}

function RoomRow({ r }) {
  const missing = r.state === 'locked' ? (r.missing || []).map((x) => x.title).join('، ') : '';
  const pct = r.task_count ? Math.round((r.done_count / r.task_count) * 100) : 0;
  const Mark = { completed: Check, locked: Lock, unavailable: Hourglass }[r.state];
  return (<li><Link to={`/rooms/${r.slug}`} className={`rrow ${r.state}`}>
    <span className="rc" style={{ '--p': r.state === 'completed' ? 100 : pct }} role="img" aria-label={STATE_LABEL[r.state]}>
      <Thumb src={r.cover_url} seed={r.slug} className="rc-img" />
      {Mark && <span className="rc-mark"><Mark size={24} aria-hidden /></span>}
    </span>
    <span className="rinfo"><b>{r.title}</b>
      {r.description && <small>{r.description}</small>}
      {missing && <small className="req-line">يتطلب إكمال: {missing}</small>}
      {r.state === 'unavailable' && <small className="req-line">غير متاحة مؤقتا</small>}</span>
    <span className="rmeta"><Bars level={r.difficulty} /><span className="pill"><Clock size={13} aria-hidden /> {fmtMinutes(r.est_minutes)}</span></span>
  </Link></li>);
}

function Module({ id, slug, title, desc, cover, seed, rooms, upcoming = 0, open, toggle }) {
  const done = rooms.filter((r) => r.state === 'completed').length; const all = rooms.length > 0 && done === rooms.length;
  const pct = rooms.length ? Math.round((done / rooms.length) * 100) : 0;
  return (<section id={`module-${slug}`} className={`mod ${open ? 'open' : ''} ${all ? 'is-done' : ''}`}>
    <button type="button" className="mod-head" aria-expanded={open} aria-controls={`mod-${id}`} onClick={toggle}>
      {all ? <span className="mod-done donecheck" role="img" aria-label="موديول مكتمل"><Check size={26} aria-hidden /></span> : <Thumb src={cover} seed={seed} className="mod-thumb" />}
      <span className="mod-info"><b>{title}</b>{desc && <small>{desc}</small>}</span>
      <span className="mod-side">
        <span className="mod-chips">
          {rooms.length === 0 && upcoming > 0 && <span className="chip">{roomsLabel(upcoming)} قادمة</span>}
          <span className="chip"><bdi>{done}/{rooms.length}</bdi> غرفة · <bdi>{pct}%</bdi></span>
        </span>
        <ChevronDown size={20} className="chev" aria-hidden /></span>
    </button>
    {open && (rooms.length > 0
      ? <ul className="rooms" id={`mod-${id}`}>{rooms.map((r) => <RoomRow key={r.id} r={r} />)}</ul>
      : <ul className="rooms" id={`mod-${id}`}><li className="muted">هذا الموديول قيد الإعداد: {roomsLabel(upcoming)} قادمة في هذا المسار.</li></ul>)}
  </section>);
}

export default function PathDetail() {
  const { slug } = useParams(); const [sp] = useSearchParams(); const modSlug = sp.get('module');
  const { user, profile } = useAuth(); const nav = useNavigate();
  const [data, setData] = useState(undefined); const [cert, setCert] = useState(null); const [open, setOpen] = useState(() => new Set()); const [details, setDetails] = useState(false); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // Both RPCs only need the slug / current user, so run them in the same round trip instead of a waterfall.
    const [{ data: d, error }, certRes] = await Promise.all([
      supabase.rpc('path_map', { p_slug: slug }),
      user ? supabase.rpc('my_certificates') : Promise.resolve({ data: null }),
    ]);
    if (error) return setData(false); setData(d || null);
    if (d) rememberPath(slug);
    if (user && d) { const c = certRes?.data; setCert((c || []).find((x) => x.path_id === d.path.id) || null); } else setCert(null);
  }, [slug, user?.id]); // eslint-disable-line
  useEffect(() => { setData(undefined); setOpen(new Set()); setMsg(''); load(); }, [load]);
  // arriving from the Modules page (/paths/:slug?module=slug): open that module and scroll to it
  useEffect(() => {
    if (!data || !modSlug) return;
    const m = (data.modules || []).find((x) => x.slug === modSlug);
    if (!m) return;
    setOpen((o) => (o.has(m.id) ? o : new Set(o).add(m.id)));
    const t = setTimeout(() => document.getElementById(`module-${modSlug}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    return () => clearTimeout(t);
  }, [data, modSlug]);

  const groups = useMemo(() => {
    if (!data) return [];
    // A published module with only draft rooms is still shown (e.g. the shared computer-fundamentals module)
    // so it keeps its position on both paths; its draft rooms stay hidden until published.
    const mods = (data.modules || []).map((m) => ({ id: m.id, slug: m.slug, title: m.title, desc: m.description, cover: m.cover_url, upcoming: m.upcoming_rooms || 0, rooms: orderModuleRooms(m.slug, data.rooms.filter((r) => r.module_id === m.id)) })).filter((g) => g.rooms.length > 0 || g.upcoming > 0);
    const ids = new Set((data.modules || []).map((m) => m.id)); const rest = data.rooms.filter((r) => !r.module_id || !ids.has(r.module_id));
    if (rest.length) mods.push({ id: OTHER, slug: `${slug}-${OTHER}`, title: mods.length ? 'غرف أخرى' : 'غرف المسار', desc: '', cover: null, upcoming: 0, rooms: rest });
    return mods;
  }, [data, slug]);
  if (data === undefined) return <PageLoader />;
  if (!data) return <NotFound title="المسار ده مش موجود" text="لم نجد هذا المسار أو أنه غير منشور." />;

  const { rooms } = data; const path = { ...data.path, name: levelName(data.path.name) }; const total = rooms.length; const done = rooms.filter((r) => r.state === 'completed').length;
  const mins = rooms.reduce((s, r) => s + (r.est_minutes || 0), 0); const set = open;
  const toggle = (id) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOpen = groups.length > 0 && groups.every((g) => set.has(g.id));
  const prereqs = String(path.prerequisites || '').split('\n').map((x) => x.trim()).filter(Boolean);
  async function issue() {
    setMsg(''); setBusy(true); const { data: c, error } = await supabase.rpc('issue_certificate', { p_path: path.id }); setBusy(false);
    if (error) setMsg('تعذر إصدار الشهادة'); else nav(`/verify/${c.code}`);
  }

  return (<>
    <nav className="crumbs" aria-label="مسار التنقل"><Link to="/paths">المسارات</Link><span aria-hidden>‹</span><span>{path.name}</span></nav>
    <header className="pd-head">
      <Thumb src={path.cover_url} seed={path.slug} className="pd-cover" />
      <div className="pd-title"><h1>{path.name}</h1>
        <div className="pd-ctrl">
          {groups.length > 0 && <label className="switch"><input type="checkbox" role="switch" checked={allOpen} onChange={() => setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.id)))} /><span className="sw" aria-hidden /><span>فتح كل الموديولات</span></label>}
          <button type="button" className="link pd-toggle" aria-expanded={details} aria-controls="pd-details" onClick={() => setDetails((v) => !v)}>{details ? 'إخفاء تفاصيل المسار' : 'إظهار تفاصيل المسار'} {details ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}</button>
        </div></div>
    </header>
    {details && <section className="pd-details" id="pd-details">
      {path.description && <p className="pd-desc">{path.description}</p>}
      <div className="meta"><Bars level={path.difficulty} />
        <span className="pill"><Layers size={13} aria-hidden /> {modulesLabel(groups.filter((g) => g.id !== OTHER).length || groups.length)}</span>
        <span className="pill">{roomsLabel(total)}</span><span className="pill"><Clock size={13} aria-hidden /> {fmtHoursAr(mins)}</span>
        {path.access_status === 'unavailable' && <span className="pill warnpill">غير متاح مؤقتا</span>}</div>
      <h2 className="pd-h2"><ClipboardList size={30} aria-hidden /> المتطلبات</h2>
      <h3 className="pd-sub">{prereqs.length ? 'قبل أن تبدأ' : 'لا تحتاج معرفة سابقة'}</h3>
      <ul className="pd-prereq">{(prereqs.length ? prereqs : ['لا تحتاج أي متطلب لبدء هذا المسار! فقط الحماس والرغبة في التعلم.']).map((t, i) => <li key={i}>{t}</li>)}</ul>
    </section>}
    <div className="pd-grid">
      <section className="pd-mods" aria-label="موديولات المسار">
        {groups.length === 0 && <p className="muted">لا توجد غرف منشورة في هذا المسار بعد.</p>}
        <div className="mods">{groups.map((g) => <Module key={g.id} id={g.id} slug={g.slug} title={g.title} desc={g.desc} cover={g.cover} seed={g.slug} rooms={g.rooms} upcoming={g.upcoming} open={set.has(g.id)} toggle={() => toggle(g.id)} />)}</div>
      </section>
      <div className="pd-side">
        <CertCard path={path} certificatePathName={data.path.name} user={user} profile={profile} total={total} done={done} cert={cert} onIssue={issue} busy={busy} msg={msg} />
        {user && <SessionPlanner key={`${user.id}:${path.slug}`} userId={user.id} path={path} pct={total ? Math.round((done / total) * 100) : 0} />}
      </div>
    </div>
  </>);
}
