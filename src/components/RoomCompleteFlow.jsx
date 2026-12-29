import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BookOpen, Bookmark, Check, CheckCircle2, Clock, Flame, History,
  Linkedin, ListChecks, Lock, MessageCircle, Share2, Sparkles, Trophy, X, Zap,
} from 'lucide-react';
import { supabase, fmtMinutes } from '../lib/supabase';
import { Bars, Thumb } from './ui';
import { levelName } from '../lib/plural';
import '../room-complete.css';

const DAY_AR = ['إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت', 'أحد'];
const DAY_SHORT = ['إث', 'ثل', 'أر', 'خم', 'جم', 'سب', 'أح'];
const GOALS = [
  { days: 3, label: 'جيد' },
  { days: 7, label: 'رائع' },
  { days: 30, label: 'لا يُوقف' },
];
const GOAL_KEY = 'aq-streak-goal';
const STEPS = [
  { key: 'done', label: 'اكتمال الغرفة' },
  { key: 'streak', label: 'السلسلة' },
  { key: 'league', label: 'الدوري' },
  { key: 'share', label: 'المشاركة' },
  { key: 'review', label: 'تعلّمي' },
];
const STATE_LABEL = { completed: 'مكتملة', in_progress: 'قيد التنفيذ', available: 'متاحة', locked: 'مقفلة' };
const JOIN_COLS = 'joined_at, completed_at, rooms(id,slug,title,description,cover_url,difficulty,est_minutes,path_id,published)';
const SAVE_COLS = 'room_id, rooms(id,slug,title,description,cover_url,difficulty,est_minutes,path_id,published)';

