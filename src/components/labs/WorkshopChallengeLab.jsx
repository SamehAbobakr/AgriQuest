import { useState } from 'react';
import { Grip, Hammer, Package, Wrench } from 'lucide-react';
import { GROUPS, TOOLS, FIX, NAMES, JOBS, STEPS, HOLDS, correctIds } from '../../lib/workshopChallenge';
import './workshop-challenge.css';

const SUBS = ['تعرف على العدد اليدوية', 'المفكات والمفاتيح', 'المناشير والمبارد', 'الملزمة والمشابك'];
const ICONS = [Package, Wrench, Hammer, Grip];
const STAGES = [['صندوق الأدوات','حط كل أداة في مجموعتها: اختر الأداة ثم اضغط المجموعة، أو اسحبها.'],['الربط والفك','اختر الأداة المناسبة لكل موقف.'],['القطع والتشكيل','اضغط الخطوات بالترتيب الصحيح.'],['أدوات التثبيت','اختر وسيلة التثبيت ثم الطريقة الصحيحة.']];

// Shows the real photo if present, otherwise only the name stays.
const Photo = ({ id }) => <img src={`/labs/challenge/${id}.jpg`} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />;

export default function WorkshopChallengeLab({ val, set }) {
  const sel = val.selected || [];
  const all = correctIds();
  const done = [1, 2, 3, 4].map((n) => all.filter((i) => i.startsWith(`s${n}:`)).every((i) => sel.includes(i)));
  const count = done.filter(Boolean).length;
  const [open, setOpen] = useState(null);
  const [tool, setTool] = useState(null);
  const [hint, setHint] = useState('');
  const has = (id) => sel.includes(id);
  const answer = (id, why) => {
    if (!all.includes(id)) return setHint(why);
    setHint('');
    if (!has(id)) set({ ...val, selected: [...sel, id] });
  };
  const drop = (t, g) => {
    if (!t) return;
    answer(`s1:${t}:${g}`, `${NAMES[t]} مش من أدوات ${GROUPS[g]}. فكر: بتعمل بيها إيه؟`);
    setTool(null);
  };
  const Choice = ({ id, why, children }) => <button type="button" className={has(id) ? 'wc-pick ok' : 'wc-pick'} onClick={() => answer(id, why)}>{children}</button>;
  const step = STEPS.findIndex((s, i) => !has(`s3:${i}:${s[0]}`));

  return (<div className="wc">
    <div className="wc-hazard" aria-hidden="true" />
    <div className="wc-brand">
      <div className="wc-name"><i aria-hidden="true"><Wrench size={18} /></i><span dir="ltr"><b>WORKSHOP LAB</b>AGRICULTURAL ENGINEERING</span></div>
      <em dir="ltr">LEVEL 01</em>
    </div>
    <header className="wc-hero">
      <span className="wc-code" dir="ltr">PRACTICAL CHALLENGE / 001</span>
      <h3>تحدي ورشة المهندس</h3>
      <p>أمامك مهمة صيانة. جهز أدواتك ونفذ خطوات العمل بشكل صحيح.</p>
    </header>

    <div className="wc-progress">
      <div><strong>مراحل المهمة</strong><small>{count} / 4 مكتملة</small></div>
      <div className="wc-meter" role="progressbar" aria-label="تقدم المهمة" aria-valuenow={count * 25} aria-valuemin="0" aria-valuemax="100">{done.map((d, i) => <i key={i} className={d ? 'on' : ''} />)}</div>
    </div>

    <nav className="wc-stages" aria-label="مراحل المهمة">{STAGES.map(([name], i) => {
      const locked = i > 0 && !done[i - 1];
      const Icon = ICONS[i];
      return (<button type="button" key={name} className={done[i] ? 'done' : ''} disabled={locked} aria-current={open === i ? 'step' : undefined} onClick={() => { setOpen(i); setHint(''); }}>
        <span className="wc-top"><b dir="ltr">0{i + 1}</b><Icon size={18} aria-hidden /></span><strong>{name}</strong><span>{SUBS[i]}</span><small>{done[i] ? '✓ تمت' : locked ? 'مقفولة' : 'ابدأ المرحلة'}</small>
      </button>);
    })}
    </nav>

    {open === null && count < 4 && <button type="button" className="wc-go" onClick={() => setOpen(count)}>{count ? 'كمّل التحدي' : 'ابدأ التحدي'}</button>}

    {open !== null && <section className="wc-board">
      <h4>{STAGES[open][0]}</h4><p>{STAGES[open][1]}</p>

      {open === 0 && <>
        <div className="wc-grid wc-tools">{TOOLS.filter((t) => !has(`s1:${t[0]}:${t[2]}`)).map(([id, name]) => (
          <button type="button" key={id} draggable className={tool === id ? 'wc-tool sel' : 'wc-tool'} aria-pressed={tool === id}
            onClick={() => setTool(id)} onDragStart={(e) => e.dataTransfer.setData('text', id)}><Photo id={id} />{name}</button>))}
        </div>
        <div className="wc-grid">{Object.entries(GROUPS).map(([g, label]) => (
          <button type="button" key={g} className="wc-bin" onClick={() => drop(tool, g)} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); drop(e.dataTransfer.getData('text'), g); }}>
            <b>{label}</b>{TOOLS.filter((t) => t[2] === g && has(`s1:${t[0]}:${g}`)).map((t) => <span key={t[0]}>{t[1]}</span>)}
          </button>))}
        </div></>}

      {open === 1 && JOBS.map(([q, text, , why]) => <div key={q} className="wc-job"><strong>{text}</strong>
        <div className="wc-grid">{FIX.map((t) => <Choice key={t} id={`s2:${q}:${t}`} why={why}><Photo id={t} />{NAMES[t]}</Choice>)}</div></div>)}

      {open === 2 && <>
        <ol className="wc-order">{STEPS.map((s, i) => <li key={s[0]} className={has(`s3:${i}:${s[0]}`) ? 'ok' : ''}>{has(`s3:${i}:${s[0]}`) ? s[1] : '؟'}</li>)}</ol>
        <div className="wc-grid">{[2, 0, 1].map((i) => STEPS[i]).filter((s) => !has(`s3:${STEPS.indexOf(s)}:${s[0]}`)).map((s) => (
          <button type="button" key={s[0]} className="wc-pick" onClick={() => answer(`s3:${step}:${s[0]}`, 'قبل الخطوة دي فيه حاجة لازم تتعمل. ابدأ بالأمان.')}>{s[1]}</button>))}
        </div></>}

      {open === 3 && HOLDS.map(([q, text, t, ways]) => <div key={q} className="wc-job"><strong>{text}</strong>
        <div className="wc-grid">{['vise', 'clamp'].map((x) => <Choice key={x} id={`s4:${q}:${x}`} why="الملزمة متثبتة في المنضدة، والمشبك خفيف ومتنقل."><Photo id={x} />{NAMES[x]}</Choice>)}</div>
        {has(`s4:${q}:${t}`) && <div className="wc-grid">{Object.entries(ways).map(([w, label]) => <Choice key={w} id={`s4:${q}:${w}`} why="القطعة لازم ما تتحركش وإيديك تفضل حرة.">{label}</Choice>)}</div>}
      </div>)}

      {hint && <p className="wc-hint" role="alert">{hint}</p>}
      {done[open] && open < 3 && <button type="button" className="wc-go" onClick={() => { setOpen(open + 1); setHint(''); }}>المرحلة التالية</button>}
    </section>}

    {count === 4 && <div className="wc-win" role="status"><h3>اكتملت المهمة!</h3><b>100%</b><p>أنهيت المراحل الأربع والجرار جاهز. لو لسه ما سلمتش المهمة، سلّمها من الزر تحت علشان تستلم العلم.</p></div>}
    <div className="wc-foot" dir="ltr">WORKSHOP TRAINING SIMULATION</div>
  </div>);
}
