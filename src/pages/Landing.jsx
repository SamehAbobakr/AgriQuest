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
  const [roomFilter, setRoomFilter] = useState('all');
  const [domainFilter, setDomainFilter] = useState('');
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
  const isStandalone = (r) => !r.path_id && !r.module_id;
  const standaloneCount = (rooms || []).filter(isStandalone).length;
  const pathRoomCount = (rooms || []).length - standaloneCount;
  const domainOpts = [];
  const seenDom = new Set();
  for (const d of rm.catalog?.domains || []) { if (d?.id && !seenDom.has(d.id)) { seenDom.add(d.id); domainOpts.push({ id: d.id, name: d.name_ar }); } }
  for (const r of rooms || []) { if (r.domains?.id && !seenDom.has(r.domains.id)) { seenDom.add(r.domains.id); domainOpts.push({ id: r.domains.id, name: r.domains.name_ar }); } }
  const shownRooms = (rooms || []).filter((r) => {
    if (roomFilter === 'standalone' && !isStandalone(r)) return false;
    if (roomFilter === 'path' && isStandalone(r)) return false;
    if (domainFilter && r.domain_id !== domainFilter) return false;
    return true;
  });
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
      {rooms && rooms.length > 0 && (
        <div className="rooms-filter-bar" role="region" aria-label="تصفية الغرف">
          <div className="crud-filters" role="tablist" aria-label="نوع الغرفة">
            <button type="button" role="tab" aria-selected={roomFilter === 'all'} className={`crud-filter${roomFilter === 'all' ? ' on' : ''}`} onClick={() => setRoomFilter('all')}>الكل <bdi className="chip">{rooms.length}</bdi></button>
            <button type="button" role="tab" aria-selected={roomFilter === 'standalone'} className={`crud-filter${roomFilter === 'standalone' ? ' on' : ''}`} onClick={() => setRoomFilter('standalone')}>غرف مستقلة <bdi className="chip">{standaloneCount}</bdi></button>
            <button type="button" role="tab" aria-selected={roomFilter === 'path'} className={`crud-filter${roomFilter === 'path' ? ' on' : ''}`} onClick={() => setRoomFilter('path')}>ضمن مسارات <bdi className="chip">{pathRoomCount}</bdi></button>
          </div>
          {domainOpts.length > 0 && (
            <select aria-label="تصفية حسب المجال" className="rooms-domain-select" value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)}>
              <option value="">كل المجالات</option>
              {domainOpts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
        </div>
      )}
      {rooms?.length === 0 && <p className="muted">لا توجد غرف منشورة بعد.</p>}
      {rooms && rooms.length > 0 && shownRooms.length === 0 && (
        <p className="muted">لا توجد غرف مطابقة للتصفية الحالية.</p>
      )}
      <div className="grid">{shownRooms.map((r) => (
        <Link key={r.id} to={`/rooms/${r.slug}`} className="card room">
          <Thumb src={r.cover_url} seed={r.slug} />
          <div className="body"><h3 title={r.title}>{r.title}</h3><p className="muted">{r.description}</p>
            <span className="meta">
              {isStandalone(r) && <span className="room-type-pill">{r.domains?.name_ar ? `مستقلة · ${r.domains.name_ar}` : 'غرفة مستقلة'}</span>}
              <Bars level={r.difficulty} /><Clock size={14} aria-hidden /> {fmtMinutes(r.est_minutes)}
            </span></div>
        </Link>))}</div></div>}
    {tab === 'modules' && <div style={{ marginTop: 28 }}>
      <Suspense fallback={<PageLoader />}>
        <Modules />
      </Suspense></div>}
  </>);
}
