import { useAdminAccess } from '../lib/adminAccess';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { Award, BookOpen, Bookmark, ChevronDown, Flame, LayoutDashboard, LogOut, Map as MapIcon, Menu, Monitor, Moon, Settings2, ShieldCheck, Trophy, UserRound, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { getLevels } from '../lib/queries';
import { rankName } from '../lib/ranks';
import Notifications from './Notifications';
import HeaderStats from './HeaderStats';
import PageLoader from './PageLoader';
import brandLogo from '../assets/logo.png';

const THEME_KEY = 'aq-theme';
function readTheme() { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } }

export function Layout() {
  const { user, profile, signOut } = useAuth(); const loc = useLocation();
  const adminAccess = useAdminAccess(user?.id);
  const [theme, setTheme] = useState(readTheme); const umenu = useRef(null);
  const [mobOpen, setMobOpen] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [streakCur, setStreakCur] = useState(0);
  const [lvlLabel, setLvlLabel] = useState('');

  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'light') el.dataset.theme = 'light'; else delete el.dataset.theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage blocked */ }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#1c2538');
  }, [theme]);
  useEffect(() => {
    const down = (e) => { const d = umenu.current; if (d?.open && !d.contains(e.target)) d.removeAttribute('open'); };
    const key = (e) => {
      if (e.key === 'Escape') {
        umenu.current?.removeAttribute('open');
        setMobOpen(false);
      }
    };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [user?.id]);

  // Close mobile drawer on route change
  useEffect(() => { setMobOpen(false); }, [loc.pathname, loc.search]);

  // Lock page scroll while mobile drawer is open
  useEffect(() => {
    if (!mobOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [mobOpen]);

  // Fetch streak & level rank name for the mobile drawer stat cards when opened
  useEffect(() => {
    if (!mobOpen || !user?.id) return undefined;
    let alive = true;
    Promise.resolve(supabase.rpc('activity_calendar')).then(({ data }) => {
      if (alive && data?.streak) setStreakCur(Number(data.streak.cur) || 0);
    }).catch(() => {});
    getLevels().then(({ data }) => {
      if (!alive) return;
      const lvl = Number(profile?.level) || 1;
      const found = (data || []).find((l) => l.level === lvl);
      setLvlLabel(rankName(lvl, found?.name_ar || ''));
    }).catch(() => {});
    return () => { alive = false; };
  }, [mobOpen, user?.id, profile?.level]);

  const closeMenu = (e) => e.currentTarget.closest('details')?.removeAttribute('open');
  const closeMob = () => setMobOpen(false);
  const full = loc.pathname.startsWith('/rooms/');
  const bare = loc.pathname === '/login';
  const initial = (profile?.username || profile?.full_name || '?')[0];
  const lvlNum = Number(profile?.level) || 1;
  const xpNum = Number(profile?.xp) || 0;
  return (<>
    {!bare && <header className="top"><div className="wrap bar">
      <Link to="/" className="brand" aria-label="QestoLabX — الرئيسية">
        <span className="logo"><img src={brandLogo} alt="" width="36" height="36" /></span>
        <span><bdi>Qesto</bdi><small><bdi>LabX</bdi></small></span>
      </Link>
      <nav className="main-nav" aria-label="التنقل الرئيسي">
        {user && <NavLink to="/dashboard"><LayoutDashboard size={26} aria-hidden />لوحتي</NavLink>}
        <NavLink to="/learn"><BookOpen size={26} aria-hidden /><span className="nav-label"><span>غرف تدريب</span><span>تفاعلية</span></span></NavLink>
        <NavLink to="/paths"><MapIcon size={26} aria-hidden /><span className="nav-label"><span>مسارات تعليمية</span><span>بشهادة</span></span></NavLink>
        <NavLink to="/leaderboard"><Trophy size={26} aria-hidden />المتصدرون</NavLink>
        <NavLink to="/verify"><ShieldCheck size={26} aria-hidden />تحقق</NavLink>
        {adminAccess?.is_admin && <NavLink to="/admin"><Settings2 size={26} aria-hidden />الإدارة</NavLink>}
      </nav>
      <div className="grow" />
      <Notifications />
      <span className="hsep" aria-hidden />
      {user ? (<>
        <HeaderStats />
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
        : <Link className="btn desktop-login" to="/login">دخول / تسجيل</Link>}
      <button type="button" className="mob-menu-btn" aria-label="فتح القائمة" aria-expanded={mobOpen} aria-controls="mob-drawer" onClick={() => setMobOpen(true)}>
        <Menu size={24} aria-hidden />
      </button>
    </div></header>}

    {/* TryHackMe-style mobile fullscreen drawer */}
    {!bare && mobOpen && (
      <div className="mob-drawer" id="mob-drawer" role="dialog" aria-modal="true" aria-label="القائمة الرئيسية" dir="rtl">
        <div className="mob-drawer-top" dir="ltr">
          <Link to="/" className="brand" onClick={closeMob} aria-label="QestoLabX — الرئيسية">
            <span className="logo"><img src={brandLogo} alt="" width="34" height="34" /></span>
            <span><bdi>Qesto</bdi><small><bdi>LabX</bdi></small></span>
          </Link>
          <button type="button" className="mob-close-btn" aria-label="إغلاق القائمة" onClick={closeMob}>
            <X size={24} aria-hidden />
          </button>
        </div>

        <div className="mob-drawer-body">
          {user ? (
            <>
              <button type="button" className="mob-profile-row" aria-expanded={acctOpen} onClick={() => setAcctOpen((o) => !o)}>
                {profile?.avatar_url
                  ? <img className="mob-avatar" src={profile.avatar_url} alt="" decoding="async" />
                  : <span className="mob-avatar">{initial}</span>}
                <span className="mob-profile-meta">
                  <strong><bdi>{profile?.full_name || profile?.username}</bdi></strong>
                  <small>المستوى <bdi>{lvlNum}</bdi>{lvlLabel ? ` · ${lvlLabel}` : ''}</small>
                </span>
                <ChevronDown size={20} className={`mob-chev${acctOpen ? ' open' : ''}`} aria-hidden />
              </button>

              {acctOpen && (
                <div className="mob-acct-links">
                  <Link to={profile?.username ? `/u/${profile.username}` : '/dashboard'} onClick={closeMob}><UserRound size={18} aria-hidden /> ملفي الشخصي</Link>
                  <Link to={profile?.username ? `/u/${profile.username}/badges` : '/dashboard'} onClick={closeMob}><Award size={18} aria-hidden /> الشارات</Link>
                  <Link to="/dashboard?tab=saved" onClick={closeMob}><Bookmark size={18} aria-hidden /> الغرف المحفوظة</Link>
                  <button type="button" className="pop-toggle" role="switch" aria-checked={theme === 'dark'} onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
                    <Moon size={18} aria-hidden /> الوضع الداكن <span className="sw" aria-hidden="true" />
                  </button>
                  <button type="button" className="mob-logout" onClick={() => { closeMob(); signOut(); }}><LogOut size={18} aria-hidden /> تسجيل الخروج</button>
                </div>
              )}

              <div className="mob-stat-grid" aria-label="إحصائياتك">
                <div className="mob-stat-card">
                  <strong><Flame size={17} className="mob-flame" aria-hidden /><bdi>{streakCur}</bdi></strong>
                  <span>سلسلة الأيام</span>
                </div>
                <div className="mob-stat-card">
                  <strong><bdi>{xpNum.toLocaleString('en-US')}</bdi></strong>
                  <span>النقاط</span>
                </div>
                <div className="mob-stat-card">
                  <strong><bdi>{lvlNum}</bdi></strong>
                  <span>المستوى</span>
                </div>
              </div>
            </>
          ) : (
            <div className="mob-guest-card">
              <p>سجل الدخول لحفظ تقدمك وكسب النقاط والشارات.</p>
              <Link className="btn" to="/login" onClick={closeMob}>دخول / تسجيل</Link>
              <button type="button" className="pop-toggle mob-guest-theme" role="switch" aria-checked={theme === 'dark'} onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
                <Moon size={18} aria-hidden /> الوضع الداكن <span className="sw" aria-hidden="true" />
              </button>
            </div>
          )}

          <p className="mob-menu-label">القائمة</p>
          <nav className="mob-nav" aria-label="روابط القائمة">
            {user && <NavLink to="/dashboard" onClick={closeMob}><LayoutDashboard size={22} aria-hidden /><span>لوحتي</span></NavLink>}
            <NavLink to="/learn" onClick={closeMob}><BookOpen size={22} aria-hidden /><span className="nav-label"><span>غرف تدريب</span><span>تفاعلية</span></span></NavLink>
            <NavLink to="/paths" onClick={closeMob}><MapIcon size={22} aria-hidden /><span className="nav-label"><span>مسارات تعليمية</span><span>بشهادة</span></span></NavLink>
            <NavLink to="/leaderboard" onClick={closeMob}><Trophy size={22} aria-hidden /><span>المتصدرون</span></NavLink>
            <NavLink to="/verify" onClick={closeMob}><ShieldCheck size={22} aria-hidden /><span>تحقق</span></NavLink>
            <NavLink to="/practice/windows" onClick={closeMob}><Monitor size={22} aria-hidden /><span>مختبر Windows</span></NavLink>
            {adminAccess?.is_admin && <NavLink to="/admin" onClick={closeMob}><Settings2 size={22} aria-hidden /><span>الإدارة</span></NavLink>}
          </nav>
        </div>
      </div>
    )}

    <main className={full || bare ? 'full' : 'wrap'}><Suspense fallback={<PageLoader />}><Outlet /></Suspense></main>
  </>);
}
export function Protected({ children }) {
  const { user, ready } = useAuth(); const loc = useLocation();
  if (!ready) return <PageLoader />;
  return user ? children : <Navigate to="/login" state={{ from: loc.pathname }} replace />;
}
