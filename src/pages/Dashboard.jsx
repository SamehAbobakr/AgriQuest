import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft, BookOpen, Bookmark, CalendarDays, Check, CheckCircle2, Circle, Clock, Flame, History, Lock,
  ListChecks, Medal, Settings2, Sparkles, Target, Trophy, UserRound, Zap,
} from 'lucide-react';
import { supabase, DIFFICULTY, fmtMinutes } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import PageLoader from '../components/PageLoader';
import { Bars, Thumb } from '../components/ui';
import { levelName } from '../lib/plural';
import { rankName } from '../lib/ranks';
import { getLevels, getPublishedPaths, getRoomsCatalog, getLeaderboard } from '../lib/queries';

const DAY = 86400000;
const STATE_CHIP = {
  completed: ['ok', 'مكتملة'],
  in_progress: ['blue', 'قيد التنفيذ'],
  available: ['', 'متاحة'],
  locked: ['warn', 'مقفلة'],
  unavailable: ['warn', 'غير متاحة مؤقتا'],
};

// Monday 00:00 UTC — the same week boundary the weekly leaderboard uses.
function daysToWeeklyReset() {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7 || 7));
  return Math.max(1, Math.ceil((next - now) / DAY));
}
function daysAr(n) { return n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`; }
// First day (YYYY-MM-DD) of the learner's own week, Monday → Sunday, based on the server's "today" in their time zone.
function weekStartDay(today) {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function localDay(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const rtf = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
function timeAgo(ts) {
  const diff = (new Date(ts).getTime() - Date.now()) / 1000; const abs = Math.abs(diff);
  if (abs < 60) return 'الآن';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return new Date(ts).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' });
}

const ROOM_COLS = 'id,slug,title,description,cover_url,difficulty,est_minutes,path_id,position,created_at,published';

function LearnRow({ room, state, pct, action, extra }) {
  const done = state === 'completed';
  const p = done ? 100 : Math.max(0, Math.min(100, pct ?? 0));
  const chip = STATE_CHIP[state];
  const dim = state === 'locked' || state === 'unavailable';
  return (<li>
    <div className="dash-lrow">
      <Link to={`/rooms/${room.slug}`} className="dash-lrow-main">
        <span className={`dash-ring${done ? ' done' : ''}${dim ? ' locked' : ''}`} style={{ '--p': p }} aria-hidden>
          <Thumb src={room.cover_url} seed={room.slug} />
          {done && <span className="dash-ring-mark"><Check size={22} aria-hidden /></span>}
          {dim && <span className="dash-ring-mark locked"><Lock size={20} aria-hidden /></span>}
        </span>
        <span className="dash-linfo">
          <b>{room.title}</b>
          {room.description && <small>{room.description}</small>}
          <span className="dash-lmeta">
            {chip && <span className={`dash-chip ${chip[0]}`}>{chip[1]}</span>}
            <Bars level={room.difficulty} />
            {room.est_minutes != null && <span><Clock size={13} aria-hidden /> {fmtMinutes(room.est_minutes)}</span>}
            {extra}
          </span>
        </span>
      </Link>
      {action}
    </div>
  </li>);
}

export default function Dashboard() {
  const { user, profile, profileError, refreshProfile, signOut } = useAuth();
  const [levels, setLevels] = useState([]);
  const [paths, setPaths] = useState(null);
  const [overview, setOverview] = useState(null);
  const [joins, setJoins] = useState(null);
  const [saved, setSaved] = useState(null);
  const [rooms, setRooms] = useState(null);
  const [cal, setCal] = useState(null);
  const [badges, setBadges] = useState(null);
  const [certs, setCerts] = useState(null);
  const [lb, setLb] = useState(null);
  const [pathData, setPathData] = useState(undefined);
  const loc = useLocation();
  const tabFromUrl = useCallback(() => { const t = new URLSearchParams(loc.search).get('tab'); return t === 'saved' || t === 'recent' || t === 'current' ? t : null; }, [loc.search]);
  const [learnTab, setLearnTab] = useState(() => tabFromUrl() || 'current');
  const [roomsTab, setRoomsTab] = useState('rec');
  const learnRef = useRef(null);
  // open the requested tab when arriving from a link such as the account menu's "الغرف المحفوظة"
  useEffect(() => {
    const t = tabFromUrl();
    if (!t) return;
    setLearnTab(t);
    if (t === 'saved') requestAnimationFrame(() => learnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [loc.key, tabFromUrl]);

  useEffect(() => {
    // Stable reference data comes from the short-TTL cache (shared with the landing page / leaderboard).
    getLevels().then(({ data }) => setLevels(data || []));
    getPublishedPaths().then(({ data }) => setPaths(data || []));
    getRoomsCatalog().then(({ data }) => setRooms(data || []));
    getLeaderboard('weekly', 50, user?.id).then(({ data }) => setLb(data || null));
    // Learner-specific reads are never cached; all of them run in parallel.
    supabase.rpc('paths_overview').then(({ data }) => setOverview(Object.fromEntries((data || []).map((x) => [x.path_id, x]))));
    supabase.from('room_joins').select(`joined_at, completed_at, rooms(${ROOM_COLS})`).order('joined_at', { ascending: false })
      .then(({ data }) => setJoins(Array.isArray(data) ? data.filter((j) => j.rooms && j.rooms.published !== false) : []));
    supabase.from('saved_rooms').select(`room_id, created_at, rooms(${ROOM_COLS})`).order('created_at', { ascending: false })
      .then(({ data }) => setSaved(Array.isArray(data) ? data.filter((x) => x.rooms && x.rooms.published !== false) : []));
    supabase.rpc('activity_calendar').then(({ data }) => setCal(data || null));
    supabase.rpc('badge_status').then(({ data }) => setBadges(Array.isArray(data) ? data : []));
    supabase.rpc('my_certificates').then(({ data }) => setCerts(Array.isArray(data) ? data : []));
  }, [user?.id]);

  const myJoins = useMemo(() => (joins || []).filter((j) => j.rooms), [joins]);

  // Current path: the path of the most recently joined room if it is in progress,
  // otherwise any in-progress path, otherwise the most recent path, otherwise the first published path.
  const curPath = useMemo(() => {
    if (!paths || !overview) return null;
    const st = (p) => overview[p.id] || { rooms_total: 0, rooms_done: 0 };
    const inProg = (p) => { const s = st(p); return s.rooms_total > 0 && s.rooms_done > 0 && s.rooms_done < s.rooms_total; };
    const recentPid = myJoins[0]?.rooms?.path_id;
    return paths.find((p) => p.id === recentPid && inProg(p)) || paths.find(inProg) || paths.find((p) => p.id === recentPid)
      || paths.find((p) => st(p).rooms_total > 0) || paths[0] || null;
  }, [paths, overview, myJoins]);

  const curSlug = curPath?.slug;
  useEffect(() => {
    if (!curSlug) { setPathData(null); return; }
    let alive = true; setPathData(undefined);
    supabase.rpc('path_map', { p_slug: curSlug }).then(({ data }) => { if (alive) setPathData(data || null); });
    return () => { alive = false; };
  }, [curSlug]);

  const pathRooms = useMemo(() => (pathData?.rooms || []), [pathData]);
  const pathRoomById = useMemo(() => new Map(pathRooms.map((r) => [r.id, r])), [pathRooms]);
  const joinedByRoom = useMemo(() => new Map(myJoins.map((j) => [j.rooms.id, j])), [myJoins]);
  const stateOf = (room) => {
    const pr = pathRoomById.get(room.id); const j = joinedByRoom.get(room.id);
    if (j?.completed_at || pr?.state === 'completed') return 'completed';
    if (j || pr?.state === 'in_progress') return 'in_progress';
    return pr?.state || 'available';
  };
  const pctOf = (room) => { const pr = pathRoomById.get(room.id); return pr?.task_count ? Math.round((pr.done_count / pr.task_count) * 100) : undefined; };

  const curStat = overview && curPath ? (overview[curPath.id] || { rooms_total: 0, rooms_done: 0 }) : { rooms_total: 0, rooms_done: 0 };
  const curTotal = pathData ? pathRooms.length : (curStat.rooms_total || 0);
  const curDone = pathData ? pathRooms.filter((r) => r.state === 'completed').length : (curStat.rooms_done || 0);
  const curPct = curTotal ? Math.round((curDone / curTotal) * 100) : 0;

  const recRooms = useMemo(() => {
    if (!rooms) return [];
    const joinedIds = new Set(myJoins.map((j) => j.rooms.id));
    const curId = curPath?.id; const order = new Map((paths || []).map((p, i) => [p.id, i]));
    const rank = (r) => (r.path_id === curId ? 0 : 100 + (order.get(r.path_id) ?? 999));
    return rooms.filter((r) => !joinedIds.has(r.id))
      .sort((a, b) => rank(a) - rank(b) || (a.position ?? 0) - (b.position ?? 0)).slice(0, 4);
  }, [rooms, myJoins, curPath, paths]);
  const newestRooms = useMemo(() => [...(rooms || [])]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || (b.position ?? 0) - (a.position ?? 0))
    .slice(0, 4), [rooms]);

  async function unsave(id) {
    setSaved((l) => (l || []).filter((x) => x.room_id !== id));
    await supabase.from('saved_rooms').delete().eq('room_id', id);
  }

  // ---- derived learner state (safe while profile is loading) ----
  const streak = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) };
  const days = Array.isArray(cal?.days) ? cal.days : [];
  const earned = (Array.isArray(badges) ? badges : []).filter((b) => b.awarded_at).length;
  const completedRooms = myJoins.filter((j) => j.completed_at).length;
  const hasCert = (Array.isArray(certs) ? certs : []).length > 0;
  const inProgRoom = pathRooms.find((r) => r.state === 'in_progress');
  const availRoom = pathRooms.find((r) => r.state === 'available');
  const recentIncomplete = myJoins.find((j) => !j.completed_at)?.rooms;
  const nextRoom = inProgRoom || recentIncomplete || availRoom || null;
  const roomHref = nextRoom ? `/rooms/${nextRoom.slug}` : '/paths';
  const heroLabel = (inProgRoom || recentIncomplete) ? 'تابع من حيث توقفت' : availRoom ? 'ابدأ التعلم' : (completedRooms > 0 ? 'راجع غرفك' : 'استكشف المسارات');

  const steps = [
    ['انضم إلى أول غرفة', myJoins.length > 0, '/learn?tab=rooms'],
    ['أكمل أول غرفة', completedRooms > 0, roomHref],
    ['احصل على أول شارة', earned > 0, '/paths'],
    ['حافظ على سلسلة 3 أيام', streak.best >= 3, roomHref],
    ['احصل على أول شهادة', hasCert, '/paths'],
  ];
  const doneSteps = steps.filter((s) => s[1]).length;
  const ready = Math.round((doneSteps / steps.length) * 100);
  const nextStep = steps.find((s) => !s[1]);

  // Weekly missions (reset every week)
  const today = cal?.today || null;
  const weekStart = today ? weekStartDay(today) : null;
  const actionsWeek = weekStart ? days.filter((d) => d.day >= weekStart).reduce((n, d) => n + (d.actions || 0), 0) : 0;
  const completedWeek = weekStart ? myJoins.filter((j) => j.completed_at && localDay(j.completed_at) >= weekStart).length : 0;
  const xpWeek = lb?.me?.pts || 0;
  const missions = [
    { key: 'streak', label: 'حافظ على سلسلة يومين', icon: Flame, val: Math.min(streak.cur, 2), max: 2 },
    { key: 'rooms', label: 'أكمل غرفة هذا الأسبوع', icon: BookOpen, val: Math.min(completedWeek, 1), max: 1 },
    { key: 'tasks', label: 'أنجز 10 مهام', icon: ListChecks, val: Math.min(actionsWeek, 10), max: 10 },
    { key: 'xp', label: 'اجمع 100 XP', icon: Zap, val: Math.min(xpWeek, 100), max: 100 },
  ];
  const missionsDone = missions.filter((m) => m.val >= m.max).length;

  const feed = useMemo(() => {
    const items = [];
    for (const j of myJoins) {
      if (j.completed_at) items.push({ type: 'done', at: j.completed_at, room: j.rooms });
      if (j.joined_at) items.push({ type: 'join', at: j.joined_at, room: j.rooms });
    }
    return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 4);
  }, [myJoins]);

  // ---- guards ----
  if (!profile && profileError) return (<div className="card" role="alert" style={{ maxWidth: 640, margin: '40px auto' }}>
    <h2 className="err">تعذر تحميل ملفك الشخصي</h2><p className="muted">السبب:</p>
    <pre dir="ltr" style={{ whiteSpace: 'pre-wrap' }}>{profileError}</pre>
    <p className="muted">إن كان السبب «لا يوجد صف»، نفذ في SQL Editor:</p>
    <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: '.8rem' }}>{`insert into profiles(id, username) values ('${user?.id}', 'user_${String(user?.id).slice(0, 8)}') on conflict do nothing;`}</pre>
    <div className="row" style={{ justifyContent: 'flex-start' }}><button className="btn" onClick={refreshProfile}>إعادة المحاولة</button><button className="btn ghost" onClick={signOut}>تسجيل الخروج</button></div></div>);
  if (!profile) return <PageLoader />;

  const lvlNum = profile.level ?? 1;
  const curLevel = levels.find((l) => l.level === lvlNum);
  const nextLevel = levels.find((l) => l.level === lvlNum + 1);
  const xpPct = nextLevel && curLevel ? Math.min(100, Math.round(((profile.xp - curLevel.min_xp) / (nextLevel.min_xp - curLevel.min_xp)) * 100)) : 100;
  const name = profile.username || profile.full_name || '';
  const initial = (name || '?')[0].toUpperCase();
  const profileHref = profile.username ? `/u/${profile.username}` : '/dashboard';
  const daysLeft = daysToWeeklyReset();
  const meRow = lb?.me && lb.me.pts > 0 ? lb.me : null;
  const topRow = lb?.rows?.[0] || null;
  const roomsShown = roomsTab === 'rec' ? recRooms : newestRooms;

  return (<div className="dash-grid">
    <div className="dash-main">
      {/* Greeting, like TryHackMe's "Hey …! Lock in what you learned" */}
      <section className="dash-card dash-hero" aria-label="ترحيب">
        <span className="dash-hero-ava">{profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : initial}</span>
        <div className="dash-hero-t">
          <h1>أهلاً <bdi>{name}</bdi>!</h1>
          <p>{streak.cur > 0 ? `سلسلتك الحالية ${daysAr(streak.cur)} — واصل التقدم!` : 'ثبّت ما تعلمته وواصل رحلتك الزراعية.'}</p>
        </div>
        <Link className="btn blue dash-hero-btn" to={roomHref}><Sparkles size={17} aria-hidden /> {heroLabel}</Link>
      </section>

      {/* My Learning */}
      <section className="dash-card" id="learning" ref={learnRef} aria-label="تعلّمي">
        <div className="dash-lhead">
          <h2>تعلّمي</h2>
          <div className="dash-tabs" role="tablist" aria-label="أقسام التعلم">
            <button type="button" role="tab" aria-selected={learnTab === 'current'} onClick={() => setLearnTab('current')}><BookOpen size={17} aria-hidden /> الحالي</button>
            <button type="button" role="tab" aria-selected={learnTab === 'recent'} onClick={() => setLearnTab('recent')}><History size={17} aria-hidden /> الأخير</button>
            <button type="button" role="tab" aria-selected={learnTab === 'saved'} onClick={() => setLearnTab('saved')}><Bookmark size={17} aria-hidden /> المحفوظ</button>
          </div>
        </div>

        {learnTab === 'current' && (!paths || !overview || joins === null ? <PageLoader compact text="جار التحميل…" />
          : !curPath ? <p className="muted dash-empty">لا توجد مسارات منشورة بعد. <Link className="dash-link" to="/learn?tab=rooms">استعرض الغرف</Link></p>
            : <>
              <div className="dash-pathhead">
                <h3>{levelName(curPath.name_ar)}</h3>
                <div className="dash-pathbar" role="progressbar" aria-valuenow={curPct} aria-valuemin="0" aria-valuemax="100" aria-label="تقدمك في المسار"><i style={{ width: `${curPct}%` }} /></div>
                <span className="dash-pct"><bdi>{curPct}%</bdi></span>
                <span className="dash-pathmeta"><bdi>{curDone}/{curTotal}</bdi> غرفة</span>
              </div>
              {pathData === undefined ? <PageLoader compact text="جار التحميل…" />
                : !pathData ? <p className="muted dash-empty">تعذر تحميل غرف هذا المسار.</p>
                  : pathRooms.length === 0 ? <p className="muted dash-empty">لا توجد غرف منشورة في هذا المسار بعد.</p>
                    : <ul className="dash-list">{pathRooms.map((r) => (
                      <LearnRow key={r.id} room={r} state={r.state} pct={r.task_count ? Math.round((r.done_count / r.task_count) * 100) : 0} />
                    ))}</ul>}
              <div className="dash-foot"><Link className="btn ghost dash-view" to={`/paths/${curPath.slug}`}>عرض المسار <ArrowLeft size={16} aria-hidden /></Link></div>
            </>)}

        {learnTab === 'recent' && (joins === null ? <PageLoader compact text="جار التحميل…" />
          : myJoins.length === 0 ? <p className="muted dash-empty">لم تنضم إلى أي غرفة بعد. <Link className="dash-link" to="/learn?tab=rooms">استعرض الغرف</Link></p>
            : <ul className="dash-list">{myJoins.map((j) => (
              <LearnRow key={j.rooms.id} room={j.rooms} state={stateOf(j.rooms)} pct={pctOf(j.rooms)}
                extra={<span><CalendarDays size={13} aria-hidden /> {new Date(j.joined_at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })}</span>} />
            ))}</ul>)}

        {learnTab === 'saved' && (saved === null ? <PageLoader compact text="جار التحميل…" />
          : saved.length === 0 ? <p className="muted dash-empty">لم تحفظ أي غرفة بعد. اضغط «حفظ الغرفة» داخل أي غرفة لتجدها هنا.</p>
            : <ul className="dash-list">{saved.map((x) => (
              <LearnRow key={x.room_id} room={x.rooms} state={stateOf(x.rooms)} pct={pctOf(x.rooms)}
                action={<button type="button" className="dash-x" onClick={() => unsave(x.room_id)} aria-label={`إزالة ${x.rooms.title} من المحفوظات`} title="إزالة من المحفوظات"><Bookmark size={16} fill="currentColor" aria-hidden /></button>} />
            ))}</ul>)}
      </section>

      {/* League */}
      <section className="dash-card dash-league" aria-label="دوري المتصدرين">
        <div className="dash-league-top">
          <div>
            <h2>دوري المتصدرين</h2>
            <p className="dash-sub">ينتهي التحدي الأسبوعي خلال {daysAr(daysLeft)}</p>
          </div>
          <span className="dash-emblem" aria-hidden><Trophy size={32} /></span>
        </div>
        <div className="dash-league-in">
          <span className="dash-emblem sm" aria-hidden><Medal size={26} /></span>
          {lb === null ? <PageLoader compact text="جار التحميل…" />
            : meRow ? <p>أنت في المركز <bdi>#{meRow.rnk}</bdi> هذا الأسبوع بـ <bdi>{meRow.pts}</bdi> نقطة. واصل التقدم!</p>
              : <p>لم تسجل نقاطًا هذا الأسبوع بعد. ابدأ غرفة وانضم إلى المنافسة!</p>}
          {topRow && <small>المتصدر حاليًا: <bdi>{topRow.username}</bdi> — <bdi>{topRow.pts}</bdi> نقطة</small>}
          <Link className="btn ghost" to="/leaderboard">عرض المتصدرين</Link>
        </div>
      </section>

      {/* New Rooms */}
      <section className="dash-card" aria-label="غرف جديدة">
        <div className="dash-lhead stack">
          <h2>غرف جديدة</h2>
          <div className="dash-tabs under" role="tablist" aria-label="اقتراحات الغرف">
            <button type="button" role="tab" aria-selected={roomsTab === 'rec'} onClick={() => setRoomsTab('rec')}>مقترحة لك</button>
            <button type="button" role="tab" aria-selected={roomsTab === 'new'} onClick={() => setRoomsTab('new')}>أحدث الغرف</button>
          </div>
        </div>
        {rooms === null ? <PageLoader compact text="جار التحميل…" />
          : roomsShown.length === 0 ? <p className="muted dash-empty">{roomsTab === 'rec' ? 'انضممت إلى كل الغرف المتاحة — أحسنت!' : 'لا توجد غرف منشورة بعد.'}</p>
            : <div className="dash-roomgrid">{roomsShown.map((r) => (
              <Link key={r.id} to={`/rooms/${r.slug}`} className="dash-rcard">
                <Thumb src={r.cover_url} seed={r.slug} className="dash-rcard-img" />
                <span className="dash-rcard-b">
                  <h3>{r.title}</h3>
                  <span className={`dash-diff ${r.difficulty}`}><Bars level={r.difficulty} /> {DIFFICULTY[r.difficulty] || ''}</span>
                </span>
              </Link>
            ))}</div>}
        <div className="dash-more"><Link to="/learn?tab=rooms">عرض كل الغرف</Link></div>
      </section>
    </div>

    {/* Right rail (RTL: left column) */}
    <aside className="dash-rail" aria-label="ملخصي">
      {/* Mini profile card — the dashboard stays learning-focused; full profile lives on its own page */}
      <section className="dash-card dash-me" aria-label="ملفي الشخصي">
        <div className="dash-me-top">
          <span className="dash-me-ava">{profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : initial}</span>
          <div>
            <b><bdi>{name}</bdi></b>
            <small>المستوى <bdi>{lvlNum}</bdi>: {rankName(lvlNum, curLevel?.name_ar || '')}</small>
          </div>
        </div>
        <div className="dash-xp">
          <div className="dash-xp-h"><span><bdi>{profile.xp}</bdi> XP</span><span>{nextLevel ? `${nextLevel.min_xp - profile.xp} XP للمستوى التالي` : 'أعلى مستوى'}</span></div>
          <div className="dash-xp-bar" role="img" aria-label={`التقدم للمستوى التالي ${xpPct}%`}><i style={{ width: `${xpPct}%` }} /></div>
        </div>
        <div className="dash-me-acts">
          <Link className="btn blue" to={profileHref}><UserRound size={15} aria-hidden /> ملفي الشخصي</Link>
          <Link className="btn ghost" to={`${profileHref}${profileHref.includes('?') ? '&' : '?'}edit=1`}><Settings2 size={15} aria-hidden /> تعديل</Link>
        </div>
      </section>

      {/* Journey checklist */}
      <section className="dash-card dash-journey" aria-label="رحلتك التعليمية">
        <div className="dash-h"><h2>رحلتك التعليمية</h2><span className="dash-chip blue"><bdi>{ready}%</bdi></span></div>
        <p className="dash-sub">أنجز الخطوات الأولى لتبني أساسك في الزراعة خطوة بخطوة.</p>
        <div className="dash-prog" role="progressbar" aria-valuenow={ready} aria-valuemin="0" aria-valuemax="100" aria-label={`رحلتك ${ready}% مكتملة`}><i style={{ width: `${ready}%` }} /></div>
        <div className="dash-prog-l"><b><bdi>{doneSteps}/{steps.length}</bdi></b><span>خطوات مكتملة</span></div>
        <ul className="dash-steps">{steps.map(([t, d]) => (
          <li key={t} className={d ? 'd' : ''}>{d ? <CheckCircle2 size={18} aria-hidden /> : <Circle size={18} aria-hidden />}<span>{t}</span></li>
        ))}</ul>
        <Link className="btn ghost dash-full" to={nextStep ? nextStep[2] : '/paths'}>
          {nextStep ? `الخطوة التالية: ${nextStep[0]}` : 'أحسنت! أكملت كل الخطوات'} <ArrowLeft size={16} aria-hidden />
        </Link>
      </section>

      {/* Weekly missions */}
      <section className="dash-card dash-missions" aria-label="مهام الأسبوع">
        <div className="dash-mis-head"><Clock size={15} aria-hidden /><span>تُحدَّث المهام كل أسبوع</span></div>
        <div className="dash-mis-body">
          <div className="dash-mis-top">
            <span className="dash-mis-ico" aria-hidden><Target size={24} /></span>
            <div><h2>مهام الأسبوع</h2><p className="dash-sub">أنجز المهام وارفع نقاطك.</p></div>
          </div>
          {missions.map((m) => {
            const Icon = m.icon; const pct = Math.round((m.val / m.max) * 100); const done = m.val >= m.max;
            return (<div key={m.key} className={`dash-mis${done ? ' done' : ''}`}>
              <div className="dash-mis-r"><span>{m.label}</span><bdi>{m.val}/{m.max}</bdi></div>
              <div className="dash-mis-b">
                <Icon size={16} aria-hidden />
                <div className="dash-mis-bar" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100" aria-label={m.label}><i style={{ width: `${pct}%` }} /></div>
              </div>
            </div>);
          })}
          <div className="dash-mis-foot">
            <span className="dash-mis-ico" aria-hidden><Medal size={20} /></span>
            <div>
              <b>أكملت <bdi>{missionsDone}</bdi> من <bdi>{missions.length}</bdi> مهام</b>
              <small>{missionsDone === missions.length ? 'رائع! أنجزت كل مهام الأسبوع.' : 'أكمل المهام المتبقية قبل نهاية الأسبوع.'}</small>
            </div>
          </div>
        </div>
      </section>

      {/* My recent activity (feed) */}
      <section className="dash-card dash-feed" aria-label="آخر نشاطي">
        <div className="dash-h"><h2>آخر نشاطي</h2></div>
        {joins === null ? <PageLoader compact text="جار التحميل…" />
          : feed.length === 0 ? <p className="muted dash-empty">لا يوجد نشاط بعد. ابدأ أول غرفة ليظهر نشاطك هنا.</p>
            : <ul className="dash-feed-list">{feed.map((e, i) => {
              const done = e.type === 'done';
              return (<li key={`${e.type}-${e.room.id}-${i}`} className="dash-feed-i">
                <span className="dash-feed-ava" aria-hidden>{profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : initial}</span>
                <div className="dash-feed-c">
                  <b><bdi>{name}</bdi></b>
                  <p>{done ? <>أكملت غرفة <Link to={`/rooms/${e.room.slug}`}>«{e.room.title}»</Link> 🎉</> : <>انضممت إلى غرفة <Link to={`/rooms/${e.room.slug}`}>«{e.room.title}»</Link></>}</p>
                  <time dateTime={e.at}>{timeAgo(e.at)}</time>
                </div>
                <Link to={`/rooms/${e.room.slug}`} className="dash-feed-thumb" aria-hidden tabIndex={-1}><Thumb src={e.room.cover_url} seed={e.room.slug} /></Link>
              </li>);
            })}</ul>}
        {feed.length > 0 && <button type="button" className="btn ghost dash-full" onClick={() => { setLearnTab('recent'); learnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>عرض كل نشاطي</button>}
      </section>
    </aside>
  </div>);
}
