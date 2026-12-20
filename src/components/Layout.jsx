import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { Award, BookOpen, Bookmark, Check, Flame, LayoutDashboard, LogOut, Map as MapIcon, Moon, Settings2, ShieldCheck, Sprout, Trophy, UserRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getLevels } from '../lib/queries';
import { useAuth } from '../context/AuthContext';
import Notifications from './Notifications';

const THEME_KEY = 'aq-theme';
function readTheme() { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } }

const WD = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
// the current week, Saturday → Friday (Arabic week), marked with the days the learner was active
function weekOf(cal) {
  if (!cal?.today) return [];
  const t = new Date(`${cal.today}T00:00:00Z`); const start = new Date(t); start.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 1) % 7));
  const active = new Set((cal.days || []).map((d) => d.day));
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); const key = d.toISOString().slice(0, 10);
    return { key, label: WD[d.getUTCDay()], on: active.has(key), today: key === cal.today, future: key > cal.today }; });
}

const hexOf = (n) => `0x${Number(n).toString(16).toUpperCase()}`;
function StatsMenu({ profile, cal, levels }) {
  const [open, setOpen] = useState(null); const box = useRef(null); // null | 'level' | 'streak'
  useEffect(() => {
    if (!open) return;
    const down = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(null); };
    const key = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const st = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) }; const week = weekOf(cal);
  const cur = levels.find((l) => l.level === profile?.level); const next = levels.find((l) => l.level === (profile?.level ?? 0) + 1);
  const xp = profile?.xp ?? 0;
  const lvl = profile?.level ?? 1; const lvlName = cur?.name_ar || `المستوى ${lvl}`;
  const toggle = (name) => setOpen((o) => (o === name ? null : name));
  return (<div className="stats-menu" ref={box}>
    <button className="hstat" aria-haspopup="dialog" aria-expanded={open === 'level'} title="مستواي" onClick={() => toggle('level')}><Award size={24} aria-hidden /><span>{lvlName}</span></button>
    <button className="hstat" aria-haspopup="dialog" aria-expanded={open === 'streak'} title="سلسلة الأيام" onClick={() => toggle('streak')}><Flame size={24} aria-hidden /><bdi>{st.cur}</bdi></button>
    {open === 'level' && <div className="stats-pop lv-pop" role="dialog" aria-label="مستواي">
      <p className="lv-h"><span>المستوى <bdi>{lvl}</bdi></span> <bdi className="lv-g">[{hexOf(lvl)}][{String(cur?.name_ar || '').toUpperCase()}]</bdi></p>
      <p className="lv-pts"><bdi>{xp}{next ? `/${next.min_xp}` : ''}</bdi> نقطة</p>
      <p className="lv-txt">تُكتسب المستويات بإكمال الغرف. تحصل على عدد معيّن من النقاط عن كل سؤال تنجزه.</p>
      {levels.length > 0 && <>
        <p className="lv-txt">يوجد <bdi>{levels.length}</bdi> مستوى يمكن الوصول إليه:</p>
        <ol className="lv-list" aria-label="كل المستويات" style={{ gridTemplateRows: `repeat(${Math.ceil(levels.length / 2)}, auto)` }}>{levels.map((l) => (
          <li key={l.level} aria-current={l.level === lvl ? 'true' : undefined}>
            <bdi className="lv-g">{hexOf(l.level)} [{l.name_ar}]</bdi> <bdi>≥ {Number(l.min_xp).toLocaleString('en-US')}</bdi> نقطة</li>))}</ol></>}
    </div>}
    {open === 'streak' && <div className="stats-pop" role="dialog" aria-label="سلسلة أيامي">
      <h2>سلسلة الأيام</h2>
      <div className="sp-hero"><Flame size={64} aria-hidden /><strong><bdi>{st.cur}</bdi></strong><span>{st.cur === 1 ? 'يوم متتالي' : 'أيام متتالية'}</span></div>
      <ol className="sp-week">{week.map((d) => (<li key={d.key} className={`${d.on ? 'on' : ''} ${d.today ? 'today' : ''} ${d.future ? 'future' : ''}`}>
        <span className="c" aria-label={d.on ? 'يوم نشط' : d.future ? 'لم يأت بعد' : 'يوم غير نشط'}>{d.on && <Check size={16} aria-hidden />}</span><small>{d.label}</small></li>))}</ol>
      <div className="sp-stats"><div><strong><bdi>{st.best}</bdi></strong><span>أطول سلسلة</span></div><div><strong><bdi>{st.total}</bdi></strong><span>إجمالي أيام التعلم</span></div></div>
      <p className="sp-note">أنجز مهمة جديدة كل يوم للحفاظ على سلسلتك.</p>
      <Link className="btn ghost" to="/dashboard" onClick={() => setOpen(null)}>عرض لوحتي</Link>
    </div>}
  </div>);
}

