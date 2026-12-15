import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Bars, Ring, Shield, Thumb } from '../components/ui';
import { modulesLabel } from '../lib/plural';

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
    if (!done) return setMsg('أكمل كل غرف المسار أولًا للحصول على الشهادة');
    setBusy(true); const { data: c, error } = await supabase.rpc('issue_certificate', { p_path: p.id }); setBusy(false);
    if (error) setMsg('تعذر إصدار الشهادة'); else nav(`/verify/${c.code}`);
  }
  return (<div className="rm-item">
    <button type="button" onClick={openPath} className={`rm-card ${latest ? 'latest' : ''} ${p.access_status === 'unavailable' ? 'off' : ''}`}>
      {latest && <span className="latest-tag">آخر مسار انضممت إليه</span>}
      <Thumb src={p.cover_url} seed={p.slug} />
      <span className="info"><b>{p.name_ar}</b><div><Bars level={p.difficulty} /><span className="pill">{p.access_status === 'unavailable' ? 'غير متاح مؤقتًا' : 'مسار'}</span>{st.modules_total > 0 && <span className="pill">{modulesLabel(st.modules_total)}</span>}</div></span>
      <span className="side">{done ? <span className="donecheck" role="img" aria-label="مكتمل"><Check size={16} aria-hidden /></span> : user && pct > 0 ? <Ring pct={pct} /> : null}</span>
    </button>
    <button type="button" disabled={busy} onClick={cert} className={`rm-card cert ${done ? 'got' : ''}`} aria-label={`شهادة ${p.name_ar}`}>
      <span className="thumb-shield"><Shield size={44} /></span>
      <span className="info"><b>شهادة: {p.name_ar}</b><div><span className="pill">شهادة إتمام</span></div></span>
      <span className="side">{done && <span className="donecheck" aria-hidden><Check size={16} /></span>}</span>
    </button>
    {msg && <p className="note rm-msg" role="status">{msg}</p>}
  </div>);
}

// Map: domains side by side, each with its foundation paths; then a select that reveals the
// specializations (and their paths) of the chosen domain.
export function Roadmap({ paths, stats, user }) {
  const [pick, setPick] = useState('');
  const domains = useMemo(() => {
    const m = new Map();
    (paths || []).forEach((p) => {
      const sp = p.specializations; const dm = sp?.domains; const key = dm?.id || 'none';
      if (!m.has(key)) m.set(key, { id: key, name: dm?.name_ar || 'مسارات أخرى', pos: dm?.position ?? 999, found: new Map(), specs: new Map() });
      const g = m.get(key); const bucket = sp?.is_foundation ? g.found : g.specs; const sk = sp?.id || 'none';
      if (!bucket.has(sk)) bucket.set(sk, { name: sp?.name_ar || '', paths: [] });
      bucket.get(sk).paths.push(p);
    });
    return [...m.values()].sort((a, b) => a.pos - b.pos).map((g) => ({ ...g, found: [...g.found.values()], specs: [...g.specs.values()] }));
  }, [paths]);
  const latestId = useMemo(() => {
    const p = (paths || []).find((x) => { const s = stats[x.id]; return s && s.rooms_done > 0 && s.rooms_done < s.rooms_total; });
    return user ? p?.id : null;
  }, [paths, stats, user]);
  const EMPTY = { rooms_total: 0, rooms_done: 0, modules_total: 0 };
  const card = (p) => <PathCard key={p.id} p={p} st={stats[p.id] || EMPTY} user={user} latest={p.id === latestId} />;
  const withSpecs = domains.filter((d) => d.specs.length > 0); const chosen = withSpecs.find((d) => d.id === pick);
  return (<div className="roadmap">
    <div className="rm2-domains">{domains.map((g) => {
      const n = g.found.reduce((c, f) => c + f.paths.length, 0);
      return (<section key={g.id} className="rm2-domain" aria-label={g.name}>
        <div className="rm-head"><h3>{g.name}</h3><p>{n > 0 ? 'ابدأ بالأساسيات ثم اختر تخصصك.' : 'لا توجد أساسيات منشورة بعد.'}</p></div>
        {g.found.map((f) => (<div key={f.name || 'x'} className="rm2-found">
          <div className="rm-vline" aria-hidden />
          {f.name && <h4 className="rm2-label">{f.name}</h4>}
          {f.paths.map(card)}
        </div>))}
      </section>);
    })}</div>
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
  </div>);
}

export function useRoadmapData() {
  const { user } = useAuth();
  const [paths, setPaths] = useState(null); const [stats, setStats] = useState({}); const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([
      supabase.from('paths').select('id,slug,name_ar,description,cover_url,difficulty,access_status,position,specializations(id,name_ar,is_foundation,domains(id,name_ar,position))').order('position'),
      supabase.rpc('paths_overview'),
    ]).then(([p, o]) => {
      if (p.error || o.error) return setErr('تعذر تحميل المسارات');
      setPaths(p.data); setStats(Object.fromEntries((o.data || []).map((x) => [x.path_id, x])));
    });
  }, [user?.id]);
  return { paths, stats, err, user };
}

export default function Paths() {
  const { paths, stats, err, user } = useRoadmapData();
  return (<>
    <h1 className="section-title" style={{ marginTop: 8 }}>مسارات التعلّم</h1>
    <p className="section-sub">ابدأ بأساسيات مجالك، ثم اختر تخصصك. أكمل المسارات بالترتيب، تابع تقدمك، واحصل على شهادتك.</p>
    {err && <p className="err" role="alert">{err}</p>}
    {!paths && !err && <p className="muted">جارٍ التحميل…</p>}
    {paths?.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>لا توجد مسارات منشورة بعد.</p>}
    {paths?.length > 0 && <Roadmap paths={paths} stats={stats} user={user} />}
  </>);
}
