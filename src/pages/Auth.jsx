import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import ResponsiveImage from '../components/ResponsiveImage';
import { trackEvent } from '../lib/analytics';
import brandLogo from '../assets/logo.png';

function GoogleIcon() {
  return (<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden focusable="false">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.6 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.2 5.2C36.9 40.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
  </svg>);
}

const FEATS = [
  'مختبرات تفاعلية بصور حقيقية من المزارع',
  'مسارات ومهام متدرجة في الهندسة الزراعية',
  'نقاط خبرة وشارات وإنجازات تحفّزك على الاستمرار',
];

export default function Auth() {
  const { user } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const [mode, setMode] = useState('login'); const [f, setF] = useState({ email: '', password: '', username: '', full_name: '' });
  const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [showPw, setShowPw] = useState(false);
  const to = loc.state?.from || '/dashboard';
  if (user) return <Navigate to={to} replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const swap = (m) => { setMode(m); setMsg(''); setOk(false); };
  async function submit(e) {
    e.preventDefault(); setMsg(''); setOk(false); setBusy(true);
    try {
      if (mode === 'register') {
        if (!/^[A-Za-z0-9_]{3,20}$/.test(f.username)) throw new Error('اسم المستخدم: 3–20 حرفا إنجليزيا أو أرقاما أو _');
        if (f.password.length < 8) throw new Error('كلمة المرور 8 أحرف على الأقل');
        const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('username', f.username);
        if (count) throw new Error('اسم المستخدم مستخدم بالفعل');
        const { error } = await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { username: f.username, full_name: f.full_name }, emailRedirectTo: window.location.origin } });
        if (error) throw error;
        trackEvent('sign_up', { method: 'email' });
        setOk(true); setMsg('تم إنشاء الحساب. افحص بريدك لتأكيد الإيميل ثم سجل الدخول.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
        if (error) throw new Error('بيانات الدخول غير صحيحة أو الإيميل غير مؤكد');
        trackEvent('login', { method: 'email' });
        nav(to, { replace: true });
      }
    } catch (er) { setMsg(er.message); } finally { setBusy(false); }
  }
  async function reset() {
    if (!f.email) { setOk(false); return setMsg('اكتب بريدك أولا'); }
    const { error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: window.location.origin });
    setOk(!error); setMsg(error ? 'تعذر إرسال الرابط' : 'أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك');
  }
  const google = () => {
    trackEvent('custom', { action: 'oauth_start', provider: 'google' });
    return supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
  };

  return (<div className="auth-page">
    <section className="auth-form-side">
      <header className="auth-bar">
        <Link to="/" className="brand" aria-label="QestoLabX — الرئيسية">
          <span className="logo"><img src={brandLogo} alt="" width="36" height="36" /></span>
          <span><bdi>Qesto</bdi><small><bdi>LabX</bdi></small></span>
        </Link>
        <Link to="/" className="auth-back"><ArrowRight size={16} aria-hidden /> الرئيسية</Link>
      </header>

      <div className="auth-center">
        <div className="auth-intro">
          <span className="auth-kicker">{mode === 'login' ? 'مرحبًا بعودتك' : 'انضم إلى QestoLabX'}</span>
          <h1>{mode === 'login' ? 'سجّل الدخول وواصل رحلتك الزراعية' : 'أنشئ حسابك وابدأ رحلة التعلّم'}</h1>
          <p>{mode === 'login' ? 'مهماتك ومختبراتك وتقدمك في انتظارك من حيث توقفت.' : 'حساب واحد يحفظ تقدمك ونقاط خبرتك وشاراتك في كل المسارات.'}</p>
        </div>

        <div className="auth-box">
          <button type="button" className="auth-oauth" onClick={google}><GoogleIcon /> المتابعة عبر Google</button>
          <div className="auth-or"><span>أو بالبريد الإلكتروني</span></div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && (<>
              <div className="auth-field"><label htmlFor="auth-name">الاسم الكامل</label>
                <input id="auth-name" autoComplete="name" placeholder="مثال: أحمد محمود" value={f.full_name} onChange={set('full_name')} required /></div>
              <div className="auth-field"><label htmlFor="auth-username">اسم المستخدم</label>
                <input id="auth-username" dir="ltr" autoComplete="username" placeholder="ahmed_agri" value={f.username} onChange={set('username')} required />
                <small>3–20 حرفًا إنجليزيًا أو أرقامًا أو _</small></div>
            </>)}
            <div className="auth-field"><label htmlFor="auth-email">البريد الإلكتروني</label>
              <input id="auth-email" dir="ltr" type="email" autoComplete="email" placeholder="name@example.com" value={f.email} onChange={set('email')} required /></div>
            <div className="auth-field">
              <div className="auth-field-h"><label htmlFor="auth-password">كلمة المرور</label>
                {mode === 'login' && <button type="button" className="link" onClick={reset}>نسيت كلمة المرور؟</button>}</div>
              <div className="auth-pw">
                <input id="auth-password" dir="ltr" type={showPw ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'register' ? '8 أحرف على الأقل' : '••••••••'} value={f.password} onChange={set('password')} required />
                <button type="button" className="auth-eye" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} aria-pressed={showPw}>
                  {showPw ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                </button>
              </div>
            </div>
            {msg && <p role="alert" className={`auth-msg${ok ? ' ok' : ''}`}>{msg}</p>}
            <button className="btn auth-submit" disabled={busy}>{busy ? 'جارٍ التنفيذ…' : mode === 'login' ? 'تسجيل الدخول' : 'إنشاء الحساب'}</button>
          </form>
        </div>

        <p className="auth-switch">
          {mode === 'login' ? 'ليس لديك حساب؟ ' : 'لديك حساب بالفعل؟ '}
          <button type="button" className="link" onClick={() => swap(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'أنشئ حسابًا جديدًا' : 'سجّل الدخول'}</button>
        </p>
        <p className="auth-terms">بالمتابعة أنت توافق على <Link to="/privacy">سياسة الخصوصية</Link>.</p>
      </div>
    </section>

    <aside className="auth-visual" aria-label="عن QestoLabX">
      <ResponsiveImage src="/auth-farm.jpg" alt="" priority sizes="(max-width: 900px) 100vw, 460px" />
      <div className="auth-visual-shade" aria-hidden="true" />
      <div className="auth-visual-body">
        <span className="auth-kicker">QestoLabX · تعلّم هندسة الزراعة</span>
        <h2>من الحقل إلى المختبر…<br />تعلّم بالممارسة.</h2>
        <p>جولات تفاعلية داخل الصوب والجرارات ومنشآت الإنتاج الحيواني، ومهام عملية تنقلك من المعرفة إلى التطبيق.</p>
        <ul className="auth-feats">
          {FEATS.map((t) => <li key={t}><span className="auth-check"><Check size={14} aria-hidden /></span>{t}</li>)}
        </ul>
      </div>
    </aside>
  </div>);
}
