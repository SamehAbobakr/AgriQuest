import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Bookmark, CalendarDays, CheckCircle2, Circle, Crown, Flame, Gem, Info, Linkedin, Sprout } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getLevels } from '../lib/queries';
import { rankName } from '../lib/ranks';
import { linkedInAddUrl } from '../lib/linkedin';
import { useAuth } from '../context/AuthContext';
import PageLoader from '../components/PageLoader';
import Heatmap from '../components/Heatmap';
import BadgeGrid from '../components/BadgeGrid';
import { FollowBox, ProfileEditor, ProfileLinks } from '../components/Social';
import { Thumb } from '../components/ui';

function Grid() {
  return (<svg aria-hidden preserveAspectRatio="none" viewBox="0 0 1200 210"><defs>
    <pattern id="pg" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#a3ea2a" strokeOpacity=".07" /></pattern>
    <linearGradient id="pf" x1="0" x2="1"><stop offset="0" stopColor="#14532d" stopOpacity=".35" /><stop offset="1" stopColor="#1c2538" stopOpacity="0" /></linearGradient></defs>
    <rect width="1200" height="210" fill="url(#pg)" /><rect width="1200" height="210" fill="url(#pf)" /></svg>);
}

export default function Profile() {
  const { username } = useParams(); const loc = useLocation(); const [sp] = useSearchParams();
  const { user, profile: me, refreshProfile } = useAuth();
  const [p, setP] = useState(undefined); const [ver, setVer] = useState(0);
  const [editing, setEditing] = useState(sp.get('edit') === '1');
  const [levels, setLevels] = useState([]); const [cal, setCal] = useState(null); const [badges, setBadges] = useState(null);
  const [certs, setCerts] = useState(null); const [joins, setJoins] = useState(null); const [saved, setSaved] = useState(null);

  useEffect(() => {
    setP(undefined);
    supabase.from('profiles').select('id,username,full_name,avatar_url,links,xp,level,created_at').eq('username', username).maybeSingle()
      .then(({ data }) => setP(data));
  }, [username, ver]);
  useEffect(() => { if (loc.hash === '#edit' || sp.get('edit') === '1') setEditing(true); }, [loc.hash, sp]);

  const own = !!(user && p && user.id === p.id);
  const person = own && me ? { ...p, ...me } : p;
  const pid = p?.id;

  useEffect(() => {
    if (!pid) return;
    let alive = true;
    setCal(null); setBadges(null); setCerts(null); setJoins(null); setSaved(null);
    getLevels().then(({ data }) => { if (alive) setLevels(data || []); });
    supabase.rpc('activity_calendar', { p_user: pid }).then(({ data }) => { if (alive) setCal(data ?? null); });
    supabase.rpc('badge_status', { p_user: pid }).then(({ data }) => { if (alive) setBadges(Array.isArray(data) ? data : []); });
    if (own) {
      supabase.rpc('my_certificates').then(({ data }) => { if (alive) setCerts(Array.isArray(data) ? data : []); });
      supabase.from('saved_rooms').select('room_id, rooms(slug,title,cover_url)').order('created_at', { ascending: false })
        .then(({ data }) => { if (alive) setSaved(Array.isArray(data) ? data.filter((x) => x.rooms) : []); });
      supabase.from('room_joins').select('completed_at, rooms(slug,title,cover_url)').order('joined_at', { ascending: false })
        .then(({ data }) => { if (alive) setJoins(Array.isArray(data) ? data.filter((j) => j.rooms) : []); });
    }
    return () => { alive = false; };
  }, [pid, own, ver]);

  async function unsave(id) {
    setSaved((l) => (l || []).filter((x) => x.room_id !== id));
    await supabase.from('saved_rooms').delete().eq('room_id', id);
  }

  if (p === undefined) return <PageLoader />;
  if (!p) return <p className="err">لا يوجد مستخدم بهذا الاسم.</p>;

  const name = person.username || person.full_name || '';
  const cur = levels.find((l) => l.level === person.level); const next = levels.find((l) => l.level === person.level + 1);
  const curRank = rankName(person.level, cur?.name_ar || ''); const nextRank = next ? rankName(next.level, next.name_ar) : '';
  const pct = next && cur ? Math.min(100, Math.round(((person.xp - cur.min_xp) / (next.min_xp - cur.min_xp)) * 100)) : 100;
  const streak = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) }; const days = Array.isArray(cal?.days) ? cal.days : [];
  const hmData = cal ? { ...cal, days, streak } : null; const myJoins = joins || [];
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

  return (<div style={{ marginInline: 'calc(50% - 50vw)', marginTop: -28 }}>
    <div className="p-banner"><Grid /></div>
    <div className="wrap p-grid">
      <aside className="p-side">
        <div className="ava-big">{person.avatar_url ? <img src={person.avatar_url} alt="" decoding="async" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : name[0]?.toUpperCase()}<Crown className="crown" size={70} strokeWidth={1.6} aria-hidden /></div>
        <h1><bdi>{name}</bdi></h1>
        <div className="sub"><span><Sprout size={15} aria-hidden /> المستوى {person.level}: {curRank}</span>{person.created_at && <span><CalendarDays size={15} aria-hidden /> انضم في {new Date(person.created_at).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}</span>}</div>
        <ProfileLinks links={person.links} />
        <FollowBox key={person.id} id={person.id} />
        {own && <button type="button" className="btn ghost" aria-expanded={editing} aria-controls="profile-edit" onClick={() => setEditing((v) => !v)}>{editing ? 'إغلاق التعديل' : 'تعديل الملف والصورة'}</button>}
        <div className="bar-wrap" role="img" aria-label={`التقدم للمستوى التالي ${pct}%`}><div className="fill" style={{ width: `${pct}%` }} /><span>{next ? `${next.min_xp - person.xp} XP للمستوى «${nextRank}»` : 'أعلى مستوى'}</span></div>
        {own && <div className="p-actions"><Link className="btn blue" to="/dashboard">تابع التعلم</Link><Link className="btn ghost" to="/leaderboard">ترتيبي</Link></div>}
        {own && <div className="ready"><div className="rb"><i style={{ width: `${ready}%` }} /></div><div className="in">
          <h3>رحلتك {ready}% مكتملة</h3>
          <ul>{steps.map(([t, d]) => <li key={t} className={d ? 'd' : ''}>{d ? <CheckCircle2 size={18} aria-hidden /> : <Circle size={18} aria-hidden />}{t}</li>)}</ul></div></div>}
      </aside>
      <div style={{ minWidth: 0 }}>
        <div className="stat-strip">
          <div><strong><bdi>{person.xp}</bdi></strong><span><Gem size={13} aria-hidden /> نقاط الخبرة</span></div>
          <div><strong>{curRank}</strong><span>المستوى الحالي</span></div>
          <div><strong><bdi>{streak.best}</bdi></strong><span>أطول سلسلة أيام</span></div>
          <div><strong><bdi>{earned}</bdi></strong><span>الشارات المكتسبة</span></div>
        </div>
        {own && editing && <div id="profile-edit"><ProfileEditor profile={person} onSaved={() => { refreshProfile(); setVer((v) => v + 1); }} /></div>}
        {hmData && <section className="panel"><h2>النشاط خلال السنة <span title="اليوم النشط = يوم أنجزت فيه مهمة جديدة لأول مرة" style={{ color: 'var(--tx2)', display: 'inline-flex' }}><Info size={16} aria-label="اليوم النشط = يوم أنجزت فيه مهمة جديدة لأول مرة. تصفح الصفحات أو إعادة مهمة منجزة لا يحتسب." /></span></h2>
          <span className="count"><bdi>{total}</bdi> مهمة منجزة في آخر سنة</span>
          <div className="stats"><div><strong><bdi>{streak.cur}</bdi></strong><small className="muted"><Flame size={13} aria-hidden /> السلسلة الحالية</small></div>
            <div><strong><bdi>{streak.best}</bdi></strong><small className="muted">أطول سلسلة</small></div>
            <div><strong><bdi>{streak.total}</bdi></strong><small className="muted">إجمالي أيام التعلم</small></div></div>
          <Heatmap data={hmData} /></section>}
        <section className="panel"><div className="panel-h"><h2>الشارات</h2><Link className="see-all" to={`/u/${p.username}/badges`}>عرض كل الشارات ←</Link></div>{Array.isArray(badges) ? <BadgeGrid badges={badges.slice(0, 8)} /> : <PageLoader compact text="جار التحميل…" />}</section>
        {own && Array.isArray(certs) && certs.length > 0 && <section className="panel"><h2>شهاداتي</h2><ul className="list">{certs.map((c) => (
          <li key={c.code} className="card row"><span>{c.path_name} — <bdi>{c.code}</bdi>{c.revoked && <span className="err"> (ملغاة)</span>}</span>
            <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><Link className="btn ghost sm" to={`/verify/${c.code}`}>عرض الشهادة</Link>
              {!c.revoked && <a className="btn li sm" href={linkedInAddUrl(c)} target="_blank" rel="noopener noreferrer"><Linkedin size={15} aria-hidden /> أضف إلى LinkedIn</a>}</span></li>))}</ul></section>}
        {own && <section className="panel"><h2><Bookmark size={20} aria-hidden /> الغرف المحفوظة</h2>
          {saved === null ? <PageLoader compact text="جار التحميل…" /> : saved.length === 0 && <p className="muted">لم تحفظ أي غرفة بعد. اضغط «حفظ الغرفة» داخل أي غرفة لتجدها هنا.</p>}
          <div className="grid">{(saved || []).map((x) => (<div key={x.room_id} className="saved-card">
            <Link to={`/rooms/${x.rooms.slug}`} className="card room"><Thumb src={x.rooms.cover_url} seed={x.rooms.slug} /><div className="body"><h3>{x.rooms.title}</h3></div></Link>
            <button type="button" className="unsave" onClick={() => unsave(x.room_id)} aria-label={`إزالة ${x.rooms.title} من المحفوظات`} title="إزالة من المحفوظات"><Bookmark size={16} fill="currentColor" aria-hidden /></button></div>))}</div></section>}
        {own && <section className="panel"><h2>غرفي</h2>
          {joins === null ? <PageLoader compact text="جار التحميل…" /> : myJoins.length === 0 && <p className="muted">لم تنضم إلى أي غرفة بعد. <Link to="/learn?tab=rooms">استعرض الغرف</Link></p>}
          <div className="grid">{myJoins.map((j) => (
            <Link key={j.rooms.slug} to={`/rooms/${j.rooms.slug}`} className="card room"><Thumb src={j.rooms.cover_url} seed={j.rooms.slug} />
              <div className="body"><h3>{j.rooms.title}</h3><span className={j.completed_at ? 'ok' : 'muted'}>{j.completed_at ? 'مكتملة' : 'قيد التنفيذ'}</span></div></Link>))}</div></section>}
      </div>
    </div>
  </div>);
}