function daysAr(n) {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومان';
  if (n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function weekStrip(today, dayMap) {
  const base = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];
  const offset = (base.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(base);
  monday.setUTCDate(base.getUTCDate() - offset);
  return DAY_AR.map((label, i) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return {
      iso, label, short: DAY_SHORT[i],
      active: (dayMap.get(iso)?.actions || 0) > 0,
      current: iso === today,
      future: iso > today,
    };
  });
}

function leagueFor(level) {
  const n = Number(level) || 1;
  if (n >= 17) return { name: 'الألماسي', color: '#7dd3fc' };
  if (n >= 13) return { name: 'البلاتيني', color: '#c4b5fd' };
  if (n >= 9) return { name: 'الذهبي', color: '#fbbf24' };
  if (n >= 5) return { name: 'الفضي', color: '#cbd5e1' };
  return { name: 'البرونزي', color: '#e0a458' };
}

function Mascot({ x = 0, y = 0, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 42c-20 0-34-16-34-36C-34-12-22-26-6-30c4-14 20-18 28-8 10 2 18 12 18 26C40 24 22 42 0 42z" fill="#7ed321" />
      <path d="M-2 -29c-2-14 8-22 20-22-2 12-8 20-20 22z" fill="#a3ea2a" />
      <ellipse cx="-11" cy="0" rx="6.5" ry="9" fill="#0b1220" />
      <ellipse cx="13" cy="0" rx="6.5" ry="9" fill="#0b1220" />
      <circle cx="-9" cy="-3" r="2.2" fill="#fff" />
      <circle cx="15" cy="-3" r="2.2" fill="#fff" />
      <path d="M-6 16c4 5 12 5 16 0" stroke="#0b1220" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M-25 12c-8-2-12 4-12 10 8 2 13-2 12-10zM24 12c8-2 12 4 12 10-8 2-13-2-12-10z" fill="#5cb814" />
    </g>
  );
}

function TilesArt() {
  const tiles = [
    [86, 56, '#3b4660', '#2a3449', false],
    [148, 92, '#4b5875', '#333f58', false],
    [210, 128, '#65758d', '#3e4b64', false],
    [274, 164, '#cbd5e1', '#7c8aa3', true],
    [338, 200, '#e2e8f0', '#8b97ad', true],
    [404, 236, '#f1f5f9', '#95a2b8', true],
  ];
  const w = 46, h = 23, t = 11;
  return (
    <svg viewBox="0 0 480 300" className="rcf-svg rcf-tiles" aria-hidden="true">
      <defs>
        <radialGradient id="rcf-tile-glow" cx=".68" cy=".72" r=".55">
          <stop offset="0" stopColor="#a3ea2a" stopOpacity=".42" />
          <stop offset=".55" stopColor="#4f8cff" stopOpacity=".14" />
          <stop offset="1" stopColor="#4f8cff" stopOpacity="0" />
        </radialGradient>
        <filter id="rcf-tile-sh" x="-40%" y="-40%" width="180%" height="200%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000" floodOpacity=".45" />
        </filter>
      </defs>
      <ellipse cx="330" cy="215" rx="190" ry="110" fill="url(#rcf-tile-glow)" />
      {tiles.map(([x, y, top, side, hi]) => (
        <g key={`${x}:${y}`} filter="url(#rcf-tile-sh)">
          <polygon points={`${x - w},${y} ${x},${y + h} ${x},${y + h + t} ${x - w},${y + t}`} fill={side} />
          <polygon points={`${x + w},${y} ${x},${y + h} ${x},${y + h + t} ${x + w},${y + t}`} fill={top} opacity=".82" />
          <polygon points={`${x},${y - h} ${x + w},${y} ${x},${y + h} ${x - w},${y}`} fill={top} />
          {hi && <polygon points={`${x - w + 5},${y} ${x},${y + h - 5} ${x + w - 5},${y} ${x},${y - h + 5}`} fill="none" stroke="#a3ea2a" strokeWidth="2.4" strokeLinejoin="round" />}
        </g>
      ))}
      <Mascot x={384} y={70} scale={0.9} />
      <g fill="#a3ea2a" opacity=".8">
        <path d="M430 42v14M423 49h14" stroke="#a3ea2a" strokeWidth="2" strokeLinecap="round" />
        <circle cx="66" cy="150" r="3" />
      </g>
    </svg>
  );
}

function StreakArt() {
  return (
    <svg viewBox="0 0 240 220" className="rcf-svg rcf-streak-art" aria-hidden="true">
      <defs>
        <radialGradient id="rcf-streak-glow" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ff9f1c" stopOpacity=".4" />
          <stop offset=".55" stopColor="#a3ea2a" stopOpacity=".16" />
          <stop offset="1" stopColor="#a3ea2a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rcf-flame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd166" />
          <stop offset=".5" stopColor="#ff8a1f" />
          <stop offset="1" stopColor="#ff5b1f" />
        </linearGradient>
      </defs>
      <circle cx="120" cy="112" r="104" fill="url(#rcf-streak-glow)" />
      <path d="M55 138c-16-28-4-54 14-70 0 20 13 24 18 9 7-22 26-40 48-50-9 24 5 36 20 50 18 16 26 40 16 65-10 28-38 44-66 44-30 0-52-19-50-48z" fill="url(#rcf-flame)" />
      <path d="M86 146c-8-16-1-30 9-38 0 11 7 13 10 5 4-12 14-22 26-27-5 13 3 20 11 28 10 9 14 22 9 36-6 15-21 23-36 23-16 0-28-10-29-27z" fill="#ffd166" opacity=".55" />
      <Mascot x={122} y={132} scale={1.35} />
      <g stroke="#ffb020" strokeWidth="2.2" strokeLinecap="round" opacity=".85">
        <path d="M42 60v12M36 66h12" />
        <path d="M202 150v10M197 155h10" />
      </g>
    </svg>
  );
}

function LeagueArt({ color = '#cbd5e1' }) {
  const block = (cx, cy, w, top, left, right) => (
    <g key={`${cx}:${cy}`}>
      <polygon points={`${cx - w},${cy} ${cx},${cy + w * 0.45} ${cx},${cy + w * 0.45 + 24} ${cx - w},${cy + 24}`} fill={left} />
      <polygon points={`${cx + w},${cy} ${cx},${cy + w * 0.45} ${cx},${cy + w * 0.45 + 24} ${cx + w},${cy + 24}`} fill={right} />
      <polygon points={`${cx},${cy - w * 0.45} ${cx + w},${cy} ${cx},${cy + w * 0.45} ${cx - w},${cy}`} fill={top} />
    </g>
  );
  const hex = (cx, cy, r) => {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 90);
      return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    }).join(' ');
    return pts;
  };
  return (
    <svg viewBox="0 0 300 210" className="rcf-svg rcf-league-art" aria-hidden="true">
      <defs>
        <radialGradient id="rcf-league-glow" cx=".5" cy=".45" r=".5">
          <stop offset="0" stopColor={color} stopOpacity=".35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rcf-medal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset=".55" stopColor={color} />
          <stop offset="1" stopColor="#475569" />
        </linearGradient>
      </defs>
      <ellipse cx="150" cy="105" rx="130" ry="95" fill="url(#rcf-league-glow)" />
      {block(80, 142, 42, '#8a6a5a', '#6b5044', '#574036')}
      {block(220, 142, 42, '#8a6a5a', '#6b5044', '#574036')}
      {block(150, 160, 58, '#a37d69', '#7c5d4d', '#63483c')}
      <ellipse cx="150" cy="110" rx="44" ry="44" fill="#0b1220" opacity=".35" />
      <polygon points={hex(150, 78, 40)} fill="url(#rcf-medal)" stroke="#fff" strokeOpacity=".55" strokeWidth="2" />
      <polygon points={hex(150, 78, 28)} fill="none" stroke="#0b1220" strokeOpacity=".35" strokeWidth="2" />
      <path d="M150 60l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5-11.2-5.9-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill="#fff" opacity=".82" />
      <g stroke={color} strokeWidth="2" strokeLinecap="round" opacity=".8">
        <path d="M48 50v12M42 56h12" />
        <path d="M252 40v10M247 45h10" />
        <path d="M214 76l6 6M220 76l-6 6" />
        <path d="M78 96l5 5M83 96l-5 5" />
      </g>
    </svg>
  );
}