export function Layout() {
  const { user, profile, signOut } = useAuth(); const uid = user?.id; const loc = useLocation();
  const [cal, setCal] = useState(null); const [levels, setLevels] = useState([]);
  const [theme, setTheme] = useState(readTheme); const umenu = useRef(null);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'light') el.dataset.theme = 'light'; else delete el.dataset.theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage blocked */ }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#1c2538');
  }, [theme]);
  useEffect(() => {
    const down = (e) => { const d = umenu.current; if (d?.open && !d.contains(e.target)) d.removeAttribute('open'); };
    const key = (e) => { if (e.key === 'Escape') umenu.current?.removeAttribute('open'); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [user?.id]);
  const closeMenu = (e) => e.currentTarget.closest('details')?.removeAttribute('open');
  useEffect(() => {
    if (!uid) { setCal(null); return; }
    let alive = true;
    supabase.rpc('activity_calendar').then(({ data }) => { if (alive) setCal(data || null); });
    return () => { alive = false; };
  }, [uid, profile?.xp]);
  useEffect(() => {
    if (!uid) { setLevels([]); return; }
    let alive = true;
    getLevels().then(({ data }) => { if (alive) setLevels(data || []); });
    return () => { alive = false; };
  }, [uid]);
  const full = loc.pathname.startsWith('/rooms/');
  const bare = loc.pathname === '/login';
  const initial = (profile?.username || profile?.full_name || '?')[0];
  return (<>
    {!bare && <header className="top"><div className="wrap bar">
      <Link to="/" className="brand" aria-label="AgriQuest — الرئيسية">
        <span className="logo"><Sprout size={26} aria-hidden /></span>
        <span><bdi>Agri</bdi><small><bdi>Quest</bdi></small></span>
      </Link>
      <nav className="main-nav" aria-label="التنقل الرئيسي">
        {user && <NavLink to="/dashboard"><LayoutDashboard size={26} aria-hidden />لوحتي</NavLink>}
        <NavLink to="/learn"><BookOpen size={26} aria-hidden />تعلم</NavLink>
        <NavLink to="/paths"><MapIcon size={26} aria-hidden />المسارات</NavLink>
        <NavLink to="/leaderboard"><Trophy size={26} aria-hidden />المتصدرون</NavLink>
        <NavLink to="/verify"><ShieldCheck size={26} aria-hidden />تحقق</NavLink>
        {profile?.role === 'admin' && <NavLink to="/admin"><Settings2 size={26} aria-hidden />الإدارة</NavLink>}
      </nav>
      <div className="grow" />
      <Notifications />
      <span className="hsep" aria-hidden />
      {user ? (<>
        <StatsMenu profile={profile} cal={cal} levels={levels} />
        <span className="hsep" aria-hidden />
        <details className="usermenu" ref={umenu}>
          <summary aria-label="قائمة الحساب">{profile?.avatar_url ? <img className="avatar" src={profile.avatar_url} alt="" decoding="async" /> : <span className="avatar">{initial}</span>}</summary>
          <div className="pop">
            <div className="who"><bdi>{profile?.username}</bdi></div>
            <Link to={profile?.username ? `/u/${profile.username}` : '/dashboard'} onClick={closeMenu}><UserRound size={16} aria-hidden /> ملفي الشخصي</Link>
            <Link to={profile?.username ? `/u/${profile.username}/badges` : '/dashboard'} onClick={closeMenu}><Award size={16} aria-hidden /> الشارات</Link>
            <Link to="/dashboard?tab=saved" onClick={closeMenu}><Bookmark size={16} aria-hidden /> الغرف المحفوظة</Link>
            <button type="button" className="pop-toggle" role="switch" aria-checked={theme === 'dark'} onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
              <Moon size={16} aria-hidden /> الوضع الداكن <span className="sw" aria-hidden="true" />
            </button>
            <div className="pop-sep" aria-hidden="true" />
            <button onClick={signOut}><LogOut size={16} aria-hidden /> تسجيل الخروج</button>
          </div>
        </details></>)
        : <Link className="btn" to="/login">دخول / تسجيل</Link>}
    </div></header>}
    <main className={full || bare ? 'full' : 'wrap'}><Suspense fallback={<p className="page-loading" role="status" aria-live="polite">جارٍ التحميل…</p>}><Outlet /></Suspense></main>
  </>);
}
export function Protected({ children }) {
  const { user, ready } = useAuth(); const loc = useLocation();
  if (!ready) return <p className="muted wrap">جار التحميل…</p>;
  return user ? children : <Navigate to="/login" state={{ from: loc.pathname }} replace />;
}
