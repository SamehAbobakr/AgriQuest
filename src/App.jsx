import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import NotFound from './components/NotFound';
import { Layout, Protected } from './components/Layout';
import Home from './pages/Home';
import Landing from './pages/Landing';
import Paths from './pages/Paths'; // يستورده Landing أصلا (الخريطة)، فيبقى مع الحزمة الأولى
import lazyRetry from './lib/lazyRetry';
import { initAnalytics, trackPageView } from './lib/analytics';

function AnalyticsTracker() {
  const loc = useLocation();
  useEffect(() => { initAnalytics(); }, []);
  useEffect(() => { trackPageView(loc.pathname); }, [loc.pathname]);
  return null;
}
// باقي الصفحات تُحمَّل عند الحاجة فقط (تقسيم الكود) لتسريع أول تحميل على الاتصالات البطيئة.
const Auth = lazyRetry(() => import('./pages/Auth'));
const Room = lazyRetry(() => import('./pages/Room'));
const Dashboard = lazyRetry(() => import('./pages/Dashboard'));
const Admin = lazyRetry(() => import('./pages/admin/Admin'));
const Privacy = lazyRetry(() => import('./pages/Privacy'));
const Profile = lazyRetry(() => import('./pages/Profile'));
const Badges = lazyRetry(() => import('./pages/Badges'));
const Leaderboard = lazyRetry(() => import('./pages/Leaderboard'));
const Verify = lazyRetry(() => import('./pages/Verify'));
const PathDetail = lazyRetry(() => import('./pages/PathDetail'));
const WindowsPractice = lazyRetry(() => import('./components/WindowsPractice'));
export default function App() {
  return (<><AnalyticsTracker /><Routes><Route element={<Layout />}>
    <Route path="/" element={<Home />} />
    <Route path="/learn" element={<Landing />} />
    <Route path="/login" element={<Auth />} />
    <Route path="/paths" element={<Paths />} /><Route path="/paths/:slug" element={<PathDetail />} />
    {/* الموديولات أصبحت تبويبًا داخل «تعلم» */}
    <Route path="/modules" element={<Navigate to="/learn?tab=modules" replace />} />
    <Route path="/verify" element={<Verify />} /><Route path="/verify/:code" element={<Verify />} />
    <Route path="/leaderboard" element={<Leaderboard />} />
    <Route path="/privacy" element={<Privacy />} />
    <Route path="/u/:username" element={<Profile />} />
    <Route path="/u/:username/badges" element={<Badges />} />
    <Route path="/rooms/:slug" element={<Room />} />
    <Route path="/practice/windows" element={<WindowsPractice />} />
    <Route path="/dashboard" element={<Protected><ErrorBoundary><Dashboard /></ErrorBoundary></Protected>} />
    <Route path="/admin" element={<Protected><Admin /></Protected>} />
    <Route path="/admin/:section" element={<Protected><Admin /></Protected>} />
    <Route path="*" element={<NotFound />} />
  </Route></Routes></>);
}
