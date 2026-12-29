import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, Linkedin, ListChecks, MessageCircle, Share2, Sparkles, X, Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import '../room-complete.css';

const STEPS = [
  { key: 'done', label: 'اكتمال الغرفة' },
  { key: 'share', label: 'المشاركة' },
];
const FEEDBACK_FIELDS = [
  { key: 'liked', label: 'ما الذي أعجبك في الغرفة؟', placeholder: 'اكتب إجابتك هنا...' },
  { key: 'disliked', label: 'ما الذي لم يعجبك في الغرفة؟', placeholder: 'اكتب إجابتك هنا...' },
  { key: 'suggestions', label: 'أرسل اقتراحاتك وأفكارك وتعليقاتك!', placeholder: 'اكتب إجابتك هنا...' },
];
const EMPTY_FEEDBACK = { liked: '', disliked: '', suggestions: '' };

function Sprout({ x = 0, y = 0, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="rcf-sprout">
        <path d="M0 0c0-24 2-42 6-60" stroke="#a3ea2a" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M4 -38c-18-4-30-16-32-34 18 0 32 10 36 28z" fill="#7ed321" />
        <path d="M7 -50c16-6 26-18 28-38-18 2-30 14-32 32z" fill="#a3ea2a" />
        <path d="M6 -60c-2-12 2-22 10-30 4 10 2 22-6 32z" fill="#c8f560" />
      </g>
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
        <radialGradient id="rcf-tile-glow" cx=".62" cy=".62" r=".55">
          <stop offset="0" stopColor="#a3ea2a" stopOpacity=".38" />
          <stop offset=".55" stopColor="#4f8cff" stopOpacity=".13" />
          <stop offset="1" stopColor="#4f8cff" stopOpacity="0" />
        </radialGradient>
        <filter id="rcf-tile-sh" x="-40%" y="-40%" width="180%" height="200%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000" floodOpacity=".45" />
        </filter>
      </defs>
      <ellipse cx="300" cy="205" rx="200" ry="112" fill="url(#rcf-tile-glow)" />
      {tiles.map(([x, y, top, side, hi]) => (
        <g key={`${x}:${y}`} filter="url(#rcf-tile-sh)">
          <polygon points={`${x - w},${y} ${x},${y + h} ${x},${y + h + t} ${x - w},${y + t}`} fill={side} />
          <polygon points={`${x + w},${y} ${x},${y + h} ${x},${y + h + t} ${x + w},${y + t}`} fill={top} opacity=".82" />
          <polygon points={`${x},${y - h} ${x + w},${y} ${x},${y + h} ${x - w},${y}`} fill={top} />
          {hi && <polygon points={`${x - w + 5},${y} ${x},${y + h - 5} ${x + w - 5},${y} ${x},${y - h + 5}`} fill="none" stroke="#a3ea2a" strokeWidth="2.4" strokeLinejoin="round" />}
        </g>
      ))}
      <ellipse className="rcf-pulse" cx="274" cy="166" rx="42" ry="18" fill="none" stroke="#a3ea2a" strokeWidth="2" />
      <Sprout x={274} y={170} scale={1.08} />
      <g className="rcf-spark s1" stroke="#a3ea2a" strokeWidth="2" strokeLinecap="round">
        <path d="M430 42v14M423 49h14" />
      </g>
      <g className="rcf-spark s2" stroke="#a3ea2a" strokeWidth="1.8" strokeLinecap="round">
        <path d="M352 76v10M347 81h10" />
      </g>
      <g className="rcf-spark s3" fill="#a3ea2a">
        <circle cx="196" cy="64" r="3" />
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
      <Sprout x={160} y={158} scale={0.92} />
      <g className="rcf-spark s1" stroke="#a3ea2a" strokeWidth="2" strokeLinecap="round">
        <path d="M68 72v12M62 78h12" />
      </g>
      <g className="rcf-spark s2" stroke="#a3ea2a" strokeWidth="2" strokeLinecap="round">
        <path d="M250 60v12M244 66h12" />
      </g>
      <g className="rcf-spark s3" stroke="#a3ea2a" strokeWidth="2" strokeLinecap="round">
        <path d="M286 112v8M282 116h8" />
      </g>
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

function migMissing(m) { return /could not find the function|does not exist|schema cache/i.test(m || ''); }

export default function RoomCompleteFlow({ room, tasks = [], result, user, profile, onClose }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState(EMPTY_FEEDBACK);
  const [fbBusy, setFbBusy] = useState(false);
  const [fbErr, setFbErr] = useState('');
  const boxRef = useRef(null);

  const name = profile?.username || profile?.full_name || user?.email?.split('@')[0] || 'بطل';
  const roomPts = Math.max(0, (tasks || []).reduce((s, t) => s + (Number(t.points) || 0), 0) + (Number(room?.completion_points) || 0));
  const hasFeedback = FEEDBACK_FIELDS.some((f) => feedback[f.key].trim().length > 0);

  function finish() {
    onClose?.();
    navigate('/dashboard');
  }

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key !== 'Escape' || fbBusy) return;
      if (step === 2) finish();
      else onClose?.();
    };
    document.addEventListener('keydown', onKey);
    try { boxRef.current?.focus(); } catch { /* ignore */ }
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, step, fbBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/rooms/${room?.slug || ''}` : '';
  const shareText = `أكملت غرفة «${room?.title || ''}» في QestoLabX! 🎉`;
  const linkedinHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;

  async function moreShare() {
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: room?.title || 'QestoLabX', text: shareText, url: shareUrl });
        return;
      }
    } catch { /* user cancelled */ return; }
    try { await navigator.clipboard?.writeText(shareUrl); } catch { /* ignore */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  async function sendFeedback(e) {
    e.preventDefault();
    if (!hasFeedback || fbBusy) return;
    setFbBusy(true); setFbErr('');
    const { error } = await supabase.rpc('submit_room_feedback', {
      p_room: room?.id,
      p_liked: feedback.liked.trim(),
      p_disliked: feedback.disliked.trim(),
      p_suggestions: feedback.suggestions.trim(),
    });
    setFbBusy(false);
    if (error) {
      setFbErr(migMissing(error.message)
        ? 'ميزة الملاحظات غير مفعّلة بعد. نفّذ ملف 080_room_feedback.sql في Supabase أولًا.'
        : 'تعذر إرسال الملاحظات، حاول مرة أخرى.');
      return;
    }
    finish();
  }

  const next = () => setStep((s) => Math.min(2, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));

  return (
    <div className="rcf-overlay" role="dialog" aria-modal="true" aria-labelledby="rcf-title">
      <div className="rcf-shell" ref={boxRef} tabIndex={-1}>
        {step < 2 && (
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
        )}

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
                <Stat icon={Zap} label="نقاط الغرفة" value={roomPts} tone="lime" />
              </div>
              <div className="rcf-actions">
                <button type="button" className="btn rcf-main-btn" onClick={next}>متابعة <ArrowLeft size={17} aria-hidden /></button>
              </div>
              <p className="rcf-hint">شارك إنجازك مع زملائك، ثم تابع تقدمك من لوحة التعلم.</p>
            </section>
          )}

          {step === 1 && (
            <section className="rcf-center">
              <div className="rcf-art-wrap rcf-art-share"><ShareArt /></div>
              <span className="rcf-room-chip"><Check size={14} aria-hidden /> {room?.title}</span>
              <h2 id="rcf-title" className="rcf-title">شارك تقدمك وتميّز في مجتمع QestoLabX!</h2>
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
                <button type="button" className="link rcf-skip" onClick={finish}>تخطَّ، أحب الاحتفال بهدوء</button>
                <div className="rcf-actions">
                  <button type="button" className="btn ghost" onClick={back}><ArrowRight size={16} aria-hidden /> رجوع</button>
                  <button type="button" className="btn rcf-main-btn" onClick={next}>متابعة <ArrowLeft size={17} aria-hidden /></button>
                </div>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="rcf-fb-wrap">
              <form className="rcf-fb-card" aria-labelledby="rcf-title" onSubmit={sendFeedback}>
                <button type="button" className="rcf-fb-x" aria-label="إغلاق" disabled={fbBusy} onClick={finish}><X size={22} aria-hidden /></button>
                <h2 id="rcf-title" className="rcf-fb-title">شاركنا رأيك!</h2>
                {FEEDBACK_FIELDS.map((f) => (
                  <label key={f.key} className="rcf-fb-field">
                    <span>{f.label}</span>
                    <input
                      type="text"
                      value={feedback[f.key]}
                      placeholder={f.placeholder}
                      disabled={fbBusy}
                      onChange={(e) => setFeedback((cur) => ({ ...cur, [f.key]: e.target.value }))}
                    />
                  </label>
                ))}
                {fbErr && <p className="rcf-fb-err" role="alert"><AlertCircle size={16} aria-hidden /> {fbErr}</p>}
                <div className="rcf-fb-actions">
                  <button type="button" className="btn ghost" disabled={fbBusy} onClick={finish}>إلغاء</button>
                  <button type="submit" className="btn rcf-fb-send" disabled={!hasFeedback || fbBusy}>
                    {fbBusy ? 'جارٍ الإرسال…' : 'إرسال الملاحظات'}
                  </button>
                </div>
              </form>
              <button type="button" className="link rcf-skip rcf-fb-skip" disabled={fbBusy} onClick={finish}>تخطَّ، أحب الاحتفال بهدوء</button>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
