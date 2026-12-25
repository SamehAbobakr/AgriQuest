import { Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock, Boxes, Map as MapIcon, Layers, Monitor, Route, Trophy } from 'lucide-react';
import { fmtMinutes } from '../lib/supabase';
import { getRoomsCatalog } from '../lib/queries';
import { Bars, HeroArt, Thumb } from '../components/ui';
import { Roadmap, useRoadmapData } from './Paths';
import lazyRetry from '../lib/lazyRetry';
import PageLoader from '../components/PageLoader';

// الموديولات تبويب داخل «تعلم» (مثل صفحة Learn المرجعية) بدل رابط منفصل في الشريط العلوي.
const Modules = lazyRetry(() => import('./Modules'));

export default function Landing() {
  const [rooms, setRooms] = useState(null); const [err, setErr] = useState('');
  const [sp, setSp] = useSearchParams();
  const rawTab = sp.get('tab');
  const tab = rawTab === 'rooms' || rawTab === 'modules' ? rawTab : 'roadmap';
  const setTab = (k) => setSp(k === 'roadmap' ? {} : { tab: k }, { replace: true });
  const rm = useRoadmapData();
  useEffect(() => {
    let alive = true;
    getRoomsCatalog().then(({ data, error }) => { if (alive) error ? setErr('تعذر تحميل الغرف') : setRooms(data || []); });
    return () => { alive = false; };
  }, []);
  const TABS = [['roadmap', 'خريطة الطريق', MapIcon], ['rooms', 'الغرف', Layers]];
  return (<>
    <div className="hero-band bleed"><div className="wrap hero-in">
      <div className="hero"><h1>تعلم الزراعة</h1>
        <p>تعلم الزراعة والهندسة الزراعية بطريقة ممتعة — مجانا وتفاعليا. شخص الأعطال، احسب الري، وابن مهارات حقلية حقيقية عبر مهام ومختبرات للمبتدئ والمحترف.</p>
        <div className="hero-stats">
          <div><strong><bdi>{rooms ? rooms.length : '—'}</bdi></strong><span>غرفة تدريب تفاعلية</span></div>
          <div><strong><bdi>{rm.paths ? rm.paths.length : '—'}</bdi></strong><span>مسار تعلم بشهادة</span></div>
          <div><strong><bdi>7</bdi></strong><span>أنواع مختبرات</span></div></div></div>
      <HeroArt />
    </div></div>
    <div className="subtabs bleed" style={{ marginTop: 0 }}><div className="wrap" role="tablist">
      {TABS.map(([k, l, I]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={18} aria-hidden />{l}</button>)}
      <Link to="/paths"><Route size={18} aria-hidden />المسارات</Link>
      <button role="tab" aria-selected={tab === 'modules'} className={tab === 'modules' ? 'on' : ''} onClick={() => setTab('modules')}><Boxes size={18} aria-hidden />الموديولات</button>
      <Link to="/leaderboard"><Trophy size={18} aria-hidden />المتصدرون</Link>
      <Link to="/practice/windows"><Monitor size={18} aria-hidden />مختبر Windows</Link>
    </div></div>
    {tab === 'roadmap' && <>
      <h2 className="section-title">خريطة تعلم الزراعة</h2>
      <p className="section-sub">من المبادئ الأساسية إلى التقنيات المتقدمة — خطوات واضحة تبني لك مهارة متكاملة.</p>
      {rm.err && <p className="err" role="alert">{rm.err}</p>}
      {!rm.paths && !rm.err && <PageLoader compact text="جار التحميل…" />}
      {rm.paths && <Roadmap paths={rm.paths} stats={rm.stats} user={rm.user} catalog={rm.catalog} />}</>}
    {tab === 'rooms' && <div style={{ marginTop: 28 }}>
      {err && <p className="err">{err}</p>}
      {!rooms && !err && <PageLoader compact text="جار التحميل…" />}
      {rooms?.length === 0 && <p className="muted">لا توجد غرف منشورة بعد.</p>}
      <div className="grid">{rooms?.map((r) => (
        <Link key={r.id} to={`/rooms/${r.slug}`} className="card room">
          <Thumb src={r.cover_url} seed={r.slug} />
          <div className="body"><h3>{r.title}</h3><p className="muted">{r.description}</p>
            <span className="meta"><Bars level={r.difficulty} /><Clock size={14} aria-hidden /> {fmtMinutes(r.est_minutes)}</span></div>
        </Link>))}</div></div>}
    {tab === 'modules' && <div style={{ marginTop: 28 }}>
      <Suspense fallback={<PageLoader />}>
        <Modules />
      </Suspense></div>}
  </>);
}
