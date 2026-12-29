import { useState } from 'react';
import { HOLDS, NAMES } from '../../lib/workshopChallenge';
import { PHOTOS } from '../../lib/workshopPhotos';

const WHY_TOOL = {
  bench: 'البرد محتاج ضغط ودفع: لازم تثبيت في المنضدة نفسها.',
  pair: 'عاوز أداة خفيفة تضم القطعتين مع بعض في أي مكان.',
};

export default function WorkshopHoldStage({ has, answer }) {
  return HOLDS.map(([q, title, tool], n) => <Job key={q} q={q} n={n} title={title} tool={tool} has={has} answer={answer} />);
}

function Job({ q, n, title, tool, has, answer }) {
  const bench = q === 'bench';
  const goal = bench ? 'near' : 'align';
  const picked = has(`s4:${q}:${tool}`);
  const solved = has(`s4:${q}:${goal}`);
  const [pos, setPos] = useState(bench ? 70 : 34); // bench: how far the part sticks out; pair: offset between plates
  const [byHand, setByHand] = useState(false);
  const [shake, setShake] = useState(0);
  const value = solved ? (bench ? 15 : 0) : pos;

  const test = () => {
    let id = `s4:${q}:${goal}`;
    let why = '';
    if (bench && value > 25) { id = 's4:bench:far'; why = 'القطعة بتهتز! الجزء البارز طويل، قرّبه من الفكين.'; }
    else if (bench && value < 5) { id = 's4:bench:hidden'; why = 'الجزء المطلوب برده مستخبي بين الفكين. طلّعه سنة.'; }
    else if (!bench && byHand) { id = 's4:pair:hand'; why = 'القطعة اللي في إيدك اتزحلقت. خلّي إيديك حرة.'; }
    else if (!bench && Math.abs(value) > 3) { id = 's4:pair:off'; why = 'الثقبين مش على بعض. طابق القطعتين قبل الربط.'; }
    if (why) setShake((s) => s + 1);
    answer(id, why);
  };

  return (
    <article className={solved ? 'wh ok' : 'wh'}>
      <h5><b>{n + 1}</b>{title}</h5>
      <div className="wh-tools" role="group" aria-label="وسيلة التثبيت">
        {['vise', 'clamp'].map((x) => (
          <button type="button" key={x} className={picked && x === tool ? 'ok' : ''} aria-pressed={picked && x === tool}
            onClick={() => answer(`s4:${q}:${x}`, WHY_TOOL[q])}>
            <img src={PHOTOS[x]} alt="" loading="lazy" /><span>{NAMES[x]}</span>
          </button>))}
      </div>

      {picked && <>
        <div className="wh-scene" aria-hidden="true">
          <div key={shake} className={shake && !solved ? 'wh-rig shake' : 'wh-rig'}>
            {bench ? <>
              <i className="wh-part" style={{ height: 46 + value, bottom: 40 }} />
              <i className="wh-jaw l" /><i className="wh-jaw r" /><i className="wh-screw" />
            </> : <>
              <i className="wh-plate low" />
              <i className="wh-plate up" style={{ transform: `translateX(${value}px)` }} />
              <i className={byHand ? 'wh-hand' : 'wh-clamp'}>{byHand ? '✋' : ''}</i>
            </>}
          </div>
        </div>

        {!solved && <>
          <label className="wh-range">
            {bench ? 'اضبط بروز القطعة فوق الفكين' : 'حرّك القطعة العلوية لحد ما الثقبين ينطبقوا'}
            <input type="range" dir="ltr" min={bench ? 0 : -40} max={bench ? 90 : 40} value={pos} onChange={(e) => setPos(+e.target.value)} />
          </label>
          {!bench && <label className="wh-check"><input type="checkbox" checked={byHand} onChange={(e) => setByHand(e.target.checked)} /> أمسك القطعة التانية بإيدي بدل المشبك</label>}
          <button type="button" className="wc-go" onClick={test}>{bench ? 'اربط وجرّب البرد' : 'اربط وجرّب الشغل'}</button>
        </>}
        {solved && <p className="wh-done" role="status">{bench ? '✓ القطعة ثابتة وقريبة من الفكين: برد من غير اهتزاز.' : '✓ القطعتين متطابقين ومربوطين، وإيديك الاتنين فاضيين.'}</p>}
      </>}
    </article>
  );
}
