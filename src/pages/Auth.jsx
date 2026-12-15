import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
export default function Auth() {
  const { user } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const [mode, setMode] = useState('login'); const [f, setF] = useState({ email: '', password: '', username: '', full_name: '' });
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const to = loc.state?.from || '/dashboard';
  if (user) return <Navigate to={to} replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setMsg(''); setBusy(true);
    try {
      if (mode === 'register') {
        if (!/^[A-Za-z0-9_]{3,20}$/.test(f.username)) throw new Error('اسم المستخدم: 3–20 حرفًا إنجليزيًا أو أرقامًا أو _');
        if (f.password.length < 8) throw new Error('كلمة المرور 8 أحرف على الأقل');
        const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('username', f.username);
        if (count) throw new Error('اسم المستخدم مستخدم بالفعل');
        const { error } = await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { username: f.username, full_name: f.full_name }, emailRedirectTo: window.location.origin } });
        if (error) throw error; setMsg('تم إنشاء الحساب. افحص بريدك لتأكيد الإيميل ثم سجّل الدخول.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
        if (error) throw new Error('بيانات الدخول غير صحيحة أو الإيميل غير مؤكد'); nav(to, { replace: true });
      }
    } catch (er) { setMsg(er.message); } finally { setBusy(false); }
  }
  async function reset() {
    if (!f.email) return setMsg('اكتب بريدك أولًا');
    const { error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: window.location.origin });
    setMsg(error ? 'تعذر إرسال الرابط' : 'أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك');
  }
  const google = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
  return (
    <form className="card auth" onSubmit={submit}>
      <h2><Sprout size={26} color="#a3ea2a" aria-hidden /> {mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب'}</h2>
      {mode === 'register' && (<>
        <label>الاسم الكامل<input value={f.full_name} onChange={set('full_name')} required /></label>
        <label>اسم المستخدم<input dir="ltr" value={f.username} onChange={set('username')} required /></label></>)}
      <label>البريد الإلكتروني<input dir="ltr" type="email" value={f.email} onChange={set('email')} required /></label>
      <label>كلمة المرور<input dir="ltr" type="password" value={f.password} onChange={set('password')} required /></label>
      {msg && <p role="alert" className="note">{msg}</p>}
      <button className="btn" disabled={busy}>{mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
      <button type="button" className="btn ghost" onClick={google}>المتابعة عبر Google</button>
      <div className="row">
        <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'ليس لديك حساب؟ سجّل' : 'لديك حساب؟ ادخل'}</button>
        {mode === 'login' && <button type="button" className="link" onClick={reset}>نسيت كلمة المرور</button>}
      </div>
    </form>);
}
