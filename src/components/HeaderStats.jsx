import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Award, Check, Flame, Gem, HelpCircle, X,
} from 'lucide-react';
import { supabase, fmtMinutes } from '../lib/supabase';
import { getLevels, getRoadmapPaths, getRoomsCatalog } from '../lib/queries';
import { useAuth } from '../context/AuthContext';
import { rankName, hexOf } from '../lib/ranks';
import {
  CAP_DIMS, CAP_HINTS, computeCapability, diffTrends, readCapSnapshot, writeCapSnapshot,
} from '../lib/capability';
import { Thumb } from './ui';
import PageLoader from './PageLoader';

const WD = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

// The current week, Saturday → Friday (Arabic week), marked with the days the learner was active.
function weekOf(cal) {
  if (!cal?.today) return [];
  const t = new Date(`${cal.today}T00:00:00Z`);
  const start = new Date(t);
  start.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 1) % 7));
  const active = new Set((cal.days || []).filter((d) => (d.actions || 0) > 0).map((d) => d.day));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    const future = key > cal.today;
    return {
      key,
      label: WD[d.getUTCDay()],
      on: !future && active.has(key),
      today: key === cal.today,
      future,
    };
  });
}

const streakDaysLabel = (n) => (n === 1 ? 'يوم متتالٍ' : n === 2 ? 'يومان متتاليان' : n >= 3 && n <= 10 ? 'أيام متتالية' : 'يومًا متتاليًا');

// Semicircle gauge geometry: starts at the right end (0) and sweeps counter-clockwise over the top to 100.
function gaugePoint(score) {
  const f = Math.max(0, Math.min(1, (Number(score) || 0) / 100));
  const cx = 110; const cy = 104; const r = 86;
  const theta = Math.PI * f;
  const x = cx + r * Math.cos(theta);
  const y = cy - r * Math.sin(theta);
  const track = `M ${cx + r} ${cy} A ${r} ${r} 0 0 0 ${cx - r} ${cy}`;
  const progress = f <= 0.002 ? '' : `M ${cx + r} ${cy} A ${r} ${r} 0 0 0 ${x.toFixed(2)} ${y.toFixed(2)}`;
  return { track, progress, x, y };
}

const TREND_ICO = { up: ArrowUp, down: ArrowDown, flat: ArrowRight };

