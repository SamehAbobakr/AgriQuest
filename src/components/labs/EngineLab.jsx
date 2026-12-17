import { useEffect, useRef, useState } from 'react';

// «اكتشف ما يحدث داخل محرك الجرار»: قسمان تعليميان بصور حقيقية + سؤال لكل قسم + لاب عملي على صورة محرك مقطوع
// (المكبس، الأسطوانة، ذراع التوصيل، عمود المرفق) + محاكاة متحركة للحركة الترددية إلى دورانية + تحدٍ عملي.
const CUTAWAY = '/labs/engine-cutaway.jpg';
const CUTAWAY_ALT = 'صورة حقيقية لمحرك ديزل لجرار زراعي مقطوع جزئيًا يظهر فيه المكبس داخل الأسطوانة وذراع التوصيل وعمود المرفق';

// إحداثيات النقاط كنسبة مئوية من صورة المحرك المقطوع
const PARTS = [
  { id: 'piston', name: 'المكبس', en: 'Piston', img: '/labs/engine-piston.jpg', pin: [48.06, 31.78],
    alt: 'صورة حقيقية مقربة للمكبس وحلقاته داخل محرك الجرار المقطوع',
    info: 'قطعة معدنية أسطوانية تتحرك لأعلى وأسفل داخل الأسطوانة، فتضغط الوقود والهواء ثم تستقبل قوة الاحتراق.' },
  { id: 'cylinder', name: 'الأسطوانة', en: 'Cylinder', img: '/labs/engine-cylinder.jpg', pin: [48.06, 14.41],
    alt: 'صورة حقيقية مقربة لتجويف الأسطوانة والصمامات أعلى المكبس',
    info: 'التجويف الأسطواني الذي يتحرك فيه المكبس، وفيه يحترق الوقود مع الهواء فتتولد الطاقة التي تحرك المحرك.' },
  { id: 'rod', name: 'ذراع التوصيل', en: 'Connecting Rod', img: '/labs/engine-connecting-rod.jpg', pin: [41.77, 54.41],
    alt: 'صورة حقيقية مقربة لذراع التوصيل داخل محرك الجرار المقطوع',
    info: 'قضيب معدني يربط المكبس بعمود المرفق، فينقل حركة المكبس الترددية (أعلى/أسفل) إلى العمود.' },
  { id: 'crankshaft', name: 'عمود المرفق', en: 'Crankshaft', img: '/labs/engine-crankshaft.jpg', pin: [27.26, 77.03],
    alt: 'صورة حقيقية مقربة لعمود المرفق وثقل الموازنة داخل محرك الجرار المقطوع',
    info: 'عمود يدور بفعل حركة ذراع التوصيل، فيحوّل الحركة الترددية للمكبس إلى حركة دورانية تنتقل إلى ناقل الحركة ثم العجلات.' },
];

const DEF_Q1 = 'ما الوقود المستخدم غالبًا في محركات الجرارات الزراعية؟';
const DEF_Q1_OPTS = [
  { id: 'a', text: 'البنزين' }, { id: 'b', text: 'السولار' }, { id: 'c', text: 'الغاز الطبيعي' }, { id: 'd', text: 'الكهرباء' },
];
const DEF_Q2 = 'ما وظيفة عمود الإدارة الخلفي (PTO)؟';
const DEF_Q2_OPTS = [
  { id: 'a', text: 'زيادة سرعة الجرار على الطريق' },
  { id: 'b', text: 'نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية' },
  { id: 'c', text: 'تبريد المحرك' },
  { id: 'd', text: 'توجيه العجلات الأمامية' },
];
const DEF_CH = 'أي جزء داخل المحرك يحوّل الحركة الترددية للمكبس (أعلى/أسفل) إلى حركة دورانية؟';
const DEF_CH_OPTS = [
  { id: 'piston', text: 'المكبس (Piston)' }, { id: 'cylinder', text: 'الأسطوانة (Cylinder)' },
  { id: 'rod', text: 'ذراع التوصيل (Connecting Rod)' }, { id: 'crankshaft', text: 'عمود المرفق (Crankshaft)' },
];

