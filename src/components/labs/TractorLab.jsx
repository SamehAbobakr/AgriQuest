import { useRef, useState } from 'react';
import ResponsiveImage from '../ResponsiveImage';

// «رحلة القوة داخل الجرار»: جولة استكشافية بصور حقيقية + ترتيب مسار القوة + سؤال العلم + سؤال نظري بعد الحروف.
const TRACTORS = [
  { id: 'small', name: 'جرار صغير', img: '/labs/tractor-small.jpg',
    alt: 'صورة حقيقية لجرار زراعي صغير أحمر مع مقطورة داخل مزرعة',
    note: 'خفيف ومناسب للمساحات الصغيرة والبساتين والصوبات.',
    pins: { engine: [68, 57], clutch: [53, 65], gearbox: [46, 69], wheels: [37, 67] } },
  { id: 'medium', name: 'جرار متوسط', img: '/labs/tractor-medium.jpg',
    alt: 'صورة حقيقية لجرار زراعي متوسط من الجانب',
    note: 'يوازن بين القوة وخفة الحركة لأعمال الحقل اليومية.',
    pins: { engine: [69, 56], clutch: [56, 66], gearbox: [45, 69], wheels: [27, 64] } },
  { id: 'large', name: 'جرار كبير', img: '/labs/tractor-large.jpg',
    alt: 'صورة حقيقية لجرار زراعي كبير بأربع عجلات في الحقل',
    note: 'قوة وعزم كبيران لجر المحاريث والمعدات الثقيلة.',
    pins: { engine: [31, 55], clutch: [43, 58], gearbox: [51, 59], wheels: [77, 62] } },
];

const PARTS = [
  { id: 'engine', name: 'المحرك (Engine)', img: '/labs/tractor-engine.jpg',
    alt: 'صورة حقيقية لمحرك جرار زراعي',
    info: 'يحوّل الطاقة الناتجة عن احتراق الوقود إلى حركة ميكانيكية تدير الجرار.' },
  { id: 'clutch', name: 'القابض (Clutch)', img: '/labs/tractor-clutch.jpg',
    alt: 'صورة حقيقية لقرص القابض',
    info: 'يوصل القوة من المحرك إلى ناقل الحركة أو يفصلها عنه، مثلًا عند تغيير السرعة أو التوقف.' },
  { id: 'gearbox', name: 'ناقل الحركة (Gearbox)', img: '/labs/tractor-gearbox.jpg',
    alt: 'صورة حقيقية لتروس ناقل الحركة',
    info: 'يغيّر السرعة والعزم حسب احتياج الجرار: سرعة أعلى للانتقال، وعزم أكبر لجر المعدات.' },
  { id: 'wheels', name: 'العجلات الخلفية (Drive Wheels)', img: '/labs/tractor-wheels.jpg',
    alt: 'صورة حقيقية لعجلة جرار خلفية',
    info: 'تستقبل القوة من التروس التفاضلية وتحوّلها إلى حركة على الأرض، فتحرّك الجرار وتجرّ المعدات.' },
];

const ORDER = [
  { id: 'engine', name: 'المحرك' },
  { id: 'clutch', name: 'القابض' },
  { id: 'gearbox', name: 'ناقل الحركة' },
  { id: 'differential', name: 'التروس التفاضلية' },
  { id: 'wheels', name: 'العجلات المحركة' },
];

// ترتيب مبعثر للاختيار من بينه (ليس ترتيب المسار الصحيح)
const SHUFFLED = [
  { id: 'gearbox', name: 'ناقل الحركة' },
  { id: 'wheels', name: 'العجلات المحركة' },
  { id: 'engine', name: 'المحرك' },
  { id: 'differential', name: 'التروس التفاضلية' },
  { id: 'clutch', name: 'القابض' },
];

const DEF_PROMPT = 'الجزء الذي يحوّل الطاقة الناتجة عن احتراق الوقود إلى حركة ميكانيكية هو ...';
const DEF_LEGEND = 'لو المحرك يعمل، لكن القوة لا تصل إلى العجلات، فأي جزء من منظومة نقل الحركة قد يكون سبب المشكلة؟';

function WordBoxes({ length, value, onChange, disabled }) {
  const refs = useRef([]);
  const letters = Array.from({ length }, (_, i) => value[i] || '');
  const put = (n) => onChange(n);
  const onInput = (i, raw) => {
    const chars = Array.from(String(raw).replace(/\s/g, ''));
    const n = [...letters];
    if (!chars.length) { n[i] = ''; put(n); return; }
    let k = i;
    for (const c of chars) { if (k >= length) break; n[k] = c; k += 1; }
    put(n);
    refs.current[Math.min(length - 1, k)]?.focus();
  };
  const onKey = (i, e) => {
    if (e.key === 'Backspace' && !letters[i] && i > 0) {
      e.preventDefault(); const n = [...letters]; n[i - 1] = ''; put(n); refs.current[i - 1]?.focus();
    } else if (e.key === 'ArrowLeft') { refs.current[Math.min(length - 1, i + 1)]?.focus(); }
    else if (e.key === 'ArrowRight') { refs.current[Math.max(0, i - 1)]?.focus(); }
  };
  return (<div className="wl-boxes" dir="rtl" role="group" aria-label={`أدخل الكلمة المكونة من ${length} حروف`}>
    {letters.map((ch, i) => (
      <input key={i} ref={(el) => { refs.current[i] = el; }} className="wl-box" value={ch} disabled={disabled}
        onChange={(e) => onInput(i, e.target.value)} onKeyDown={(e) => onKey(i, e)} onFocus={(e) => e.target.select()}
        inputMode="text" autoComplete="off" spellCheck={false} aria-label={`الحرف ${i + 1} من ${length}`} />
    ))}
  </div>);
}

