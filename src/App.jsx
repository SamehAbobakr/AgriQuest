import { Routes, Route } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import { Layout, Protected } from './components/Layout';
import Landing from './pages/Landing'; import Auth from './pages/Auth'; import Room from './pages/Room'; import Dashboard from './pages/Dashboard'; import Admin from './pages/admin/Admin';
import Privacy from './pages/Privacy';
import Profile from './pages/Profile';
import Leaderboard from './pages/Leaderboard'; import Verify from './pages/Verify'; import Paths from './pages/Paths'; import PathDetail from './pages/PathDetail'; import Modules from './pages/Modules';
export default function App() {
  return (<Routes><Route element={<Layout />}>
    <Route path="/" element={<Landing />} /><Route path="/login" element={<Auth />} />
    <Route path="/paths" element={<Paths />} /><Route path="/paths/:slug" element={<PathDetail />} />
    <Route path="/modules" element={<Modules />} />
    <Route path="/verify" element={<Verify />} /><Route path="/verify/:code" element={<Verify />} />
    <Route path="/leaderboard" element={<Leaderboard />} />
    <Route path="/privacy" element={<Privacy />} />
    <Route path="/u/:username" element={<Profile />} />
    <Route path="/rooms/:slug" element={<Room />} />
    <Route path="/dashboard" element={<Protected><ErrorBoundary><Dashboard /></ErrorBoundary></Protected>} />
    <Route path="/admin" element={<Protected><Admin /></Protected>} />
    <Route path="/admin/:section" element={<Protected><Admin /></Protected>} />
    <Route path="*" element={<p className="err">الصفحة غير موجودة.</p>} />
  </Route></Routes>);
}
