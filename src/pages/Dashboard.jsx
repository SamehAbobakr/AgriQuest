import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Circle, CheckCircle2, Crown, Flame, Gem, Info, Sprout } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import Heatmap from '../components/Heatmap';
import BadgeGrid from '../components/BadgeGrid';
import { Thumb } from '../components/ui';

function Grid() {
  return (<svg aria-hidden preserveAspectRatio="none" viewBox="0 0 1200 210"><defs>
    <pattern id="pg" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#a3ea2a" strokeOpacity=".07" /></pattern>
    <linearGradient id="pf" x1="0" x2="1"><stop offset="0" stopColor="#14532d" stopOpacity=".35" /><stop offset="1" stopColor="#1c2538" stopOpacity="0" /></linearGradient></defs>
    <rect width="1200" height="210" fill="url(#pg)" /><rect width="1200" height="210" fill="url(#pf)" /></svg>);
}

export default function Dashboard() {
  const { user, profile, profileError, refreshProfile, signOut } = useAuth(); const [levels, setLevels] = useState([]); const [joins, setJoins] = useState(null); const [cal, setCal] = useState(null); const [badges, setBadges] = useState(null); const [certs, setCerts] = useState([]);
  useEffect(() => {
    supabase.from('levels').select('*').order('level').then(({ data }) => setLevels(data || []));
    supabase.from('room_joins').select('completed_at, rooms(slug,title,cover_url)').order('joined_at', { ascending: false }).then(({ data }) => setJoins(Array.isArray(data) ? data : []));
    supabase.rpc('activity_calendar').then(({ data }) => setCal(data));
    supabase.rpc('my_certificates').then(({ data }) => setCerts(Array.isArray(data) ? data : []));
    supabase.rpc('badge_status').then(({ data }) => setBadges(data || []));
  }, []);
  if (!profile && profileError) return (<div className="card" role="alert" style={{ maxWidth: 640, margin: '40px auto' }}>
    <h2 className="err">تعذر تحميل ملفك الشخصي</h2><p className="muted">السبب:</p>
    <pre dir="ltr" style={{ whiteSpace: 'pre-wrap' }}>{profileError}</pre>
    <p className="muted">إن كان السبب «لا يوجد صف»، نفّذ في SQL Editor:</p>
    <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: '.8rem' }}>{`insert into profiles(id, username) values ('${user?.id}', 'user_${String(user?.id).slice(0, 8)}') on conflict do nothing;`}</pre>
    <div className="row" style={{ justifyContent: 'flex-start' }}><button className="btn" onClick={refreshProfile}>إعادة المحاولة</button><button className="btn ghost" onClick={signOut}>تسجيل الخروج</button></div></div>);
  if (!profile) return <p className="muted">جارٍ التحميل…</p>;
  const streak = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) }; const days = Array.isArray(cal?.days) ? cal.days : [];
  const hmData = cal ? { ...cal, days, streak } : null; const myJoins = (joins || []).filter((j) => j.rooms);
  const cur = levels.find((l) => l.level === profile.level); const next = levels.find((l) => l.level === profile.level + 1);
  const pct = next && cur ? Math.min(100, Math.round(((profile.xp - cur.min_xp) / (next.min_xp - cur.min_xp)) * 100)) : 100;
  const earned = (Array.isArray(badges) ? badges : []).filter((b) => b.awarded_at).length;
  const total = days.reduce((n, d) => n + (d.actions || 0), 0);
  const steps = [
    ['انضم إلى أول غرفة', myJoins.length > 0],
    ['أكمل أول غرفة', myJoins.some((j) => j.completed_at)],
    ['احصل على أول شارة', earned > 0],
    ['حافظ على سلسلة 3 أيام', streak.best >= 3],
    ['احصل على أول شهادة', (Array.isArray(certs) ? certs : []).length > 0],
  ];
  const ready = Math.round((steps.filter((s) => s[1]).length / steps.length) * 100);
  const name = profile.username || profile.full_name || '';
  return (<div style={{ marginInline: 'calc(50% - 50vw)', marginTop: -28 }}>
    <div className="p-banner"><Grid /></div>
    <div className="wrap p-grid">
      <aside className="p-side">
        <div className="ava-big">{profile.avatar_url ? <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : name[0]?.toUpperCase()}<Crown className="crown" size={70} strokeWidth={1.6} aria-hidden /></div>
        <h1><bdi>{name}</bdi></h1>
        <div className="sub"><span><Sprout size={15} aria-hidden /> المستوى {profile.level}: {cur?.name_ar}</span>{profile.created_at && <span><CalendarDays size={15} aria-hidden /> انضممت في {new Date(profile.created_at).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}</span>}</div>
        <div className="bar-wrap" role="img" aria-label={`التقدم للمستوى التالي ${pct}%`}><div className="fill" style={{ width: `${pct}%` }} /><span>{next ? `${next.min_xp - profile.xp} XP للمستوى «${next.name_ar}»` : 'أعلى مستوى'}</span></div>
        <div className="p-actions"><Link className="btn blue" to="/paths">تابع التعلّم</Link><Link className="btn ghost" to="/leaderboard">ترتيبي</Link></div>
        <div className="ready"><div className="rb"><i style={{ width: `${ready}%` }} /></div><div className="in">
          <h3>رحلتك {ready}% مكتملة</h3>
          <ul>{steps.map(([t, d]) => <li key={t} className={d ? 'd' : ''}>{d ? <CheckCircle2 size={18} aria-hidden /> : <Circle size={18} aria-hidden />}{t}</li>)}</ul></div></div>
      </aside>
      <div>
        <div className="stat-strip">
          <div><strong><bdi>{profile.xp}</bdi></strong><span><Gem size={13} aria-hidden /> نقاط الخبرة</span></div>
          <div><strong>{cur?.name_ar || '—'}</strong><span>المستوى الحالي</span></div>
          <div><strong><bdi>{streak.best}</bdi></strong><span>أطول سلسلة أيام</span></div>
          <div><strong><bdi>{earned}</bdi></strong><span>الشارات المكتسبة</span></div>
        </div>
        {hmData && <section className="panel"><h2>النشاط خلال السنة <span title="اليوم النشط = يوم أنجزت فيه مهمة جديدة لأول مرة" style={{ color: 'var(--tx2)', display: 'inline-flex' }}><Info size={16} aria-label="اليوم النشط = يوم أنجزت فيه مهمة جديدة لأول مرة. تصفّح الصفحات أو إعادة مهمة منجزة لا يُحتسب." /></span></h2>
          <span className="count"><bdi>{total}</bdi> مهمة منجزة في آخر سنة</span>
          <div className="stats"><div><strong><bdi>{streak.cur}</bdi></strong><small className="muted"><Flame size={13} aria-hidden /> السلسلة الحالية</small></div>
            <div><strong><bdi>{streak.best}</bdi></strong><small className="muted">أطول سلسلة</small></div>
            <div><strong><bdi>{streak.total}</bdi></strong><small className="muted">إجمالي أيام التعلّم</small></div></div>
          <Heatmap data={hmData} /></section>}
        <section className="panel"><h2>الشارات</h2>{Array.isArray(badges) && <BadgeGrid badges={badges} />}</section>
        {Array.isArray(certs) && certs.length > 0 && <section className="panel"><h2>شهاداتي</h2><ul className="list">{certs.map((c) => (
          <li key={c.code} className="card row"><span>{c.path_name} — <bdi>{c.code}</bdi>{c.revoked && <span className="err"> (ملغاة)</span>}</span>
            <Link className="btn ghost sm" to={`/verify/${c.code}`}>عرض الشهادة</Link></li>))}</ul></section>}
        <section className="panel"><h2>غرفي</h2>
          {myJoins.length === 0 && <p className="muted">لم تنضم إلى أي غرفة بعد. <Link to="/">استعرض الغرف</Link></p>}
          <div className="grid">{myJoins.map((j) => (
            <Link key={j.rooms.slug} to={`/rooms/${j.rooms.slug}`} className="card room"><Thumb src={j.rooms.cover_url} seed={j.rooms.slug} />
              <div className="body"><h3>{j.rooms.title}</h3><span className={j.completed_at ? 'ok' : 'muted'}>{j.completed_at ? 'مكتملة' : 'قيد التنفيذ'}</span></div></Link>))}</div></section>
      </div>
    </div></div>);
}