function ShareArt() {
  return (
    <svg viewBox="0 0 320 240" className="rcf-svg rcf-share-art" aria-hidden="true">
      <defs>
        <linearGradient id="rcf-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a3ea2a" stopOpacity=".05" />
          <stop offset=".55" stopColor="#a3ea2a" stopOpacity=".28" />
          <stop offset="1" stopColor="#a3ea2a" stopOpacity=".05" />
        </linearGradient>
        <linearGradient id="rcf-tile-top" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9f99d" />
          <stop offset=".5" stopColor="#a3ea2a" />
          <stop offset="1" stopColor="#3f6212" />
        </linearGradient>
        <radialGradient id="rcf-share-glow" cx=".5" cy=".65" r=".5">
          <stop offset="0" stopColor="#a3ea2a" stopOpacity=".28" />
          <stop offset="1" stopColor="#a3ea2a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="180" rx="150" ry="80" fill="url(#rcf-share-glow)" />
      <polygon points="160,6 62,176 258,176" fill="url(#rcf-beam)" />
      <g opacity=".9">
        <polygon points="102,150 160,174 160,230 102,206" fill="#27461a" />
        <polygon points="218,150 160,174 160,230 218,206" fill="#1a3211" />
        <polygon points="160,126 218,150 160,174 102,150" fill="#7ed321" />
        <polygon points="160,140 196,155 160,170 124,155" fill="url(#rcf-tile-top)" stroke="#ecfccb" strokeWidth="2.4" strokeLinejoin="round" />
        <polygon points="160,154 176,161 160,168 144,161" fill="#0b1220" opacity=".18" />
      </g>
      <Mascot x={232} y={154} scale={0.72} />
      <g stroke="#a3ea2a" strokeWidth="2" strokeLinecap="round" opacity=".75">
        <path d="M68 72v12M62 78h12" />
        <path d="M250 60v12M244 66h12" />
        <path d="M286 112v8M282 116h8" />
      </g>
      <path d="M122 80c4-8 12-10 18-6" stroke="#a3ea2a" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".6" />
    </svg>
  );
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <div className="rcf-stat">
      <span className={`rcf-stat-ico${tone ? ` ${tone}` : ''}`} aria-hidden><Icon size={18} /></span>
      <div><small>{label}</small><strong>{value}</strong></div>
    </div>
  );
}

