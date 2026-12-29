import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft, Award, Check, Clock, FlaskConical, Layers, Map as MapIcon, Route, Sprout, Trophy,
} from 'lucide-react';
import { fmtMinutes } from '../lib/supabase';
import { getRoomsCatalog } from '../lib/queries';
import { useRoadmapData } from './Paths';
import { Bars, HeroArt, Thumb } from '../components/ui';
import SiteFooter from '../components/SiteFooter';
import { useAuth } from '../context/AuthContext';
import { modulesLabel, roomsLabel, levelName } from '../lib/plural';
import { DIFFS } from '../components/LearnCards';
import PageLoader from '../components/PageLoader';
import brandLogo from '../assets/logo.png';

const DIFF_LABEL = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', insane: 'مجنون' };
const diffLabel = (d) => DIFF_LABEL[d] || DIFF_LABEL.easy;
const CHIPS = [['all', 'الكل'], ...DIFFS];

const CHECKS = [
  'مختبرات تفاعلية بصور حقيقية من المزارع والجرارات',
  'مسارات ومهام متدرجة في الهندسة الزراعية والري',
  'نقاط خبرة وشارات وشهادة إنجاز عند إكمال المسار',
];

const FEATURES = [
  [FlaskConical, 'مختبرات تفاعلية', 'شاهد الصور الحقيقية وحل المهام والأسئلة التطبيقية داخل كل غرفة.'],
  [MapIcon, 'مسارات متدرجة', 'ابدأ من الأساسيات ثم تخصص خطوة بخطوة — من المبتدئ إلى المحترف.'],
  [Award, 'شارات وشهادات', 'اجمع الشارات والنقاط واحصل على شهادة إتمام قابلة للتحقق عند إكمال المسار.'],
  [Trophy, 'تعلّم وتنافس', 'تابع سلسلة أيامك وتقدمك ونافس المتعلمين الآخرين على لوحة المتصدرين.'],
];

// The public intro page lives at `/`. Older bookmarks and links that used to open the Learn tabs on
// the home page (`/?tab=rooms`, `/?tab=modules`, `/?tab=roadmap`) are forwarded to `/learn` with the tab kept.
export default function Home() {
  const loc = useLocation();
  const { user, ready } = useAuth();
  const tab = new URLSearchParams(loc.search).get('tab');
  // Signed-in learners go straight to their dashboard, whatever query string they arrived with.
  // Wait for the session check first so visitors who are signed in never see a flash of the public page.
  if (!ready) return <PageLoader />;
  if (user) return <Navigate to="/dashboard" replace />;
  // Guests keep the public landing page at `/`; legacy learn-tab links are forwarded to `/learn`.
  if (loc.pathname === '/' && (tab === 'rooms' || tab === 'modules' || tab === 'roadmap')) {
    return <Navigate to={`/learn${loc.search}`} replace />;
  }
  return <HomePage />;
}

