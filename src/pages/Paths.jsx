import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Layers } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getRoadmapPaths, getDomains, getSpecializations } from '../lib/queries';
import { trackEvent } from '../lib/analytics';
import { useAuth } from '../context/AuthContext';
import { Bars, Ring, Shield, Thumb } from '../components/ui';
import { BrowseToolbar, LearnCard, normAr } from '../components/LearnCards';
import { modulesLabel, roomsLabel, levelName } from '../lib/plural';
import PageLoader from '../components/PageLoader';

// A path card + its certificate card. The path card opens the path page (/paths/:slug) where its modules and rooms live;
// the certificate card claims/opens the certificate once every room is completed.
function PathCard({ p, st, user, latest }) {
  const nav = useNavigate(); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const pct = st.rooms_total ? Math.round((st.rooms_done / st.rooms_total) * 100) : 0;
  const done = user && st.rooms_total > 0 && pct === 100;
  const openPath = () => nav(`/paths/${p.slug}`);
  async function cert() {
    setMsg('');
    if (!user) return nav('/login', { state: { from: '/paths' } });
    if (!done) return setMsg('أكمل كل غرف المسار أولا للحصول على الشهادة');
    setBusy(true); const { data: c, error } = await supabase.rpc('issue_certificate', { p_path: p.id }); setBusy(false);
    if (error) setMsg('تعذر إصدار الشهادة');
    else { trackEvent('certificate_issue', { path: p.slug }); nav(`/verify/${c.code}`); }
  }
  return (<div className="rm-item">
    {latest && <span className="latest-tag">آخر مسار انضممت إليه</span>}
    <button type="button" onClick={openPath} className={`rm-card ${latest ? 'latest' : ''} ${p.access_status === 'unavailable' ? 'off' : ''}`}>
      <Thumb src={p.cover_url} seed={p.slug} />
      <span className="info"><b>{levelName(p.name_ar)}</b><div><Bars level={p.difficulty} /><span className="pill">{p.access_status === 'unavailable' ? 'غير متاح مؤقتا' : 'مسار'}</span>{st.modules_total > 0 && <span className="pill">{modulesLabel(st.modules_total)}</span>}</div></span>
      <span className="side">{done ? <span className="donecheck" role="img" aria-label="مكتمل"><Check size={16} aria-hidden /></span> : user && pct > 0 ? <Ring pct={pct} /> : null}</span>
    </button>
    <button type="button" disabled={busy} onClick={cert} className={`rm-card cert ${done ? 'got' : ''}`} aria-label={`شهادة ${levelName(p.name_ar)}`}>
      <span className="thumb-shield">{p.certificate_url ? <img className="cert-thumb" src={p.certificate_url} alt="" loading="lazy" /> : <Shield size={44} />}</span>
      <span className="info"><b>شهادة: {levelName(p.name_ar)}</b><div><span className="pill">شهادة إتمام</span></div></span>
      <span className="side">{done && <span className="donecheck" aria-hidden><Check size={16} /></span>}</span>
    </button>
    {msg && <p className="note rm-msg" role="status">{msg}</p>}
  </div>);
}

// Map: domains side by side, each with its foundation paths; then a select that reveals the
// specializations (and their paths) of the chosen domain.
export function Roadmap({ paths, stats, user, catalog }) {
  const [pick, setPick] = useState('');
  const domains = useMemo(() => {
    const m = new Map();
    const ensure = (dm) => {
      const key = dm?.id || 'none';
      if (!m.has(key)) m.set(key, { id: key, name: dm?.name_ar || 'مسارات أخرى', pos: dm?.position ?? 999, found: new Map(), specs: new Map() });
      return m.get(key);
    };
    // the structure itself (domains + specializations) comes from its own tables, so levels show even before any path exists
    (catalog?.domains || []).forEach((dm) => ensure(dm));
    (catalog?.specs || []).forEach((sp) => {
      const g = ensure(sp.domains); const bucket = sp.is_foundation ? g.found : g.specs;
      if (!bucket.has(sp.id)) bucket.set(sp.id, { name: levelName(sp.name_ar), paths: [] });
    });
    (paths || []).forEach((p) => {
      const sp = p.specializations; const g = ensure(sp?.domains); const bucket = sp?.is_foundation ? g.found : g.specs; const sk = sp?.id || 'none';
      if (!bucket.has(sk)) bucket.set(sk, { name: levelName(sp?.name_ar), paths: [] });
      bucket.get(sk).paths.push(p);
    });
    return [...m.values()].sort((a, b) => a.pos - b.pos).map((g) => ({ ...g, found: [...g.found.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true })), specs: [...g.specs.values()] }));
  }, [paths, catalog]);
  const latestId = useMemo(() => {
    const p = (paths || []).find((x) => { const s = stats[x.id]; return s && s.rooms_done > 0 && s.rooms_done < s.rooms_total; });
    return user ? p?.id : null;
  }, [paths, stats, user]);
  const EMPTY = { rooms_total: 0, rooms_done: 0, modules_total: 0 };
  const card = (p) => <PathCard key={p.id} p={p} st={stats[p.id] || EMPTY} user={user} latest={p.id === latestId} />;
  const withSpecs = domains.filter((d) => d.specs.length > 0); const chosen = withSpecs.find((d) => d.id === pick);
  return (<div className="roadmap">
    <div className="rm2-domains">{domains.map((g) => {
      return (<section key={g.id} className="rm2-domain" aria-label={g.name}>
        <div className="rm-head"><h3>{g.name}</h3><p>{withSpecs.length ? 'ابدأ بالأساسيات ثم اختر تخصصك.' : 'ابدأ من المستوى الأول ثم أكمل بالتسلسل.'}</p></div>
        {g.found.map((f) => (<div key={f.name || 'x'} className="rm2-found">
          <div className="rm-vline" aria-hidden />
          {f.name && <h4 className="rm2-label">{f.name}</h4>}
          {f.paths.length === 0 ? <div className="rm-soon">ستضاف المسارات هنا قريبا</div> : f.paths.map(card)}
        </div>))}
      </section>);
    })}</div>
    {withSpecs.length > 0 && (<>
    <div className="rm-arrow" aria-hidden />
    <section className="rm-head rm2-pick" aria-label="التخصصات">
      <h3>التخصصات</h3><p>اختر المجال لتعرف تخصصاته ومساراته.</p>
      <select aria-label="اختر المجال" value={pick} onChange={(e) => setPick(e.target.value)} disabled={withSpecs.length === 0}>
        <option value="">{withSpecs.length ? 'اختر المجال…' : 'لا توجد تخصصات بعد'}</option>
        {withSpecs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
    </section>
    {chosen && (<>
      <div className="rm-vline" aria-hidden />
      <div className={`rm-branches ${chosen.specs.length > 1 ? 'multi' : ''}`}>{chosen.specs.map((s) => (
        <div key={s.name || 'x'} className="rm-col">
          {s.name && <h4>{s.name}</h4>}
          {s.paths.map(card)}
        </div>))}</div>
    </>)}
    </>)}
  </div>);
}

