import { useRef, useState } from 'react';
import { BriefcaseBusiness, Grip, Hammer, Wrench, ZoomIn } from 'lucide-react';
import { GROUPS, FIX, NAMES, JOBS, STEPS, HOLDS, correctIds } from '../../lib/workshopChallenge';
import { CARDS, HERO, PHOTOS } from '../../lib/workshopPhotos';
import './workshop-challenge.css';

const STAGES = [
  ['صندوق الأدوات', 'تعرف على العدد اليدوية', BriefcaseBusiness, 'حط كل أداة في مجموعتها: اختر الصورة ثم اضغط المجموعة، أو اسحبها.'],
  ['الربط والفك', 'المفكات والمفاتيح', Wrench, 'بص على المشكلة واختر الأداة المناسبة من الصور.'],
  ['القطع والتشكيل', 'المناشير والمبارد', Hammer, 'رتّب خطوات تجهيز القطعة المعدنية.'],
  ['أدوات التثبيت', 'الملزمة والمشابك', Grip, 'اختر وسيلة التثبيت ثم الطريقة الصحيحة.'],
];
const STEP_PHOTO = { fix: 'vise', cut: 'saw', smooth: 'file' };

export default function WorkshopChallengeLab({ val, set }) {
  const sel = val.selected || [];
  const all = correctIds();
  // pliers/chisel are practice cards: not part of the server answer key, so they live in local state.
  const [extra, setExtra] = useState([]);
  const [miss, setMiss] = useState(0);
  const [zoom, setZoom] = useState(null);
  const dialog = useRef(null);
  const done = [1, 2, 3, 4].map((n) => all.filter((i) => i.startsWith(`s${n}:`)).every((i) => sel.includes(i)));
  const movedOn = sel.some((i) => !i.startsWith('s1:'));
  const placed = (c) => (c.ids.length ? c.ids.every((i) => sel.includes(`s1:${i}:${c.group}`)) : movedOn || extra.includes(c.key));
  done[0] = CARDS.every(placed);
  const count = done.filter(Boolean).length;
  const [open, setOpen] = useState(null);
  const [tool, setTool] = useState(null);
  const [hint, setHint] = useState('');
  const has = (id) => sel.includes(id);
  const answer = (id, why) => {
    if (!all.includes(id)) { setMiss((m) => m + 1); return setHint(why); }
    setHint('');
    if (!has(id)) set({ ...val, selected: [...sel, id] });
  };
  const drop = (key, g) => {
    const card = CARDS.find((c) => c.key === key);
    if (!card) return;
    setTool(null);
    if (card.group !== g) { setMiss((m) => m + 1); return setHint(`${card.name} مش من أدوات ${GROUPS[g]}. فكر: بتعمل بيها إيه؟`); }
    setHint('');
    if (!card.ids.length) return setExtra((e) => [...e, key]);
    set({ ...val, selected: [...new Set([...sel, ...card.ids.map((i) => `s1:${i}:${g}`)])] });
  };
  const show = (id, name) => { setZoom({ src: PHOTOS[id], name }); dialog.current?.showModal(); };
  const photo = (id) => <img src={PHOTOS[id]} alt="" loading="lazy" draggable="false" />;
  const zoomBtn = (id, name) => <button type="button" className="wc-zoom" aria-label={`كبّر صورة ${name}`} onClick={() => show(id, name)}><ZoomIn size={16} aria-hidden /></button>;
  const go = (i) => { setOpen(i); setHint(''); };
  const choice = (id, why, label, img) => (
    <div className="wc-card" key={id}>
      <button type="button" className={has(id) ? 'wc-pick ok' : 'wc-pick'} aria-pressed={has(id)} onClick={() => answer(id, why)}>{img && photo(img)}<span>{label}</span></button>
      {img && zoomBtn(img, label)}
    </div>);
  const step = STEPS.findIndex((s, i) => !has(`s3:${i}:${s[0]}`));

  return (<div className="wc">
    <div className="wc-hazard" aria-hidden="true" />
    <header className="wc-hero" style={{ backgroundImage: `linear-gradient(to top,#171c24 10%,#171c2455),url(${HERO})` }}>
      <h3>تحدي ورشة المهندس</h3>
      <p>أنت متدرب جديد في ورشة صيانة. الجرار وصل، والعدة قدامك.</p>
    </header>

    <div className="wc-progress"><strong>مراحل المهمة</strong><small>{count} / 4 مكتملة</small></div>
    <div className="wc-meter" role="progressbar" aria-label="تقدم المهمة" aria-valuenow={count} aria-valuemin="0" aria-valuemax="4"><i style={{ width: `${count * 25}%` }} /></div>

    <nav className="wc-stages" aria-label="مراحل التحدي">{STAGES.map(([name, sub, Icon], i) => {
      const locked = i > 0 && !done[i - 1];
      return (
        <button type="button" key={name} className={done[i] ? 'done' : ''} disabled={locked} aria-current={open === i} onClick={() => go(i)}>
          <span className="wc-top"><b>0{i + 1}</b><Icon size={18} aria-hidden /></span>
          <strong>{name}</strong><small>{sub}</small>
          <span className="wc-state">{done[i] ? '✓ تمت' : locked ? 'مقفولة' : 'ابدأ المرحلة'}</span>
        </button>);
    })}
    </nav>

    {open === null && count < 4 && <button type="button" className="wc-go" onClick={() => go(done.indexOf(false))}>ابدأ التحدي</button>}

    {open !== null && <section className="wc-board">
      <h4>{STAGES[open][0]}</h4><p>{STAGES[open][3]}</p>

      {open === 0 && <>
        <div className="wc-grid">{CARDS.filter((c) => !placed(c)).map((c) => (
          <div className="wc-card" key={c.key}>
            <button type="button" draggable className={tool === c.key ? 'wc-tool sel' : 'wc-tool'} aria-pressed={tool === c.key}
              onClick={() => setTool(c.key)} onDragStart={(e) => e.dataTransfer.setData('text', c.key)}>{photo(c.key)}<span>{c.name}</span></button>
            {zoomBtn(c.key, c.name)}
          </div>))}
        </div>
        <div className="wc-grid wc-bins">{Object.entries(GROUPS).map(([g, label]) => (
          <button type="button" key={g} className="wc-bin" onClick={() => drop(tool, g)} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); drop(e.dataTransfer.getData('text'), g); }}>
            <b>{label}</b>{CARDS.filter((c) => c.group === g && placed(c)).map((c) => <span key={c.key}>✓ {c.name}</span>)}
          </button>))}
        </div></>}

      {open === 1 && JOBS.map(([q, text, , why]) => <div key={q} className="wc-job"><strong>{text}</strong>
        <div className="wc-grid">{FIX.filter((t) => PHOTOS[t]).map((t) => choice(`s2:${q}:${t}`, why, NAMES[t], t))}</div></div>)}

      {open === 2 && <>
        <ol className="wc-order">{STEPS.map((s, i) => (has(`s3:${i}:${s[0]}`)
          ? <li key={s[0]} className="ok">{photo(STEP_PHOTO[s[0]])}<span>{s[1]}</span></li>
          : <li key={s[0]}><span>الخطوة {i + 1}</span></li>))}</ol>
        <div className="wc-grid">{[2, 0, 1].map((i) => STEPS[i]).filter((s) => !has(`s3:${STEPS.indexOf(s)}:${s[0]}`)).map((s) => (
          <button type="button" key={s[0]} className="wc-pick" onClick={() => answer(`s3:${step}:${s[0]}`, 'قبل الخطوة دي فيه حاجة لازم تتعمل. ابدأ بالأمان.')}>{s[1]}</button>))}
        </div></>}

      {open === 3 && HOLDS.map(([q, text, t, ways]) => <div key={q} className="wc-job"><strong>{text}</strong>
        <div className="wc-grid">{['vise', 'clamp'].map((x) => choice(`s4:${q}:${x}`, 'الملزمة متثبتة في المنضدة، والمشبك خفيف ومتنقل.', NAMES[x], x))}</div>
        {has(`s4:${q}:${t}`) && <div className="wc-grid">{Object.entries(ways).map(([w, label]) => choice(`s4:${q}:${w}`, 'القطعة لازم ما تتحركش وإيديك تفضل حرة.', label))}</div>}
      </div>)}

      {hint && <p className="wc-hint" role="alert">{hint}</p>}
      {done[open] && open < 3 && <button type="button" className="wc-go" onClick={() => go(open + 1)}>المرحلة التالية</button>}
    </section>}

    {count === 4 && <div className="wc-win" role="status"><h3>اكتملت المهمة! 100%</h3><p>الجرار جاهز{miss ? ` — عدد المحاولات الخاطئة: ${miss}` : ''}. سلّم المهمة من الزر تحت علشان تستلم العلم.</p></div>}

    <dialog ref={dialog} className="wc-lightbox" onClick={() => dialog.current.close()}>
      {zoom && <><img src={zoom.src} alt={zoom.name} /><p>{zoom.name}</p></>}
      <button type="button">إغلاق</button>
    </dialog>
    <p className="wc-foot">WORKSHOP TRAINING SIMULATION</p>
  </div>);
}