export default function HeaderStats() {
  const { user, profile } = useAuth();
  const uid = user?.id || null;
  const [open, setOpen] = useState(null); // null | 'level' | 'streak' | 'cap'
  const [cal, setCal] = useState(null);
  const [levels, setLevels] = useState([]);
  const [cap, setCap] = useState(null);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const down = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(null); };
    const key = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  useEffect(() => {
    if (!uid) { setLevels([]); return; }
    let alive = true;
    getLevels().then(({ data }) => { if (alive) setLevels(data || []); }).catch(() => {});
    return () => { alive = false; };
  }, [uid]);

  useEffect(() => {
    if (!uid) { setCal(null); setCap(null); return; }
    let alive = true;
    const safe = (p) => Promise.resolve(p).catch(() => null);
    Promise.all([
      safe(supabase.rpc('activity_calendar')),
      safe(supabase.from('room_joins').select('room_id,completed_at')),
      safe(getRoomsCatalog()),
      safe(getRoadmapPaths()),
    ]).then(([calRes, joinsRes, roomsRes, pathsRes]) => {
      if (!alive) return;
      const calData = calRes?.data || null;
      setCal(calData);
      const computed = computeCapability({
        cal: calData,
        joins: joinsRes?.data || [],
        rooms: roomsRes?.data || [],
        paths: pathsRes?.data || [],
      });
      const todayKey = calData?.today || new Date().toISOString().slice(0, 10);
      const prev = readCapSnapshot(uid);
      const trends = diffTrends(computed.dims, prev && prev.day !== todayKey ? prev.dims : null);
      if (!prev || prev.day !== todayKey) writeCapSnapshot(uid, { day: todayKey, dims: computed.dims, score: computed.score });
      setCap({ ...computed, trends });
    });
    return () => { alive = false; };
  }, [uid, profile?.xp, profile?.level]);

  const st = { cur: 0, best: 0, total: 0, ...(cal?.streak || {}) };
  const week = weekOf(cal);
  const weekDone = week.filter((d) => d.on).length;
  const weekPct = Math.round((weekDone / 7) * 100);

  const lvl = Number(profile?.level) || 1;
  const xp = Number(profile?.xp) || 0;
  const cur = levels.find((l) => l.level === lvl);
  const next = levels.find((l) => l.level === lvl + 1);
  const lvlName = rankName(lvl, cur?.name_ar || '');
  const xpPct = next && cur && next.min_xp > cur.min_xp
    ? Math.max(0, Math.min(100, Math.round(((xp - cur.min_xp) / (next.min_xp - cur.min_xp)) * 100)))
    : 100;
  const xpToNext = next ? Math.max(0, next.min_xp - xp) : 0;

  const toggle = (name) => setOpen((o) => (o === name ? null : name));
  const close = () => setOpen(null);

  const weak = cap ? (CAP_DIMS.find((d) => d.key === cap.weakKey) || CAP_DIMS[0]) : CAP_DIMS[0];
  const gauge = gaugePoint(cap?.score || 0);

  return (<div className="stats-menu" ref={box}>
    <button type="button" className="hstat hstat-lv" aria-haspopup="dialog" aria-expanded={open === 'level'} title={`مستواي: ${lvlName}`} onClick={() => toggle('level')}>
      <Award size={24} aria-hidden /><span>{lvlName}</span>
    </button>
    <button type="button" className="hstat hstat-cap" aria-haspopup="dialog" aria-expanded={open === 'cap'} title="مؤشر الكفاءة" aria-label={`مؤشر الكفاءة ${cap ? cap.score : '—'}`} onClick={() => toggle('cap')}>
      <Gem size={24} aria-hidden /><bdi>{cap ? cap.score : '—'}</bdi>
    </button>
    <button type="button" className="hstat hstat-streak" aria-haspopup="dialog" aria-expanded={open === 'streak'} title="سلسلة الأيام" aria-label={`سلسلة الأيام ${st.cur}`} onClick={() => toggle('streak')}>
      <Flame size={24} aria-hidden /><bdi>{st.cur}</bdi>
    </button>

    {open === 'level' && <div className="stats-pop lv-pop" role="dialog" aria-label="مستواي">
      <div className="lv-top">
        <span className="lv-now">المستوى <bdi>{lvl}</bdi> · <b>{lvlName}</b></span>
        <bdi className="lv-code">[{hexOf(lvl)}][{lvlName}]</bdi>
      </div>
      {next ? <>
        <p className="lv-pts"><bdi>{xp.toLocaleString('en-US')} / {next.min_xp.toLocaleString('en-US')}</bdi> نقطة <span>· متبقٍ <bdi>{xpToNext.toLocaleString('en-US')}</bdi> نقطة للمستوى التالي</span></p>
        <div className="lv-bar" role="img" aria-label={`التقدم للمستوى التالي ${xpPct}%`}><i style={{ width: `${xpPct}%` }} /></div>
      </> : <p className="lv-pts"><bdi>{xp.toLocaleString('en-US')}</bdi> نقطة{levels.length > 0 && cur ? ' · أعلى مستوى' : ''}</p>}
      <p className="lv-txt">تُكتسب المستويات بإكمال الغرف. تحصل على نقاط خبرة عن كل مهمة تنجزها.</p>
      {levels.length > 0 && <>
        <p className="lv-txt">يوجد <bdi>{levels.length}</bdi> مستوى يمكن الوصول إليه:</p>
        <ol className="lv-list" aria-label="كل المستويات" style={{ gridTemplateRows: `repeat(${Math.ceil(levels.length / 2)}, auto)` }}>
          {levels.map((l, i) => {
            const name = rankName(l.level, l.name_ar);
            const on = l.level === lvl;
            const colEnd = i === Math.ceil(levels.length / 2) - 1 || i === levels.length - 1;
            return (<li key={l.level} aria-current={on ? 'true' : undefined} className={`${on ? 'on' : ''} ${l.level > lvl ? 'locked' : ''} ${colEnd ? 'lv-col-end' : ''}`}>
              <span className="lv-rank"><bdi className="lv-g">{hexOf(l.level)}</bdi><span>{name}</span></span>
              <bdi className="lv-xp">≥ {Number(l.min_xp).toLocaleString('en-US')} نقطة</bdi>
            </li>);
          })}
        </ol>
      </>}
      {levels.length === 0 && <div className="lv-txt"><PageLoader compact text="جار تحميل المستويات…" /></div>}
    </div>}

    {open === 'streak' && <div className="stats-pop sp-pop" role="dialog" aria-label="سلسلة الأيام">
      <div className="sp-head">
        <h2>السلاسل</h2>
        <span className="sp-help" title="اليوم النشط هو يوم تنجز فيه مهمة جديدة لأول مرة." aria-hidden><HelpCircle size={18} /></span>
      </div>
      <div className="sp-ring" aria-hidden><Flame size={54} /></div>
      <div className="sp-count"><strong><bdi>{st.cur}</bdi></strong><span>{streakDaysLabel(st.cur)}</span></div>
      <ol className="sp-week" aria-label="أيام هذا الأسبوع">
        {week.map((d) => (<li key={d.key} className={`${d.on ? 'on' : ''} ${d.today ? 'today' : ''} ${d.future ? 'future' : ''} ${!d.on && !d.future && !d.today ? 'miss' : ''}`}>
          <span className="c" aria-label={d.on ? 'يوم نشط' : d.future ? 'لم يأت بعد' : d.today ? 'اليوم' : 'يوم غير نشط'}>
            {d.on ? <Check size={16} aria-hidden /> : d.today ? <i aria-hidden /> : !d.future ? <X size={13} aria-hidden /> : null}
          </span><small>{d.label}</small>
        </li>))}
      </ol>
      <div className="sp-stats" role="group" aria-label="إحصائيات السلسلة">
        <div><strong><bdi>{st.best}</bdi></strong><span>أطول سلسلة</span></div>
        <div><strong><bdi>{st.total}</bdi></strong><span>إجمالي أيام التعلم</span></div>
      </div>
      <div className="sp-prog">
        <div className="sp-prog-h"><span>التزامك هذا الأسبوع</span><b><bdi>{weekDone}</bdi> / 7 أيام</b></div>
        <div className="sp-bar" role="img" aria-label={`أيام النشاط هذا الأسبوع ${weekDone} من 7`}><i style={{ width: `${weekPct}%` }} /></div>
      </div>
      <p className="sp-note">{st.cur > 0 ? 'أنجز مهمة جديدة اليوم للحفاظ على سلسلتك.' : 'ابدأ سلسلتك بإنجاز مهمة جديدة اليوم.'}</p>
      <Link className="btn sp-cta" to="/dashboard" onClick={close}>عرض لوحتي</Link>
    </div>}

    {open === 'cap' && <div className="stats-pop cap-pop" role="dialog" aria-label="مؤشر الكفاءة">
      <div className="cap-head">
        <h2>مؤشر الكفاءة</h2>
        <span className="sp-help" title="مؤشر من 100 يقيس نموك عبر أربعة أبعاد: الاتساق والصلة والتنوع والعمق." aria-hidden><HelpCircle size={18} /></span>
      </div>
      {!cap ? <div className="cap-loading"><PageLoader compact text="جار حساب المؤشر…" /></div> : <>
        <div className="cap-gauge">
          <svg viewBox="0 0 220 124" role="img" aria-label={`مؤشر الكفاءة ${cap.score} من 100`}>
            <defs>
              <linearGradient id="capGrad" x1="1" y1="0" x2="0" y2="0">
                <stop offset="0" stopColor="#4c7a1c" /><stop offset=".55" stopColor="#8fd926" /><stop offset="1" stopColor="#bdf25a" />
              </linearGradient>
            </defs>
            <path d={gauge.track} className="cap-track" />
            {gauge.progress && <path d={gauge.progress} className="cap-fill" stroke="url(#capGrad)" />}
            <g transform={`translate(${gauge.x.toFixed(2)}, ${gauge.y.toFixed(2)})`}>
              <circle r="12" className="cap-mark" />
              <path d="M0 -5.5 L5.5 0 L0 5.5 L-5.5 0 Z" className="cap-gem" />
            </g>
          </svg>
          <div className="cap-val"><strong>{cap.score}</strong><span>من 100</span></div>
        </div>
        <div className="cap-dims" role="list" aria-label="أبعاد مؤشر الكفاءة">
          {CAP_DIMS.map(({ key, label }) => {
            const tr = cap.trends?.[key] || 'flat';
            const Ico = TREND_ICO[tr];
            return (<div key={key} role="listitem" className={`cap-dim ${tr}`}>
              <span className="cap-arrow" aria-hidden><Ico size={18} /></span>
              <span className="cap-dim-label">{label}</span>
              <b className="cap-dim-val"><bdi>{cap.dims[key]}</bdi></b>
            </div>);
          })}
        </div>
        <p className="cap-insight"><b>{weak.label}</b> {CAP_HINTS[cap.weakKey] || CAP_HINTS.consistency}</p>
        {cap.suggestion && <Link className="cap-sug" to={`/rooms/${cap.suggestion.room.slug}`} onClick={close}>
          <Thumb src={cap.suggestion.room.cover_url} seed={cap.suggestion.room.slug} className="cap-sug-thumb" sizes="48px" />
          <span className="cap-sug-txt">
            <strong>{cap.suggestion.room.title}</strong>
            <small>يرفع {weak.label}{cap.suggestion.room.est_minutes ? ` · ${fmtMinutes(cap.suggestion.room.est_minutes)}` : ''}</small>
          </span>
          <ArrowLeft size={18} aria-hidden className="cap-sug-go" />
        </Link>}
        {!cap.suggestion && <p className="cap-insight">أكملت كل الغرف المنشورة! استكشف مسارًا جديدًا لتوسيع مؤشرك.</p>}
        <details className="cap-how">
          <summary>كيف يُحسب؟</summary>
          <ul>
            <li><b>الاتساق:</b> 60% لأيام النشاط في آخر 30 يومًا (16 يومًا = الدرجة الكاملة) + 40% للسلسلة الحالية (10 أيام = الدرجة الكاملة).</li>
            <li><b>الصلة:</b> 60% نسبة إنجازاتك داخل مسارك الأساسي + 40% تقدّمك في هذا المسار.</li>
            <li><b>التنوع:</b> انتشارك عبر المسارات والتخصصات والمجالات التي أنجزت فيها غرفًا.</li>
            <li><b>العمق:</b> 50% نسبة إتمام الغرف التي انضممت إليها + 50% عدد الغرف المكتملة (12 غرفة = الدرجة الكاملة).</li>
          </ul>
        </details>
      </>}
    </div>}
  </div>);
}