export function useRoadmapData() {
  const { user } = useAuth();
  const [paths, setPaths] = useState(null); const [stats, setStats] = useState({}); const [catalog, setCatalog] = useState({ domains: [], specs: [] }); const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    // The catalogue (paths, domains, specializations) is public and cached; paths_overview carries the
    // caller's own progress, so it is always fetched fresh.
    Promise.all([
      getRoadmapPaths(),
      supabase.rpc('paths_overview'),
      getDomains(),
      getSpecializations(),
    ]).then(([p, o, d, sp]) => {
      if (!alive) return;
      if (p.error || o.error) return setErr('تعذر تحميل المسارات');
      setErr('');
      setCatalog({ domains: d.data || [], specs: sp.data || [] }); setPaths(p.data || []); setStats(Object.fromEntries((o.data || []).map((x) => [x.path_id, x])));
    });
    return () => { alive = false; };
  }, [user?.id]);
  return { paths, stats, err, user, catalog };
}

// Browse page (Learn → Paths): search, difficulty/status filters and a card grid with each path's progress ring.
// The roadmap tree with its certificate cards still lives on the Learn page (Landing).
export default function Paths() {
  const { paths, stats, err, user } = useRoadmapData();
  const [q, setQ] = useState(''); const [diff, setDiff] = useState(''); const [status, setStatus] = useState('');
  const list = useMemo(() => (paths || []).map((p) => {
    const st = stats[p.id] || { rooms_total: 0, rooms_done: 0, modules_total: 0 };
    const total = st.rooms_total || 0; const dn = st.rooms_done || 0;
    const state = total > 0 && dn >= total ? 'done' : dn > 0 ? 'progress' : 'todo';
    const pct = state === 'done' ? 100 : dn > 0 ? Math.min(99, Math.round((dn / total) * 100)) : 0;
    return { p, st, total, state, pct };
  }), [paths, stats]);
  const nq = normAr(q);
  const shown = list.filter(({ p, state }) => (!diff || p.difficulty === diff) && (!status || state === status)
    && (!nq || normAr(`${p.name_ar} ${p.description || ''} ${p.specializations?.name_ar || ''} ${p.specializations?.domains?.name_ar || ''}`).includes(nq)));
  const hasFilter = !!(q || diff || status);
  const clear = () => { setQ(''); setDiff(''); setStatus(''); };
  return (<>
    <header className="learn-head">
      <h1>مسارات التعلم</h1>
      <p>تعلم الزراعة والهندسة الزراعية وطوّر مهاراتك باتباع مسار تعلم منظم — من الأساسيات إلى الاحتراف، خطوة بخطوة.</p>
    </header>
    <BrowseToolbar q={q} setQ={setQ} diff={diff} setDiff={setDiff} status={status} setStatus={setStatus} placeholder="ابحث في مسارات التعلم..." searchLabel="ابحث في مسارات التعلم" />
    {err && <p className="err" role="alert">{err}</p>}
    {!paths && !err && <PageLoader compact text="جار التحميل…" />}
    {paths && (shown.length === 0
      ? <div className="lc-empty">
        <p>{list.length === 0 ? 'لا توجد مسارات منشورة بعد.' : 'لا توجد مسارات مطابقة للبحث أو الفلاتر الحالية.'}</p>
        {hasFilter && list.length > 0 && <button type="button" className="btn ghost sm" onClick={clear}>مسح البحث والفلاتر</button>}
      </div>
      : <div className="lc-grid">{shown.map(({ p, st, total, state, pct }) => (
        <LearnCard key={p.id} to={`/paths/${p.slug}`} cover={p.cover_url} seed={p.slug} title={levelName(p.name_ar)} desc={p.description}
          diff={p.difficulty} kind={p.access_status === 'unavailable' ? 'مسار · غير متاح مؤقتا' : 'مسار'} user={user} pct={pct} done={!!user && state === 'done'}
          foot={<><Layers size={14} aria-hidden /> {st.modules_total > 0 && <>{modulesLabel(st.modules_total)} <span className="lc-dot">·</span></>}{roomsLabel(total)}</>} />
      ))}</div>)}
  </>);
}
