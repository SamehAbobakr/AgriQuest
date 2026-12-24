import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, Printer, ShieldAlert } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import LinkedInButtons from '../components/LinkedInButtons';
import { fmtHoursAr } from '../lib/certSvg';
import Certificate from '../components/Certificate';
import PageLoader from '../components/PageLoader';
export default function Verify() {
  const { code } = useParams(); const nav = useNavigate(); const { user } = useAuth(); const [mine, setMine] = useState(false); const [input, setInput] = useState(code || '');
  const [res, setRes] = useState(undefined); const [err, setErr] = useState('');
  useEffect(() => {
    setRes(undefined); setErr(''); setInput(code || ''); if (!code) return;
    supabase.rpc('verify_certificate', { p_code: code }).then(({ data, error }) => (error ? setErr('تعذر التحقق الآن') : setRes(data ?? null)));
  }, [code]);
  // the LinkedIn "add to profile" button is for the certificate's owner only
  useEffect(() => {
    setMine(false); if (!user || !code) return;
    supabase.rpc('my_certificates').then(({ data }) => setMine(Array.isArray(data) && data.some((c) => c.code === code.trim().toUpperCase() && !c.revoked)));
  }, [code, user?.id]); // eslint-disable-line
  return (<>
    <h1>التحقق من شهادة</h1>
    <form className="row card" onSubmit={(e) => { e.preventDefault(); if (input.trim()) nav(`/verify/${encodeURIComponent(input.trim())}`); }}>
      <input dir="ltr" placeholder="AGQ-XXXX-XXXX-XXXX" value={input} onChange={(e) => setInput(e.target.value)} aria-label="رقم الشهادة" style={{ flex: 1 }} />
      <button className="btn">تحقق</button></form>
    {err && <p className="err" role="alert">{err}</p>}
    {code && res === undefined && !err && <PageLoader compact text="جار التحقق…" />}
    {res === null && <p className="card err" role="alert"><ShieldAlert size={18} aria-hidden /> لا توجد شهادة بهذا الرقم. تأكد من كتابته كما هو على الشهادة.</p>}
    {res && (<>
      <section className={`card verdict ${res.valid ? 'good' : 'bad'}`} role="status">
        <h2>{res.valid ? <><BadgeCheck aria-hidden /> شهادة صحيحة وموثقة</> : <><ShieldAlert aria-hidden /> هذه الشهادة ملغاة</>}</h2>
        <dl className="facts"><dt>المتعلم</dt><dd>{res.learner_name}</dd><dt>المسار</dt><dd>{res.path_name}</dd>
          <dt>تاريخ الإتمام</dt><dd>{new Date(res.issued_at).toLocaleDateString('ar-EG', { dateStyle: 'long' })}</dd>
          <dt>مدة التعلم المقدرة</dt><dd>{fmtHoursAr(res.est_minutes)} <small className="muted">(تقدير المشرفين، وليس وقتا مقاسا)</small></dd>
          <dt>رقم الشهادة</dt><dd dir="ltr">{res.code}</dd></dl>
        {res.valid && <div className="row no-print" style={{ flexWrap: 'wrap' }}><button className="btn ghost" onClick={() => window.print()}><Printer size={16} aria-hidden /> طباعة / حفظ PDF</button></div>}
        {res.valid && <LinkedInButtons cert={res} showAdd={mine} />}
      </section>
      {res.valid && <div className="cert-wrap"><Certificate cert={res} /></div>}
    </>)}
  </>);
}