function ReviewRow({ r, pct, state, onClose }) {
  const done = state === 'completed';
  const dim = state === 'locked';
  const chip = STATE_LABEL[state];
  const p = done ? 100 : Math.max(0, Math.min(100, pct || 0));
  return (
    <li>
      <div className="dash-lrow rcf-rrow">
        <Link to={`/rooms/${r.slug}`} className="dash-lrow-main" onClick={onClose}>
          <span className={`dash-ring${done ? ' done' : ''}${dim ? ' locked' : ''}`} style={{ '--p': p }} aria-hidden>
            <Thumb src={r.cover_url} seed={r.slug} />
            {done && <span className="dash-ring-mark"><Check size={22} aria-hidden /></span>}
            {dim && <span className="dash-ring-mark locked"><Lock size={20} aria-hidden /></span>}
          </span>
          <span className="dash-linfo">
            <b>{r.title}</b>
            {r.description && <small>{r.description}</small>}
            <span className="dash-lmeta">
              {chip && <span className={`dash-chip ${done ? 'ok' : state === 'locked' ? 'warn' : 'blue'}`}>{chip}</span>}
              {r.difficulty && <Bars level={r.difficulty} />}
              {r.est_minutes != null && <span><Clock size={13} aria-hidden /> {fmtMinutes(r.est_minutes)}</span>}
            </span>
          </span>
        </Link>
        <Link to={`/rooms/${r.slug}`} className="btn ghost sm rcf-debrief" onClick={onClose}>عرض الملخص</Link>
      </div>
    </li>
  );
}