function PowerPath({ order, done }) {
  const has = (id) => order.includes(id);
  const cls = (id) => `tlab-nd${has(id) ? ' on' : ''}`;
  return (<div className={`tlab-path${done ? ' run' : ''}`} dir="ltr">
    <svg viewBox="0 0 640 250" role="img" aria-label="رسم تخطيطي لمسار القوة من المحرك إلى العجلات">
      <line x1="30" y1="226" x2="610" y2="226" className="tlab-ground" />
      {/* الهيكل */}
      <path d="M150 160 H245 M313 124 H336 M380 124 H405" className="tlab-link" />
      <line x1="212" y1="142" x2="245" y2="124" className="tlab-link" />
      <line x1="188" y1="166" x2="188" y2="160" className="tlab-link" />
      <line x1="150" y1="222" x2="150" y2="166" className="tlab-link" />
      <line x1="405" y1="150" x2="520" y2="180" className="tlab-link" />
      {/* العجلتان */}
      <circle cx="150" cy="160" r="64" className={cls('wheels')} />
      <circle cx="150" cy="160" r="26" className={cls('wheels')} />
      <circle cx="520" cy="186" r="36" className="tlab-wh" />
      {/* المحرك */}
      <rect x="405" y="88" width="105" height="72" rx="10" className={cls('engine')} />
      {/* القابض */}
      <circle cx="358" cy="124" r="22" className={cls('clutch')} />
      {/* ناقل الحركة */}
      <rect x="245" y="96" width="68" height="56" rx="8" className={cls('gearbox')} />
      {/* التروس التفاضلية */}
      <circle cx="188" cy="140" r="24" className={cls('differential')} />
      {/* مسار الحركة المتحرك */}
      <path d="M480 124 H380 M336 124 H313 M245 124 L212 140 L176 154 L160 160" className="tlab-flow" />
      <text x="457" y="78" textAnchor="middle" className="tlab-lbl">المحرك</text>
      <text x="358" y="92" textAnchor="middle" className="tlab-lbl">القابض</text>
      <text x="279" y="86" textAnchor="middle" className="tlab-lbl">ناقل الحركة</text>
      <text x="188" y="104" textAnchor="middle" className="tlab-lbl">التفاضلي</text>
      <text x="132" y="238" textAnchor="middle" className="tlab-lbl">العجلات المحركة</text>
    </svg>
  </div>);
}

