import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { Award, BookOpen, Bookmark, LayoutDashboard, LogOut, Map as MapIcon, Moon, Settings2, ShieldCheck, Sprout, Trophy, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Notifications from './Notifications';
import HeaderStats from './HeaderStats';

const THEME_KEY = 'aq-theme';
function readTheme() { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } }

export function Layout() {
  const { user, profile, signOut } = useAuth(); const loc = useLocation();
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