export default function RoomCompleteFlow({ room, tasks = [], result, user, profile, onClose }) {
  const [step, setStep] = useState(0);
  const [cal, setCal] = useState(null);
  const [board, setBoard] = useState(undefined);
  const [pathData, setPathData] = useState(undefined);
  const [joins, setJoins] = useState(null);
  const [saved, setSaved] = useState(null);
  const [goal, setGoal] = useState(() => {
    try {
      const v = Number(localStorage.getItem(GOAL_KEY));
      if (GOALS.some((g) => g.days === v)) return v;
    } catch { /* ignore */ }
    return null;
  });
  const [reviewTab, setReviewTab] = useState('current');
  const [copied, setCopied] = useState(false);
  const boxRef = useRef(null);

  const name = profile?.username || profile?.full_name || user?.email?.split('@')[0] || 'بطل';
  const roomPts = Math.max(0, (tasks || []).reduce((s, t) => s + (Number(t.points) || 0), 0) + (Number(room?.completion_points) || 0));
  const level = Number(profile?.level) || 1;
  const league = leagueFor(level);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [calRes, lbRes, pathRes, joinsRes, savedRes] = await Promise.all([
        supabase.rpc('activity_calendar'),
        supabase.rpc('leaderboard', { p_period: 'weekly', p_limit: 50 }),
        room?.paths?.slug
          ? supabase.rpc('path_map', { p_slug: room.paths.slug })
          : Promise.resolve({ data: null, error: null }),
        supabase.from('room_joins').select(JOIN_COLS).order('joined_at', { ascending: false }),
        supabase.from('saved_rooms').select(SAVE_COLS).order('created_at', { ascending: false }),
      ]);
      if (!alive) return;
      setCal(calRes?.data || null);
      setBoard(lbRes?.data || null);
      setPathData(pathRes?.data || null);
      setJoins(Array.isArray(joinsRes?.data) ? joinsRes.data.filter((j) => j.rooms && j.rooms.published !== false) : []);
      setSaved(Array.isArray(savedRes?.data) ? savedRes.data.filter((x) => x.rooms && x.rooms.published !== false) : []);
    })();
    return () => { alive = false; };
  }, [room?.id, room?.paths?.slug]);

  useEffect(() => {
    if (goal != null || cal === null) return;
    const cur = cal?.streak?.cur || 0;
    setGoal(cur < 3 ? 3 : cur < 7 ? 7 : 30);
  }, [cal, goal]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    try { boxRef.current?.focus(); } catch { /* ignore */ }
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const streak = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) };
  const today = cal?.today || localToday();
  const dayMap = useMemo(() => new Map((cal?.days || []).map((d) => [d.day, d])), [cal]);
  const week = useMemo(() => weekStrip(today, dayMap), [today, dayMap]);
  const selGoal = GOALS.find((g) => g.days === goal) || GOALS[1];

  const pickGoal = (days) => {
    setGoal(days);
    try { localStorage.setItem(GOAL_KEY, String(days)); } catch { /* ignore */ }
  };

  const weeklyRows = useMemo(() => (Array.isArray(board?.rows) ? board.rows : []), [board]);
  const meRow = board?.me || null;
  const leagueRows = useMemo(() => {
    const myId = user?.id;
    const idx = weeklyRows.findIndex((r) => (myId && r.user_id === myId) || (meRow && r.rnk === meRow.rnk && r.username === meRow.username));
    if (idx >= 0) {
      const start = Math.max(0, Math.min(idx - 1, weeklyRows.length - 3));
      return weeklyRows.slice(start, start + 3);
    }
    const top = weeklyRows.slice(0, 3);
    if (meRow && !top.some((r) => r.rnk === meRow.rnk)) return [...top, meRow];
    return top;
  }, [weeklyRows, meRow, user?.id]);

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/rooms/${room?.slug || ''}` : '';
  const shareText = `أكملت غرفة «${room?.title || ''}» في AgriQuest! 🎉`;
  const linkedinHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;

  async function moreShare() {
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: room?.title || 'AgriQuest', text: shareText, url: shareUrl });
        return;
      }
    } catch { /* user cancelled */ return; }
    try { await navigator.clipboard?.writeText(shareUrl); } catch { /* ignore */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  // ---- step 5 data: My Learning review ----
  const pathRooms = useMemo(() => (Array.isArray(pathData?.rooms) ? pathData.rooms : []), [pathData]);
  const pathMeta = pathData?.path || null;
  const doneInPath = pathRooms.filter((r) => r.state === 'completed').length;
  const pathPct = pathRooms.length ? Math.round((doneInPath / pathRooms.length) * 100) : 0;
  const pathById = useMemo(() => new Map(pathRooms.map((r) => [r.id, r])), [pathRooms]);

  const completedFallback = useMemo(() => {
    const list = (joins || []).filter((j) => j.completed_at).map((j) => ({
      ...j.rooms, state: 'completed', done_count: 1, task_count: 1,
    }));
    if (room && !list.some((r) => r.id === room.id)) {
      list.unshift({
        id: room.id, slug: room.slug, title: room.title, description: room.description,
        cover_url: room.cover_url, difficulty: room.difficulty, est_minutes: room.est_minutes,
        state: 'completed', done_count: 1, task_count: 1,
      });
    }
    return list;
  }, [joins, room]);

  const recentRooms = useMemo(() => {
    const list = (joins || []).map((j) => {
      const pr = pathById.get(j.rooms.id);
      return {
        ...j.rooms,
        state: j.completed_at || pr?.state === 'completed' ? 'completed' : 'in_progress',
        pct: j.completed_at ? 100 : (pr?.task_count ? Math.round((pr.done_count / pr.task_count) * 100) : 0),
      };
    });
    if (room && !list.some((r) => r.id === room.id)) {
      list.unshift({
        id: room.id, slug: room.slug, title: room.title, description: room.description,
        cover_url: room.cover_url, difficulty: room.difficulty, est_minutes: room.est_minutes,
        state: 'completed', pct: 100,
      });
    }
    return list;
  }, [joins, pathById, room]);

  const savedRooms = useMemo(() => (saved || []).map((x) => {
    const pr = pathById.get(x.rooms.id);
    return {
      ...x.rooms,
      state: pr?.state || (x.rooms.id === room?.id ? 'completed' : 'available'),
      pct: pr?.task_count ? Math.round((pr.done_count / pr.task_count) * 100) : (x.rooms.id === room?.id ? 100 : 0),
    };
  }), [saved, pathById, room?.id]);

  const reviews = (() => {
    if (reviewTab === 'current') {
      if (pathRooms.length) return pathRooms.map((r) => ({
        ...r, state: r.state, pct: r.task_count ? Math.round((r.done_count / r.task_count) * 100) : 0,
      }));
      return completedFallback.map((r) => ({ ...r, pct: 100 }));
    }
    if (reviewTab === 'recent') return recentRooms;
    return savedRooms;
  })();

  const last = STEPS.length - 1;
  const next = () => setStep((s) => Math.min(last, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));

  return (
    <div className="rcf-overlay" role="dialog" aria-modal="true" aria-labelledby="rcf-title">
      <div className="rcf-shell" ref={boxRef} tabIndex={-1}>
        <header className="rcf-top">
          <ol className="rcf-steps" aria-label="خطوات إكمال الغرفة">
            {STEPS.map((s, i) => (
              <li key={s.key} className={`${i === step ? 'on' : ''}${i < step ? 'past' : ''}`} aria-current={i === step ? 'step' : undefined}>
                <span className="rcf-step-n">{i < step ? <Check size={13} aria-hidden /> : i + 1}</span>
                <span className="rcf-step-l">{s.label}</span>
              </li>
            ))}
          </ol>
          <button type="button" className="rcf-close" aria-label="إغلاق" onClick={onClose}><X size={22} aria-hidden /></button>
        </header>

        <main className="rcf-stage">
          {step === 0 && (
            <section className="rcf-center rcf-done-step">
              <div className="rcf-art-wrap"><TilesArt /></div>
              <h2 id="rcf-title" className="rcf-title">أحسنت يا <bdi>{name}</bdi>! أكملت الغرفة!</h2>
              <p className="rcf-sub">مهاراتك ترتفع بسرعة — واصل التقدم نحو الغرفة التالية.</p>
              {result?.badges?.length > 0 && (
                <p className="rcf-badges">
                  <Sparkles size={15} aria-hidden /> شارات جديدة: {result.badges.map((b) => b.name).join('، ')}
                </p>
              )}
              <div className="rcf-stats">
                <Stat icon={ListChecks} label="المهام المنجزة" value={tasks.length} />
                <Stat icon={Zap} label="النقاط المكتسبة" value={roomPts} tone="lime" />
                <Stat icon={Flame} label="سلسلة الأيام" value={streak.cur} tone="flame" />
              </div>
              <div className="rcf-actions">
                <button type="button" className="btn rcf-main-btn" onClick={next}>متابعة <ArrowLeft size={17} aria-hidden /></button>
              </div>
              <p className="rcf-hint">راجع تقدمك خطوة بخطوة: سلسلتك، دوريك، ومشاركة إنجازك.</p>
            </section>
          )}

          {step === 1 && (
            <section className="rcf-center">
              <div className="rcf-art-wrap rcf-art-streak"><StreakArt /></div>
              <h2 id="rcf-title" className="rcf-title">{streak.cur > 0 ? `${daysAr(streak.cur)} متتالية، واصل!` : 'ابدأ سلسلتك اليوم!'}</h2>
              <p className="rcf-sub">الأشخاص الملتزمون بسلسلة يومية يضاعفون فرص إتمام أهدافهم.</p>
              <ul className="rcf-week" aria-label="أيام الأسبوع الحالي">
                {week.map((d) => (
                  <li key={d.iso} className={`${d.active ? 'on' : ''}${d.current ? ' today' : ''}${d.future ? ' future' : ''}`}>
                    <small>{d.label}</small>
                    <span aria-label={`${d.label}: ${d.active ? 'نشط' : 'غير نشط'}`}>{d.active ? <Check size={16} strokeWidth={3} aria-hidden /> : null}</span>
                  </li>
                ))}
              </ul>
              <div className="rcf-goals" role="radiogroup" aria-label="اختر هدف السلسلة">
                <p>كم يومًا تستطيع المحافظة على مهاراتك؟</p>
                {GOALS.map((g) => {
                  const on = goal === g.days;
                  return (
                    <button key={g.days} type="button" role="radio" aria-checked={on} className={`rcf-goal${on ? ' on' : ''}`} onClick={() => pickGoal(g.days)}>
                      <b>{daysAr(g.days)}</b>
                      <span>{g.label}</span>
                      <i aria-hidden>{on ? <Check size={15} strokeWidth={3} /> : null}</i>
                    </button>
                  );
                })}
              </div>
              <p className="rcf-goal-note">هدفك الحالي: <bdi>{daysAr(selGoal.days)}</bdi> — <bdi>{streak.cur}</bdi> من <bdi>{selGoal.days}</bdi> {streak.cur >= selGoal.days ? 'أنجزته!' : 'واصل يومًا بعد يوم.'}</p>
              <div className="rcf-actions">
                <button type="button" className="btn ghost" onClick={back}><ArrowRight size={16} aria-hidden /> رجوع</button>
                <button type="button" className="btn rcf-main-btn" onClick={next}>متابعة <ArrowLeft size={17} aria-hidden /></button>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="rcf-center">
              <div className="rcf-art-wrap rcf-art-league"><LeagueArt color={league.color} /></div>
              <h2 id="rcf-title" className="rcf-title">تهانينا، أنت في الدوري <span style={{ color: league.color }}>{league.name}</span>!</h2>
              <p className="rcf-sub">الدوري مكان يتنافس فيه المتعلمون ويصعدون إلى القمة.</p>
              <div className="rcf-board" aria-label="ترتيب الدوري الأسبوعي">
                {board === undefined ? <p className="rcf-board-loading">جار تحميل الترتيب…</p>
                  : leagueRows.length === 0 ? <p className="rcf-board-loading">لم تتضح معالم الدوري بعد — أكمل غرفًا أكثر لتصعد في الترتيب.</p>
                    : leagueRows.map((r) => {
                      const mine = (user?.id && r.user_id === user.id) || (meRow && r.rnk === meRow.rnk && r.username === meRow.username);
                      return (
                        <div key={`${r.rnk}:${r.username || 'me'}`} className={`rcf-lrow${mine ? ' me' : ''}`}>
                          <span className="rcf-lrank">{r.rnk}</span>
                          <span className="rcf-lava" aria-hidden>
                            {r.avatar_url ? <img src={r.avatar_url} alt="" /> : (r.username || '?')[0].toUpperCase()}
                          </span>
                          <span className="rcf-lname"><bdi>{r.username || name}</bdi>{mine && <small>كل غرفة ترفعك في الترتيب!</small>}</span>
                          <span className="rcf-lpts"><bdi>{r.pts ?? 0}</bdi> نقطة</span>
                        </div>
                      );
                    })}
              </div>
              {meRow && <p className="rcf-goal-note">مركزك هذا الأسبوع: <bdi>#{meRow.rnk}</bdi> بـ <bdi>{meRow.pts}</bdi> نقطة.</p>}
              <div className="rcf-actions">
                <button type="button" className="btn ghost" onClick={back}><ArrowRight size={16} aria-hidden /> رجوع</button>
                <button type="button" className="btn rcf-main-btn" onClick={next}>متابعة <ArrowLeft size={17} aria-hidden /></button>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="rcf-center">
              <div className="rcf-art-wrap rcf-art-share"><ShareArt /></div>
              <span className="rcf-room-chip"><Check size={14} aria-hidden /> {room?.title}</span>
              <h2 id="rcf-title" className="rcf-title">شارك تقدمك وتميّز في مجتمع AgriQuest!</h2>
              <p className="rcf-sub">أبرز إنجازك وشارك زملاءك ما تعلمته — كل غرفة تقربك من الاحتراف.</p>
              <div className="rcf-share-row">
                <a className="rcf-share-btn li" href={linkedinHref} target="_blank" rel="noopener noreferrer"><Linkedin size={18} aria-hidden /> LinkedIn</a>
                <a className="rcf-share-btn wa" href={whatsappHref} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden /> WhatsApp</a>
                <button type="button" className="rcf-share-btn more" onClick={moreShare}>
                  {copied ? <><Check size={17} aria-hidden /> تم نسخ الرابط</> : <><Share2 size={17} aria-hidden /> المزيد من الخيارات</>}
                </button>
              </div>
              {copied && <p className="rcf-copied" role="status">تم نسخ رابط الغرفة — شاركه مع من تحب.</p>}
              <div className="rcf-actions spread">
                <button type="button" className="link rcf-skip" onClick={next}>تخطَّ، أحب الاحتفال بهدوء</button>
                <div className="rcf-actions">
                  <button type="button" className="btn ghost" onClick={back}><ArrowRight size={16} aria-hidden /> رجوع</button>
                  <button type="button" className="btn rcf-main-btn" onClick={next}>متابعة <ArrowLeft size={17} aria-hidden /></button>
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="rcf-review">
              <div className="dash-lhead rcf-review-head">
                <h2 id="rcf-title">تعلّمي</h2>
                <div className="dash-tabs" role="tablist" aria-label="أقسام التعلم">
                  <button type="button" role="tab" aria-selected={reviewTab === 'current'} onClick={() => setReviewTab('current')}><BookOpen size={17} aria-hidden /> الحالي</button>
                  <button type="button" role="tab" aria-selected={reviewTab === 'recent'} onClick={() => setReviewTab('recent')}><History size={17} aria-hidden /> الأخير</button>
                  <button type="button" role="tab" aria-selected={reviewTab === 'saved'} onClick={() => setReviewTab('saved')}><Bookmark size={17} aria-hidden /> المحفوظ</button>
                </div>
              </div>

              {reviewTab === 'current' && pathMeta && pathRooms.length > 0 && (
                <div className="dash-pathhead">
                  <h3>{levelName(pathMeta.name)}</h3>
                  <div className="dash-pathbar" role="progressbar" aria-valuenow={pathPct} aria-valuemin="0" aria-valuemax="100" aria-label="تقدمك في المسار"><i style={{ width: `${pathPct}%` }} /></div>
                  <span className="dash-pct"><bdi>{pathPct}%</bdi></span>
                  <span className="dash-pathmeta"><bdi>{doneInPath}/{pathRooms.length}</bdi> غرفة</span>
                </div>
              )}
              {reviewTab === 'current' && !pathMeta && (
                <p className="rcf-review-sub"><CheckCircle2 size={16} aria-hidden /> أحسنت! هذه الغرف التي أكملتها. تابع رحلتك من لوحة التعلم.</p>
              )}

              {(reviewTab === 'current' || reviewTab === 'recent') && joins === null && !(reviewTab === 'current' && pathRooms.length > 0)
                ? <p className="rcf-board-loading">جار تحميل تقدمك…</p>
                : reviewTab === 'saved' && saved === null
                  ? <p className="rcf-board-loading">جار تحميل المحفوظات…</p>
                  : reviews.length === 0
                    ? <p className="rcf-empty">{reviewTab === 'saved' ? 'لم تحفظ أي غرفة بعد. اضغط «حفظ الغرفة» داخل أي غرفة لتجدها هنا.' : reviewTab === 'recent' ? 'لم تنضم إلى أي غرفة بعد.' : 'لا توجد غرف مكتملة بعد.'}</p>
                    : <ul className="dash-list rcf-review-list">{reviews.map((r) => (
                      <ReviewRow key={r.id} r={r} pct={r.pct} state={r.state} onClose={onClose} />
                    ))}</ul>}

              <div className="rcf-review-foot">
                <button type="button" className="btn ghost" onClick={onClose}>العودة إلى الغرفة</button>
                <div className="rcf-actions">
                  {pathMeta?.slug && <Link className="btn ghost" to={`/paths/${pathMeta.slug}`} onClick={onClose}>عرض المسار</Link>}
                  <Link className="btn rcf-main-btn" to="/dashboard" onClick={onClose}>لوحة التعلم <ArrowLeft size={17} aria-hidden /></Link>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