function Mcq({ name, legend, options, value, done, onPick }) {
  if (done && !value) return <p className="note-ok tlab-ok" role="status"><strong>✓ تمت الإجابة على هذا السؤال بنجاح.</strong></p>;
  return (<fieldset className="opts eng-q" disabled={done}>
    <legend>{legend}</legend>
    {options.map((o) => (
      <label key={o.id} className="inline">
        <input type="radio" name={name} checked={value === o.id} onChange={() => onPick(o.id)} />{o.text}
      </label>
    ))}
  </fieldset>);
}

// محاكاة متحركة: المكبس يتحرك رأسيًا (ترددي) وذراع التوصيل ينقل الحركة إلى عمود المرفق الذي يدور (دوراني).
const CX = 180, CY = 192, CR = 30, ROD = 104, WRIST_TOP = CY - CR - ROD;

function PistonAnim() {
  const pistonG = useRef(null); const rod = useRef(null); const crankG = useRef(null); const glow = useRef(null);
  const ang = useRef(0.85);
  const [play, setPlay] = useState(() => !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  useEffect(() => {
    let raf; let last = performance.now();
    const draw = (a) => {
      const px = CX + CR * Math.sin(a); const py = CY - CR * Math.cos(a);
      const wristY = py - Math.sqrt(ROD * ROD - (px - CX) * (px - CX));
      pistonG.current?.setAttribute('transform', `translate(0 ${(wristY - WRIST_TOP).toFixed(2)})`);
      rod.current?.setAttribute('x2', px.toFixed(2)); rod.current?.setAttribute('y2', py.toFixed(2));
      crankG.current?.setAttribute('transform', `rotate(${(a * 180 / Math.PI).toFixed(2)} ${CX} ${CY})`);
      glow.current?.setAttribute('opacity', Math.max(0, Math.cos(a)) ** 10);
    };
    draw(ang.current);
    if (!play) return undefined;
    const tick = (now) => {
      const dt = Math.min(64, now - last); last = now;
      ang.current = (ang.current + dt * (Math.PI * 2) / 2600) % (Math.PI * 2);
      draw(ang.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play]);

  return (<div className="eng-anim-box">
    <div className="eng-anim" dir="ltr">
      <svg viewBox="0 0 360 266" role="img" aria-label="رسم متحرك: المكبس يتحرك لأعلى وأسفل داخل الأسطوانة، وذراع التوصيل ينقل الحركة إلى عمود المرفق الذي يدور">
        <circle cx={CX} cy={CY} r="52" className="eng-case" />
        {/* رأس الأسطوانة وجداراها */}
        <rect x="138" y="4" width="84" height="12" rx="3" className="eng-head" />
        <rect x="145" y="16" width="7" height="130" rx="2" className="eng-wall" />
        <rect x="208" y="16" width="7" height="130" rx="2" className="eng-wall" />
        {/* وميض الاحتراق أعلى المكبس */}
        <circle ref={glow} cx={CX} cy="24" r="15" className="eng-glow" opacity="0" />
        {/* عمود المرفق (مجموعة تدور) */}
        <g ref={crankG}>
          <circle cx={CX} cy={CY} r="44" className="eng-ring" />
          <line x1={CX} y1={CY} x2={CX} y2={CY - CR} className="eng-web" />
          <circle cx={CX} cy={CY + 22} r="17" className="eng-cw" />
          <circle cx={CX} cy={CY - CR} r="8" className="eng-pin" />
        </g>
        <circle cx={CX} cy={CY} r="4" className="eng-dot" />
        {/* ذراع التوصيل */}
        <line ref={rod} x1={CX} y1={WRIST_TOP} x2={CX} y2={CY - CR} className="eng-rod" />
        {/* المكبس (يتحرك رأسيًا) */}
        <g ref={pistonG}>
          <rect x="154" y="32" width="52" height="50" rx="5" className="eng-piston" />
          <line x1="154" y1="41" x2="206" y2="41" className="eng-pring" />
          <line x1="154" y1="47" x2="206" y2="47" className="eng-pring" />
          <line x1="154" y1="53" x2="206" y2="53" className="eng-pring" />
          <circle cx={CX} cy={WRIST_TOP} r="6.5" className="eng-wpin" />
        </g>
        {/* أسماء الأجزاء */}
        <text x="224" y="42" textAnchor="start" className="eng-lbl">الأسطوانة</text>
        <line x1="221" y1="38" x2="213" y2="46" className="eng-lead" />
        <text x="138" y="76" textAnchor="end" className="eng-lbl">المكبس</text>
        <line x1="142" y1="72" x2="156" y2="74" className="eng-lead" />
        <text x="136" y="166" textAnchor="end" className="eng-lbl">ذراع التوصيل</text>
        <line x1="140" y1="162" x2="177" y2="167" className="eng-lead" />
        <text x="226" y="246" textAnchor="start" className="eng-lbl">عمود المرفق</text>
        <line x1="222" y1="242" x2="198" y2="218" className="eng-lead" />
      </svg>
    </div>
    <div className="eng-anim-bar">
      <span className="eng-legend"><i className="lg-piston" aria-hidden /> المكبس (ترددي)</span>
      <span className="eng-legend"><i className="lg-rod" aria-hidden /> ذراع التوصيل</span>
      <span className="eng-legend"><i className="lg-crank" aria-hidden /> عمود المرفق (دوراني)</span>
      <button type="button" className="btn ghost sm" onClick={() => setPlay((p) => !p)} aria-pressed={!play}>{play ? 'إيقاف الحركة' : 'تشغيل الحركة'}</button>
    </div>
  </div>);
}

export default function EngineLab({ cfg, val, set }) {
  const done = !!val._done;
  const q1 = val.q1 || ''; const q2 = val.q2 || ''; const challenge = val.challenge || '';
  const parts = val.parts || [];
  const [active, setActive] = useState(() => (val._done ? PARTS[0].id : null));
  const sideRef = useRef(null);
  const q1Opts = cfg.q1_options?.length ? cfg.q1_options : DEF_Q1_OPTS;
  const q2Opts = cfg.q2_options?.length ? cfg.q2_options : DEF_Q2_OPTS;
  const chOpts = cfg.challenge_options?.length ? cfg.challenge_options : DEF_CH_OPTS;
  const found = (id) => parts.includes(id);
  const allParts = PARTS.every((p) => found(p.id));
  const activePart = PARTS.find((p) => p.id === active) || null;
  const canChallenge = allParts && !!q1 && !!q2;

  const pickPart = (id) => {
    setActive(id);
    if (!found(id)) set({ ...val, parts: [...parts, id] });
    // على الموبايل تظهر بطاقة الجزء أسفل الصورة الطويلة، فنقرّبها للمتعلم بعد الضغط
    if (window.matchMedia?.('(max-width: 640px)').matches) {
      requestAnimationFrame(() => sideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    }
  };

  return (<div className="tlab englab">
    <p className="muted" style={{ margin: 0 }}>قسمان قصيران بصور حقيقية، ثم لاب عملي داخل محرك ديزل حقيقي لجرار زراعي (5–8 دقائق).</p>

    {/* القسم 1: من الوقود إلى الحركة */}
    <h4 className="tlab-title"><span className="tlab-badge">1</span> من الوقود إلى الحركة</h4>
    <figure className="eng-fig">
      <img src="/labs/engine-diesel.jpg" alt="صورة حقيقية لمحرك ديزل داخل جرار زراعي أخضر بغطاء المحرك مفتوح" loading="lazy" />
      <figcaption>محرك ديزل حقيقي لجرار زراعي (Oliver Super 77) — الصورة: Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز</figcaption>
    </figure>
    <p className="eng-txt">في محرك الجرار (الديزل) يحترق الوقود داخل الأسطوانات، فتتحول طاقة الاحتراق إلى <b>طاقة حرارية</b> ثم إلى <b>حركة ميكانيكية</b> تدير عمود المرفق. تنتقل هذه القوة بعد ذلك عبر ناقل الحركة إلى العجلات، فيتحرك الجرار ويجرّ المعدات.</p>
    <Mcq name="eng-q1" legend={cfg.q1_prompt || DEF_Q1} options={q1Opts} value={q1} done={done} onPick={(id) => set({ ...val, q1: id })} />

    {/* القسم 2: PTO */}
    <h4 className="tlab-title"><span className="tlab-badge">2</span> هل كل قوة المحرك تذهب إلى العجلات؟</h4>
    <figure className="eng-fig">
      <img src="/labs/tractor-pto.jpg" alt="صورة حقيقية لعمود الإدارة الخلفي (PTO) في مؤخرة جرار موصولًا بآلة زراعية" loading="lazy" />
      <figcaption>عمود الإدارة الخلفي (PTO) موصولًا بآلة زراعية خلف الجرار — الصورة: MarkusHagenlocher، رخصة CC BY-SA 3.0، ويكيميديا كومنز</figcaption>
    </figure>
    <p className="eng-txt">لا، ليست كل القوة تذهب إلى العجلات. جزء من قدرة المحرك يحرّك الجرار، وجزء آخر يخرج من <b>عمود الإدارة الخلفي (PTO — Power Take-Off)</b> في مؤخرة الجرار لتشغيل آلات زراعية مثل الرشاشات والمحشات وآلات فرم المخلفات، فيعمل المحرك والآلة معًا.</p>
    <Mcq name="eng-q2" legend={cfg.q2_prompt || DEF_Q2} options={q2Opts} value={q2} done={done} onPick={(id) => set({ ...val, q2: id })} />

    {/* اللاب العملي: اكتشاف الأجزاء */}
    <h4 className="tlab-title"><span className="tlab-badge">3</span> اللاب العملي: اكتشف ما يحدث داخل محرك الجرار <bdi className="tlab-count">{PARTS.filter((p) => found(p.id)).length}/{PARTS.length}</bdi></h4>
    <p className="muted" style={{ margin: 0 }}>هذه صورة حقيقية لمحرك ديزل لجرار زراعي مقطوع جزئيًا (Cutaway) ليظهر ما بداخله. اضغط على النقاط المرقّمة واكتشف الأجزاء الأربعة.</p>
    <div className="eng-lab">
      <div className="tlab-photo eng-cut">
        <img src={CUTAWAY} alt={CUTAWAY_ALT} draggable={false} />
        {PARTS.map((p, i) => {
          const seen = found(p.id);
          return (<button type="button" key={p.id} className={`tlab-pin${seen ? ' seen' : ''}${active === p.id ? ' on' : ''}`}
            style={{ left: `${p.pin[0]}%`, top: `${p.pin[1]}%` }} aria-label={`${p.name} (${p.en})${seen ? ' — تم الاكتشاف' : ' — اضغط للاكتشاف'}`}
            onClick={() => pickPart(p.id)}>{seen ? '✓' : i + 1}</button>);
        })}
      </div>
      <div className="eng-side" ref={sideRef}>
        {activePart ? (<div className="tlab-info eng-info" role="status">
          <img src={activePart.img} alt={activePart.alt} loading="lazy" />
          <div>
            <strong>{activePart.name} <small className="eng-en" dir="ltr">{activePart.en}</small></strong>
            <p>{activePart.info}</p>
          </div>
        </div>) : (<p className="tlab-lock">اضغط على أي نقطة مرقّمة على الصورة لتكتشف الجزء: صورته واسمه ووظيفته.</p>)}
        {allParts
          ? <p className="note-ok tlab-ok" role="status"><strong>✓ أحسنت!</strong> اكتشفت الأجزاء الأربعة: المكبس، الأسطوانة، ذراع التوصيل، عمود المرفق.</p>
          : <p className="muted" style={{ margin: 0 }}>لسه فيه أجزاء مستخبية — جرّب تضغط على النقاط كلها.</p>}
      </div>
    </div>

    {/* المحاكاة المتحركة */}
    <h4 className="tlab-title"><span className="tlab-badge">4</span> كيف تتحول الحركة داخل المحرك؟</h4>
    <PistonAnim />
    <p className="eng-txt">المكبس يتحرك لأعلى وأسفل داخل الأسطوانة (<b>حركة ترددية</b>)، وذراع التوصيل ينقل هذه الحركة إلى عمود المرفق فيدور (<b>حركة دورانية</b>). هذا الدوران هو ما ينتقل بعد ذلك إلى ناقل الحركة ثم العجلات.</p>

    {/* التحدي العملي */}
    <h4 className="tlab-title"><span className="tlab-badge">5</span> التحدي العملي</h4>
    {(canChallenge || done)
      ? <Mcq name="eng-ch" legend={cfg.challenge_prompt || DEF_CH} options={chOpts} value={challenge} done={done} onPick={(id) => set({ ...val, challenge: id })} />
      : <p className="tlab-lock">5) التحدي العملي — اكتشف الأجزاء الأربعة في الصورة وأجب عن سؤالي القسمين أولًا ليظهر التحدي.</p>}
  </div>);
}