function HomePage() {
  const { user } = useAuth();
  const rm = useRoadmapData();
  const [rooms, setRooms] = useState(null);
  const [roomsErr, setRoomsErr] = useState('');
  const [diff, setDiff] = useState('all');

  useEffect(() => {
    let alive = true;
    getRoomsCatalog().then(({ data, error }) => {
      if (!alive) return;
      if (error) setRoomsErr('تعذر تحميل الغرف');
      else setRooms(data || []);
    }).catch(() => { if (alive) setRoomsErr('تعذر تحميل الغرف'); });
    return () => { alive = false; };
  }, []);

  const paths = useMemo(() => rm.paths || [], [rm.paths]);
  const stats = rm.stats || {};
  const shown = useMemo(() => (diff === 'all' ? paths : paths.filter((p) => (p.difficulty || 'easy') === diff)), [paths, diff]);
  const roomCards = (rooms || []).slice(0, 3);
  const homeCta = user ? { to: '/dashboard', label: 'تابع من لوحتك' } : { to: '/login', label: 'ابدأ التعلم مجانًا' };

  return (<div className="home">
    <section className="home-hero bleed" aria-labelledby="home-title">
      <div className="wrap home-hero-in">
        <div className="home-hero-copy">
          <span className="home-eyebrow"><img src={brandLogo} alt="" width="20" height="20" /> منصة عربية لتعلّم الزراعة والهندسة الزراعية</span>
          <h1 id="home-title">تعلّم الزراعة <span>بالممارسة</span></h1>
          <p className="home-lead">مختبرات تفاعلية بصور حقيقية من الحقل والمزرعة، ومسارات ومهام عملية تنقلك من الأساسيات إلى الاحتراف — خطوة بخطوة، وبالمجان.</p>
          <ul className="home-checks">
            {CHECKS.map((t) => <li key={t}><span className="home-check"><Check size={13} aria-hidden /></span>{t}</li>)}
          </ul>
          <div className="home-cta">
            <Link className="btn home-cta-main" to={homeCta.to}>{homeCta.label} <ArrowLeft size={18} aria-hidden /></Link>
            <Link className="btn ghost home-cta-alt" to="/paths">استكشف المسارات</Link>
          </div>
          <p className="home-cta-note">مجاني بالكامل · بدون بطاقة ائتمان · بالعربية</p>
        </div>
        <div className="home-hero-art">
          <HeroArt />
          <span className="home-art-card c1"><FlaskConical size={16} aria-hidden /> مختبرات تفاعلية</span>
          <span className="home-art-card c2"><Award size={16} aria-hidden /> شهادات إنجاز</span>
          <span className="home-art-card c3"><Trophy size={16} aria-hidden /> نقاط وشارات</span>
        </div>
      </div>
      <div className="wrap home-stats" role="list" aria-label="QestoLabX بالأرقام">
        <div role="listitem"><strong><bdi>{rooms ? rooms.length : '—'}</bdi></strong><span>غرفة تدريب تفاعلية</span></div>
        <div role="listitem"><strong><bdi>{rm.paths ? rm.paths.length : '—'}</bdi></strong><span>مسار تعلم بشهادة</span></div>
        <div role="listitem"><strong><bdi>7</bdi></strong><span>أنواع مختبرات</span></div>
        <div role="listitem"><strong><bdi>100%</bdi></strong><span>مجاني للمتعلمين</span></div>
      </div>
    </section>

    <section className="home-section" id="paths" aria-labelledby="home-paths-title">
      <div className="home-sec-head">
        <div>
          <span className="home-kicker">مسارات التعلم</span>
          <h2 id="home-paths-title">اختر مسارك وابدأ رحلتك</h2>
          <p>مسارات منظمة من المستوى الأول إلى الاحتراف، يضم كل مسار غرفًا تفاعلية ومختبرات عملية وشهادة إتمام.</p>
        </div>
        <Link className="home-sec-link" to="/paths">عرض كل المسارات <ArrowLeft size={16} aria-hidden /></Link>
      </div>
      <div className="home-chips" role="group" aria-label="تصفية المسارات حسب الصعوبة">
        {CHIPS.map(([k, l]) => (
          <button key={k} type="button" className={diff === k ? 'on' : ''} aria-pressed={diff === k} onClick={() => setDiff(k)}>{l}</button>
        ))}
      </div>
      {rm.err && <p className="err" role="alert">{rm.err}</p>}
      {!rm.paths && !rm.err && <div className="home-skel" aria-hidden><i /><i /><i /></div>}
      {rm.paths && shown.length === 0 && (
        <div className="home-empty">
          <p>{paths.length === 0 ? 'لا توجد مسارات منشورة بعد.' : 'لا توجد مسارات بهذا المستوى حاليًا.'}</p>
          {paths.length > 0 && diff !== 'all' && <button type="button" className="btn ghost sm" onClick={() => setDiff('all')}>عرض كل المسارات</button>}
        </div>
      )}
      {shown.length > 0 && <div className="home-grid">
        {shown.map((p) => {
          const st = stats[p.id] || {};
          const mCount = st.modules_total || 0; const rCount = st.rooms_total || 0;
          return (<Link key={p.id} to={`/paths/${p.slug}`} className="home-card">
            <span className="home-card-cover">
              <Thumb src={p.cover_url} seed={p.slug} sizes="(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 380px" />
              <span className={`home-badge ${p.difficulty || 'easy'}`}><Bars level={p.difficulty} /> {diffLabel(p.difficulty)}</span>
            </span>
            <span className="home-card-body">
              <span className="home-card-kicker">{p.specializations?.domains?.name_ar || p.specializations?.name_ar || 'مسار تعلم'}</span>
              <h3>{levelName(p.name_ar)}</h3>
              {p.description && <span className="home-card-desc">{p.description}</span>}
              <span className="home-card-foot">
                {mCount > 0 && <span><Layers size={14} aria-hidden /> {modulesLabel(mCount)}</span>}
                {rCount > 0 && <span><Route size={14} aria-hidden /> {roomsLabel(rCount)}</span>}
                <span className="home-card-go">ابدأ المسار <ArrowLeft size={14} aria-hidden /></span>
              </span>
            </span>
          </Link>);
        })}
      </div>}
    </section>

    <section className="home-section home-rooms" id="rooms" aria-labelledby="home-rooms-title">
      <div className="home-sec-head">
        <div>
          <span className="home-kicker">مختبرات عملية</span>
          <h2 id="home-rooms-title">غرف تدريب تفاعلية</h2>
          <p>ادخل الغرفة، تأمل الصور الحقيقية، وأنجز المهام خطوة بخطوة — من أعطال المحرك إلى شبكات الري.</p>
        </div>
        <Link className="home-sec-link" to="/learn?tab=rooms">عرض كل الغرف <ArrowLeft size={16} aria-hidden /></Link>
      </div>
      {roomsErr && <p className="err" role="alert">{roomsErr}</p>}
      {!rooms && !roomsErr && <div className="home-skel" aria-hidden><i /><i /><i /></div>}
      {rooms && rooms.length === 0 && <div className="home-empty"><p>لا توجد غرف منشورة بعد.</p></div>}
      {roomCards.length > 0 && <div className="home-room-grid">
        {roomCards.map((r) => (
          <Link key={r.id} to={`/rooms/${r.slug}`} className="home-card">
            <span className="home-card-cover">
              <Thumb src={r.cover_url} seed={r.slug} sizes="(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 360px" />
            </span>
            <span className="home-card-body">
              <h3>{r.title}</h3>
              {r.description && <span className="home-card-desc">{r.description}</span>}
              <span className="home-card-foot">
                <span><Bars level={r.difficulty} /> {diffLabel(r.difficulty)}</span>
                {r.est_minutes ? <span><Clock size={14} aria-hidden /> {fmtMinutes(r.est_minutes)}</span> : null}
                <span className="home-card-go">ادخل الغرفة <ArrowLeft size={14} aria-hidden /></span>
              </span>
            </span>
          </Link>
        ))}
      </div>}
    </section>

    <section className="home-section home-features" aria-labelledby="home-features-title">
      <div className="home-sec-head">
        <div>
          <span className="home-kicker">لماذا QestoLabX؟</span>
          <h2 id="home-features-title">تعلّم بالممارسة لا بالحفظ</h2>
          <p>كل ما تحتاجه لبناء مهارة زراعية حقيقية: محتوى مرئي، تطبيق عملي، ومتابعة لتقدمك.</p>
        </div>
      </div>
      <div className="home-feature-grid">
        {FEATURES.map(([Icon, title, text]) => (
          <article key={title} className="home-feature">
            <span className="home-feature-ico"><Icon size={22} aria-hidden /></span>
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>
    </section>

    <section className="home-cta-band" aria-labelledby="home-cta-title">
      <div className="home-cta-band-in">
        <div>
          <h2 id="home-cta-title">جاهز لتبدأ رحلتك الزراعية؟</h2>
          <p>أنشئ حسابك مجانًا، ادخل أول غرفة، وابدأ ببناء مهاراتك من اليوم.</p>
        </div>
        <div className="home-cta-actions">
          <Link className="btn" to={homeCta.to}>{homeCta.label} <ArrowLeft size={18} aria-hidden /></Link>
          <Link className="btn ghost" to="/learn">خريطة التعلم</Link>
        </div>
      </div>
    </section>

    <SiteFooter />
  </div>);
}