export default function TractorLab({ cfg, val, set }) {
  const parts = val.parts || [];
  const order = val.order || [];
  const word = val.word || [];
  const selected = val.selected || [];
  const [part, setPart] = useState(null);
  const [msg, setMsg] = useState('');
  const tractor = TRACTORS.find((t) => t.id === val.tractor);
  const found = (id) => parts.includes(id);
  const allParts = parts.length >= PARTS.length;
  const orderDone = order.length === ORDER.length;
  const len = Number(cfg.word_length) || 6;
  const prompt = cfg.word_prompt || DEF_PROMPT;

  const pickPart = (id) => {
    setPart(id);
    if (!found(id)) set({ ...val, parts: [...parts, id] });
  };
  const chooseTractor = (id) => {
    setMsg('');
    set({ ...val, tractor: id, parts: [], order: [] });
    setPart(null);
  };
  function clickStep(id) {
    if (orderDone) return;
    const next = ORDER[order.length].id;
    if (id === next) { set({ ...val, order: [...order, id] }); setMsg(''); }
    else setMsg(order.length === 0 ? 'ابدأ من المحرك: إيه أول جزء يستقبل الحركة منه؟' : `مش ده الجزء اللي بعده. اسأل نفسك: إيه الجزء اللي بعد ${ORDER[order.length - 1].name}؟`);
  }
  const pickAnswer = (id) => set({ ...val, selected: [id] });
  const setWord = (w) => set({ ...val, word: w });

  const activePart = PARTS.find((p) => p.id === part);
  const readyForScene = tractor && tractor.id === val.tractor;

  return (<div className="tlab">
    <p className="muted" style={{ margin: 0 }}>جولة استكشافية: اختر جرارًا، اضغط على أجزائه، ثم تتبّع رحلة القوة حتى العجلات.</p>

    <h4 className="tlab-title"><span className="tlab-badge">1</span> اختر نوع الجرار</h4>
    <div className="tlab-picks" role="group" aria-label="اختر نوع الجرار">
      {TRACTORS.map((t) => (
        <button type="button" key={t.id} className={`tlab-pick${val.tractor === t.id ? ' on' : ''}`}
          aria-pressed={val.tractor === t.id} onClick={() => chooseTractor(t.id)}>
          <ResponsiveImage src={t.img} alt={t.alt} loading="lazy" sizes="(max-width: 900px) 100vw, 360px" />
          <span><b>{t.name}</b><small>{t.note}</small></span>
        </button>
      ))}
    </div>

    {readyForScene && (<>
      <h4 className="tlab-title"><span className="tlab-badge">2</span> اضغط واكتشف أجزاء الجرار <bdi className="tlab-count">{parts.length}/{PARTS.length}</bdi></h4>
      <div className="tlab-photo">
        <ResponsiveImage src={tractor.img} alt={tractor.alt} draggable={false} sizes="(max-width: 900px) 100vw, 760px" />
        {PARTS.map((p, i) => {
          const [x, y] = tractor.pins[p.id];
          const seen = found(p.id);
          return (<button type="button" key={p.id} className={`tlab-pin${seen ? ' seen' : ''}${part === p.id ? ' on' : ''}`}
            style={{ left: `${x}%`, top: `${y}%` }} aria-label={`${p.name}${seen ? ' — تم الاكتشاف' : ' — اضغط للاكتشاف'}`}
            onClick={() => pickPart(p.id)}>{seen ? '✓' : i + 1}</button>);
        })}
      </div>
      {activePart && (<div className="tlab-info" role="status">
        <ResponsiveImage src={activePart.img} alt={activePart.alt} loading="lazy" sizes="(max-width: 900px) 100vw, 480px" />
        <div>
          <strong>{activePart.name}</strong>
          <p>{activePart.info}</p>
        </div>
      </div>)}
      {!allParts && <p className="muted" style={{ margin: 0 }}>لسه فيه أجزاء مستخبية — جرّب تضغط على النقاط كلها.</p>}
    </>)}

    {readyForScene && (allParts ? (<>
      <h4 className="tlab-title"><span className="tlab-badge">3</span> التحدي الرئيسي: تتبّع رحلة القوة</h4>
      <p className="muted" style={{ margin: 0 }}>اضغط الأجزاء بالترتيب الصحيح من لحظة توليد القدرة حتى دوران العجلات.</p>
      <PowerPath order={order} done={orderDone} />
      <div className="tlab-chips" role="group" aria-label="أجزاء مسار القوة">
        {SHUFFLED.map((s) => {
          const idx = order.indexOf(s.id);
          return (<button type="button" key={s.id} className={`tlab-chip${idx >= 0 ? ' on' : ''}`} disabled={idx >= 0 || orderDone}
            onClick={() => clickStep(s.id)}>{idx >= 0 && <span className="tlab-num">{idx + 1}</span>}{s.name}</button>);
        })}
      </div>
      {msg && <p className="fb bad tlab-fb" role="status">{msg}</p>}
      {orderDone && <p className="note-ok tlab-ok" role="status"><strong>✓ أحسنت!</strong> هذه هي رحلة القوة: المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات المحركة. جزء من القدرة يذهب أيضًا إلى عمود الإدارة الخلفي (PTO) لتشغيل المعدات الزراعية.</p>}
    </>) : (<p className="tlab-lock">3) تتبّع رحلة القوة — اكتشف الأجزاء الأربعة أولًا.</p>))}

    {orderDone && (<>
      <h4 className="tlab-title"><span className="tlab-badge">4</span> لحظة التشغيل: الجرار في الحقل</h4>
      <div className="tlab-run">
        <ResponsiveImage src="/labs/tractor-plow.jpg" alt="صورة حقيقية لجرار زراعي يحرث حقلًا ومحراث خلفه" loading="lazy" sizes="(max-width: 900px) 100vw, 760px" />
        <span className="tlab-run-badge" aria-hidden>● القدرة تنتقل من المحرك إلى العجلات</span>
      </div>
    </>)}

    {orderDone && (<div className="tlab-qs">
      <fieldset className="opts">
        <legend>سؤال التحدي (سؤال العلم): {DEF_LEGEND}</legend>
        {cfg.options.map((o) => (
          <label key={o.id} className="inline">
            <input type="radio" name="tlab-mc" checked={selected.includes(o.id)} onChange={() => pickAnswer(o.id)} />{o.text}
          </label>
        ))}
      </fieldset>
      <fieldset className="opts tlab-word">
        <legend>سؤال نظري: {prompt}</legend>
        <p className="muted tlab-wl">عدد الحروف: <bdi>{len}</bdi>{cfg.word_hint ? ` — ${cfg.word_hint}` : ''}</p>
        <WordBoxes length={len} value={word} onChange={setWord} />
      </fieldset>
    </div>)}
    {!orderDone && readyForScene && allParts && <p className="tlab-lock">أكمل ترتيب رحلة القوة أولًا لتظهر الأسئلة.</p>}
  </div>);
}
