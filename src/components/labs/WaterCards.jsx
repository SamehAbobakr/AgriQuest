import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowLeft, CloudRain, Container, Heart, Play, RotateCcw, Trophy, Waves } from 'lucide-react';
import { supabase } from '../../lib/supabase';

// «مدير مياه المزرعة» — لعبة بطاقات بتوقيت: كل جولة موقف أو وصف لمصدر مياه، واختر البطاقة المناسبة قبل انتهاء الوقت.
// التحقق من كل جولة يتم في قاعدة البيانات (submit_lab مع check) فلا تصل مفاتيح الإجابة للمتصفح.
// الحالة كلها داخل val (تُحفظ أثناء التنقل بين المهام): phase = intro | play | over | won.
const ICONS = { surface: Waves, ground: ArrowDownToLine, rain: CloudRain, stored: Container };

const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

export default function WaterCards({ cfg, val, set, taskId }) {
  const secs = cfg.seconds || 20; const maxLives = cfg.lives || 3;
  const rounds = cfg.rounds || []; const sources = cfg.sources || [];
  const phase = val.phase || 'intro'; const i = val.round || 0;
  const lives = val.lives ?? maxLives; const reveal = val.reveal || null;
  const [left, setLeft] = useState(secs); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const valRef = useRef(val); valRef.current = val;
  const pickRef = useRef(null);

  async function choose(pick) {
    const cur = valRef.current; const idx = cur.round || 0; const r = rounds[idx];
    if (!r || cur.reveal || busy || !taskId) return;
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('submit_lab', { p_task: taskId, p_response: { check: { round: r.id, pick } } });
    setBusy(false);
    if (error || !data || typeof data.round_ok !== 'boolean') { setErr('تعذر التحقق من الجولة، اختر مرة أخرى.'); return; }
    const lv = cur.lives ?? maxLives;
    set({ ...cur, firsts: { ...(cur.firsts || {}), [r.id]: pick }, lives: data.round_ok ? lv : lv - 1,
      reveal: { pick, answer: data.answer, why: data.explanation, ok: data.round_ok } });
  }
  pickRef.current = choose;

  // عدّاد كل جولة: ينتهي الوقت = إجابة خاطئة
  useEffect(() => {
    if (phase !== 'play' || reveal) return undefined;
    const end = Date.now() + secs * 1000; setLeft(secs);
    const id = setInterval(() => {
      const l = Math.max(0, Math.ceil((end - Date.now()) / 1000)); setLeft(l);
      if (l <= 0) { clearInterval(id); pickRef.current?.('none'); }
    }, 250);
    return () => clearInterval(id);
  }, [phase, i, !!reveal, secs]); // eslint-disable-line react-hooks/exhaustive-deps

  // اختيار البطاقات بالأرقام 1-4
  useEffect(() => {
    if (phase !== 'play' || reveal) return undefined;
    const f = (e) => { const n = Number(e.key); if (n >= 1 && n <= sources.length && !e.target.closest?.('input,textarea,select')) { const r = rounds[valRef.current.round || 0]; const order = ordered(r); pickRef.current?.(order[n - 1].id); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [phase, i, !!reveal]); // eslint-disable-line react-hooks/exhaustive-deps

  const ordered = (r) => (r ? [...sources].sort((a, b) => hash(a.id + r.id) - hash(b.id + r.id)) : sources);
  const start = () => { setErr(''); set({ ...val, phase: 'play', round: 0, lives: maxLives, firsts: {}, reveal: null }); };
  const next = () => {
    if (lives <= 0) set({ ...val, phase: 'over', reveal: null });
    else if (i + 1 >= rounds.length) set({ ...val, phase: 'won', reveal: null });
    else set({ ...val, round: i + 1, reveal: null });
  };
  const hearts = (<span className="wc-hearts" role="img" aria-label={`القلوب المتبقية: ${Math.max(0, lives)} من ${maxLives}`}>
    {Array.from({ length: maxLives }, (_, k) => <Heart key={k} size={18} aria-hidden className={k < lives ? 'on' : ''} />)}</span>);

  if (phase === 'intro') return (<div className="wc wc-center">
    <h4 className="wc-title">مدير مياه المزرعة</h4>
    <p className="wc-lead">{rounds.length} جولات · {secs} ثانية لكل جولة · {maxLives} قلوب</p>
    <div className="wc-legend" aria-label="مصادر المياه">{sources.map((s) => { const I = ICONS[s.id] || Waves; return <span key={s.id}><I size={16} aria-hidden /> {s.name}</span>; })}</div>
    <p className="wc-small">اختر بطاقة المصدر المناسب للموقف قبل أن ينتهي الوقت. يمكنك أيضًا الضغط على الأرقام 1 إلى {sources.length} من الكيبورد.</p>
    <button type="button" className="btn" onClick={start}><Play size={16} aria-hidden /> ابدأ التحدي</button>
  </div>);

  if (phase === 'over') return (<div className="wc wc-center">
    <h4 className="wc-title bad">انتهت القلوب!</h4>
    <p className="wc-lead">لا بأس، راجع مصادر المياه الأربعة وحاول مرة أخرى.</p>
    <button type="button" className="btn" onClick={start}><RotateCcw size={16} aria-hidden /> إعادة التحدي</button>
  </div>);

  if (phase === 'won') return (<div className="wc wc-center">
    <Trophy size={40} aria-hidden className="wc-trophy" />
    <h4 className="wc-title">أحسنت يا مدير المزرعة!</h4>
    <p className="wc-lead">أنهيت كل الجولات ومعك {Math.max(0, lives)} من {maxLives} قلوب.</p>
    <div className="wc-hearts-row">{hearts}</div>
    <p className="wc-small">{val._done ? 'تم حل التحدي. اكتب العلم في خانة الإجابة بالمهمة.' : 'اضغط «تحقق من الإجابة» بالأسفل لتحصل على العلم.'}</p>
  </div>);

  const r = rounds[i]; const cards = ordered(r);
  const pct = Math.round((left / secs) * 100);
  return (<div className="wc">
    <div className="wc-top">
      <span className="wc-time">الوقت: <b className={left <= 5 && !reveal ? 'low' : ''}>{reveal ? '—' : `${left}s`}</b></span>
      {hearts}
      <span className="wc-q">الجولة <b>{i + 1}/{rounds.length}</b></span>
    </div>
    <div className="wc-bar" aria-hidden><i className={left <= 5 && !reveal ? 'low' : ''} style={{ width: reveal ? '0%' : `${pct}%` }} /></div>
    <p className="wc-tag">{r.tag}</p>
    <h4 className="wc-question">{r.text}</h4>
    <div className="wc-cards" role="group" aria-label="بطاقات مصادر المياه">
      {cards.map((c, n) => {
        const I = ICONS[c.id] || Waves;
        const state = !reveal ? '' : c.id === reveal.answer ? 'right' : c.id === reveal.pick ? 'wrong' : 'dim';
        return (<button type="button" key={c.id} className={`wc-card ${state}`} disabled={!!reveal || busy} onClick={() => choose(c.id)} aria-label={`${n + 1}: ${c.name}`}>
          <span className="wc-corner tl"><I size={26} aria-hidden /></span>
          <span className="wc-name">{c.name}</span>
          <span className="wc-n" aria-hidden>{n + 1}</span>
          <span className="wc-corner br"><I size={26} aria-hidden /></span>
        </button>);
      })}
    </div>
    {err && <p className="err" role="alert">{err}</p>}
    {reveal && (<div className={`wc-reveal ${reveal.ok ? 'ok' : 'no'}`} role="status">
      <strong>{reveal.ok ? 'إجابة صحيحة!' : reveal.pick === 'none' ? 'انتهى الوقت! خسرت قلبًا.' : 'إجابة خاطئة، خسرت قلبًا.'}</strong>
      {reveal.why && <p>{reveal.why}</p>}
      <button type="button" className="btn" onClick={next}>{lives <= 0 || i + 1 >= rounds.length ? 'النتيجة' : 'الجولة التالية'} <ArrowLeft size={16} aria-hidden /></button>
    </div>)}
  </div>);
}
