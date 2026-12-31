import WorkshopChallengeLab from './WorkshopChallengeLab';
import { correctIds } from '../../lib/workshopChallenge';
import { useState } from 'react';
import ResponsiveImage from '../ResponsiveImage';
import { Cog, X } from 'lucide-react';
import { evalFormula } from '../../lib/labs';
import SolarPump from './SolarPump';
import GrainSilo from './GrainSilo';
import LivestockBarn from './LivestockBarn';
import TractorLab from './TractorLab';
import EngineLab from './EngineLab';
import FactoryTourLab from './FactoryTourLab';
import WaterCards from './WaterCards';
import PathFinderLab from './PathFinderLab';
import PcBuildLab from './PcBuildLab';
import WorkshopSafetyLab from './WorkshopSafetyLab';
import ExploreNetworkLab from './ExploreNetworkLab';
import TractorWorkshopLab from './TractorWorkshopLab';
import EngineeringDrawingLab from './EngineeringDrawingLab';

function ImageMatch({ cfg, val, set }) {
  return (<div className="lab-grid">{cfg.items.map((it, i) => (
    <div key={it.id} className="lab-item">
      {it.image_url && <ResponsiveImage src={it.image_url} alt={it.alt || ''} sizes="(max-width: 640px) 100vw, 360px" />}
      <label>الصورة {i + 1}: اختر الإجابة
        <select value={val[it.id] || ''} onChange={(e) => set({ ...val, [it.id]: e.target.value })}>
          <option value="">—</option>{cfg.options.map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
        </select></label>
    </div>))}</div>);
}

function DragDrop({ cfg, val, set }) {
  const [sel, setSel] = useState(null);
  const used = new Set(Object.values(val)); const pool = cfg.items.filter((i) => !used.has(i.id));
  const without = (id) => { const n = { ...val }; for (const k in n) if (n[k] === id) delete n[k]; return n; };
  const place = (slot, item) => { if (!item) return; const n = without(item); n[slot] = item; set(n); setSel(null); };
  const text = (id) => cfg.items.find((i) => i.id === id)?.text;
  return (<div>
    <p className="muted">اسحب العنصر إلى مكانه، أو اضغط العنصر ثم اضغط «ضع هنا».</p>
    <div className="pool" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); set(without(e.dataTransfer.getData('text'))); }}>
      {pool.length === 0 && <span className="muted">وضعت كل العناصر</span>}
      {pool.map((i) => <button type="button" key={i.id} draggable onDragStart={(e) => e.dataTransfer.setData('text', i.id)}
        className={`drag ${sel === i.id ? 'sel' : ''}`} aria-pressed={sel === i.id} onClick={() => setSel(sel === i.id ? null : i.id)}>{i.text}</button>)}
    </div>
    <ol className="slots">{cfg.slots.map((s) => (
      <li key={s.id} className="slot" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); place(s.id, e.dataTransfer.getData('text')); }}>
        <span>{s.label}</span>
        {val[s.id]
          ? <button type="button" className="drag" onClick={() => { const n = { ...val }; delete n[s.id]; set(n); }}>{text(val[s.id])} <X size={14} aria-label="إعادة العنصر" /></button>
          : <button type="button" className="btn ghost" disabled={!sel} onClick={() => place(s.id, sel)}>ضع هنا</button>}
      </li>))}</ol></div>);
}

function Scene({ cfg, val, set }) {
  const [act, setAct] = useState(null); const found = val.found || [];
  const open = (p) => { setAct(p); if (!found.includes(p.id)) set({ ...val, found: [...found, p.id] }); };
  return (<div>
    <p className="muted">اضغط على النقاط واكتشف أجزاء المكان: <bdi>{found.length}/{cfg.spots.length}</bdi></p>
    <div className="scene"><ResponsiveImage src={cfg.image_url} alt="صوبة زراعية من الداخل" sizes="(max-width: 900px) 100vw, 720px" />
      {cfg.spots.map((p, i) => <button type="button" key={p.id} className={found.includes(p.id) ? 'seen' : ''} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={`اكتشف النقطة ${i + 1}`} onClick={() => open(p)}>{found.includes(p.id) ? '✓' : i + 1}</button>)}
    </div>
    <div className="note-ok" role="status">{act ? <><strong>{act.name}:</strong> {act.info}</> : 'ابدأ بأي نقطة.'}</div></div>);
}

function MultipleChoice({ cfg, val, set }) {
  if (cfg.scene === 'workshop_challenge') return <WorkshopChallengeLab val={val} set={set} />;
  const sel = val.selected;
  const toggle = (id) => set({ ...val, selected: cfg.multiple ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : [id] });
  const solar = cfg.scene === 'solar_pump';
  const grain = cfg.scene === 'grain_silo';
  const livestock = cfg.scene === 'livestock';
  const locked = solar ? !val.pump : livestock ? (val.matched?.length || 0) < 4 : cfg.spots && (val.found?.length || 0) < cfg.spots.length;
  const question = (<fieldset className="opts" disabled={locked}><legend className="muted">{solar ? 'ما مصدر الكهرباء التي شغلت الطلمبة؟' : grain ? 'وصلت شحنة القمح إلى المخزن، لكن حساس الرطوبة يشير إلى ارتفاع الرطوبة داخل الحبوب. ما التصرف الأنسب؟' : livestock ? 'لاحظت ارتفاع درجة الحرارة داخل المنشأة، وأصبحت الحيوانات تعاني من الإجهاد الحراري. ما العنصر الذي يجب الانتباه إليه أولا؟' : cfg.spots ? 'التحدي: ما الجزء المسؤول عن حماية النباتات وتوفير بيئة نمو مناسبة؟' : cfg.multiple ? 'اختر كل الإجابات الصحيحة' : 'اختر إجابة واحدة'}</legend>
    {cfg.options.map((o) => <label key={o.id} className="inline"><input type={cfg.multiple ? 'checkbox' : 'radio'} name="mc" checked={sel.includes(o.id)} onChange={() => toggle(o.id)} />{o.text}</label>)}</fieldset>);
  if (solar) return <><SolarPump val={val} set={set} />{question}</>;
  if (grain) return <><GrainSilo cfg={cfg} val={val} set={set} />{question}</>;
  if (livestock) return <><LivestockBarn val={val} set={set} />{question}</>;
  return cfg.spots ? <><Scene cfg={cfg} val={val} set={set} />{question}</> : question;
}

function Calc({ cfg, val, set }) {
  return (<label>الناتج {cfg.decimals != null && cfg.decimals !== '' && <small className="muted">(قرب إلى {cfg.decimals} منازل عشرية)</small>}
    <span className="row calc"><input dir="ltr" inputMode="decimal" value={val.value} onChange={(e) => set({ value: e.target.value })} />
      {cfg.unit && <bdi className="chip">{cfg.unit}</bdi>}</span></label>);
}

function Diagnosis({ cfg, val, set }) {
  const pick = (k, list, title) => list?.length > 0 && (<fieldset className="opts"><legend>{title}</legend>
    {list.map((o) => <label key={o.id} className="inline"><input type="radio" name={k} checked={val[k] === o.id} onChange={() => set({ ...val, [k]: o.id })} />{o.text}</label>)}</fieldset>);
  return (<div>
    {cfg.image_url && <ResponsiveImage className="cover" src={cfg.image_url} alt="" sizes="(max-width: 900px) 100vw, 720px" />}
    {cfg.symptoms?.length > 0 && <><h4>الأعراض</h4><ul>{cfg.symptoms.map((s) => <li key={s.id}>{s.text}</li>)}</ul></>}
    {cfg.measurements?.length > 0 && <><h4>القياسات</h4><table className="tbl"><tbody>{cfg.measurements.map((m) => <tr key={m.id}><td>{m.label}</td><td><bdi>{m.value}</bdi></td></tr>)}</tbody></table></>}
    {pick('diagnosis', cfg.diagnoses, 'ما التشخيص الأرجح؟')}{pick('fix', cfg.fixes, 'ما الإجراء المناسب؟')}</div>);
}

function Simulation({ cfg, val, set }) {
  const c0 = cfg.controls[0]; const ratio = c0 ? (val[c0.id] - c0.min) / ((c0.max - c0.min) || 1) : 0;
  return (<div>
    {cfg.instruction && <p>{cfg.instruction}</p>}
    <Cog className="spin" size={40} aria-hidden style={{ animationDuration: `${(3 - 2.5 * ratio).toFixed(2)}s` }} />
    {cfg.controls.map((c) => (<label key={c.id} className="sim-ctl"><span>{c.label}: <bdi>{val[c.id]} {c.unit}</bdi></span>
      <input type="range" min={c.min} max={c.max} step={c.step || 1} value={val[c.id]} onChange={(e) => set({ ...val, [c.id]: Number(e.target.value) })} /></label>))}
    <div className="sim-out" role="status">{cfg.outputs.map((o) => { const v = evalFormula(o.formula, val);
      return <div key={o.id} className="sim-card"><small>{o.label}</small><strong><bdi>{Number.isNaN(v) ? '—' : v.toFixed(o.decimals ?? 2)} {o.unit}</bdi></strong></div>; })}</div></div>);
}

function Hotspots({ cfg, val, set }) {
  const [act, setAct] = useState(cfg.prompts[0]?.id);
  const put = (x, y) => set({ ...val, [act]: { x: +Math.min(100, Math.max(0, x)).toFixed(2), y: +Math.min(100, Math.max(0, y)).toFixed(2) } });
  if (cfg.theme === 'workshop') {
    const mark = (tile, x, y) => put((tile % 2) * 50 + x * .5, Math.floor(tile / 2) * 50 + y * .5);
    const tileKey = (e, tile) => {
      const delta = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
      if (!delta && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const p = val[act];
      const same = p && Math.min(1, Math.floor(p.x / 50)) === tile % 2 && Math.min(1, Math.floor(p.y / 50)) === Math.floor(tile / 2);
      const x = same ? (p.x - (tile % 2) * 50) * 2 : 50;
      const y = same ? (p.y - Math.floor(tile / 2) * 50) * 2 : 50;
      mark(tile, Math.min(99, Math.max(1, x + (delta?.[0] || 0))), Math.min(99, Math.max(1, y + (delta?.[1] || 0))));
    };
    return <div>
      <fieldset className="opts"><legend>اختر المطلوب ثم حدد موضعه في إحدى الصور</legend>
        {cfg.prompts.map(p => <label key={p.id} className="inline"><input type="radio" name="hs" checked={act === p.id} onChange={() => setAct(p.id)} />{p.text}{val[p.id] && ' ✓'}</label>)}
      </fieldset>
      <div className="workshop-scenes">
        {[0, 1, 2, 3].map(tile => <div key={tile} className="workshop-scene">
          <span>المشهد {tile + 1}</span>
          <div className="workshop-tile" role="application" tabIndex={0} aria-label={`الصورة ${tile + 1}، استخدم الأسهم لتحديد الموضع`}
            style={{ backgroundImage: `url("${cfg.image_url}")`, backgroundPosition: `${(tile % 2) * 100}% ${Math.floor(tile / 2) * 100}%` }}
            onClick={e => { const r = e.currentTarget.getBoundingClientRect(); mark(tile, (e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100); }}
            onKeyDown={e => tileKey(e, tile)}>
            {cfg.prompts.map((p, i) => {
              const v = val[p.id];
              if (!v || Math.min(1, Math.floor(v.x / 50)) !== tile % 2 || Math.min(1, Math.floor(v.y / 50)) !== Math.floor(tile / 2)) return null;
              return <span key={p.id} className={`pin ${act === p.id ? 'on' : ''}`} style={{ left: `${(v.x - (tile % 2) * 50) * 2}%`, top: `${(v.y - Math.floor(tile / 2) * 50) * 2}%` }}>{i + 1}</span>;
            })}
          </div>
        </div>)}
      </div>
    </div>;
  }
  const click = (e) => { const r = e.currentTarget.getBoundingClientRect(); put(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100); };
  const key = (e) => { const p = val[act] || { x: 50, y: 50 }; const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
    if (d) { e.preventDefault(); put(p.x + d[0], p.y + d[1]); } };
  return (<div>
    <fieldset className="opts"><legend>اختر المطلوب ثم اضغط على مكانه في الصورة (أو استخدم الأسهم)</legend>
      {cfg.prompts.map((p) => <label key={p.id} className="inline"><input type="radio" name="hs" checked={act === p.id} onChange={() => setAct(p.id)} />{p.text}{val[p.id] && ' ✓'}</label>)}</fieldset>
    <div className="hs-wrap" tabIndex={0} onClick={click} onKeyDown={key} role="application" aria-label="الصورة التفاعلية">
      <ResponsiveImage src={cfg.image_url} alt="" draggable={false} sizes="(max-width: 900px) 100vw, 720px" />
      {cfg.prompts.map((p, i) => val[p.id] && <span key={p.id} className={`pin ${act === p.id ? 'on' : ''}`} style={{ left: `${val[p.id].x}%`, top: `${val[p.id].y}%` }}>{i + 1}</span>)}
    </div></div>);
}

function Receiving({ cfg, val, set }) {
  const groups = cfg.groups || [];
  const decisions = val.decisions || {};
  const chosen = groups.filter((g) => decisions[g.id]).length;
  const pick = (gid, oid) => set({ ...val, decisions: { ...decisions, [gid]: oid } });
  return (<div>
    <p className="muted">اختر قرارا مناسبا لكل مجموعة من مجموعات الشحنة، ثم احسب الكمية التي يمكن قبولها <b>مباشرة</b> للتصنيع.</p>
    <div className="recv">
      {groups.map((g, i) => (<fieldset className="recv-group" key={g.id}>
        <legend><span className="recv-n">{i + 1}</span>{g.title} <bdi className="chip">{g.weight} كجم</bdi></legend>
        <div className="recv-opts">
          {g.options.map((o) => (<label key={o.id} className="recv-opt">
            <input type="radio" name={`recv-${g.id}`} checked={decisions[g.id] === o.id} onChange={() => pick(g.id, o.id)} />
            <span>{o.text}</span>
          </label>))}
        </div>
      </fieldset>))}
    </div>
    <label className="field recv-answer">
      الكمية المقبولة مباشرة (كجم)
      <span className="row calc"><input dir="ltr" inputMode="numeric" value={val.value ?? ''} onChange={(e) => set({ ...val, value: e.target.value })} />
        <bdi className="chip">{cfg.unit || 'كجم'}</bdi></span>
    </label>
    <p className="muted" style={{ margin: '8px 0 0' }}>تم اختيار {chosen} من {groups.length} مجموعات.</p>
  </div>);
}

// init: starting state; out: state -> response sent to submit_lab
export const WIDGETS = {
  pcbuild: { C: PcBuildLab, init: () => ({ matches: {} }), out: (v) => ({ matches: v.matches || {} }),
    canSend: (v) => Object.values(v.matches || {}).filter(Boolean).length === 12,
    done: () => ({ matches: {'q1': 'mb', 'q2': 'cpu', 'q3': 'ram', 'q4': 'os', 'q5': 'storage', 'q6': 'app', 'c1': 'hw', 'c2': 'sw', 'c3': 'hw', 'c4': 'sw', 'c5': 'hw', 'c6': 'sw'} }) },
  image_match: { C: ImageMatch, init: () => ({}), out: (v) => v },
  drag_drop: { C: DragDrop, init: () => ({}), out: (v) => v },
  multiple_choice: { C: MultipleChoice, init: () => ({ selected: [] }), out: (v) => v,
    canSend: (v, c) => c.scene !== 'workshop_challenge' || v.selected.length === correctIds().length,
    sendLabel: (c) => (c.scene === 'workshop_challenge' ? 'سلم المهمة واستلم العلم' : undefined),
    done: (c, v) => (c.scene === 'workshop_challenge' ? { selected: correctIds() } : c.scene === 'solar_pump' ? { ...v, hour: 12, pump: true }
      : c.scene === 'livestock' ? { ...v, matched: ['cows', 'sheep', 'poultry', 'goats'] }
      : c.spots ? { ...v, found: c.spots.map((x) => x.id) } : v) },
  calc: { C: Calc, init: () => ({ value: '' }), out: (v) => v },
  diagnosis: { C: Diagnosis, init: () => ({}), out: (v) => v },
  simulation: { C: Simulation, init: (c) => Object.fromEntries(c.controls.map((x) => [x.id, x.def ?? x.min])), out: (v) => ({ values: v }) },
  hotspots: { C: Hotspots, init: () => ({}), out: (v) => v },
  tractor: { C: TractorLab, init: () => ({ tractor: null, parts: [], order: [], word: [], selected: [] }),
    out: (v) => ({ ...v, word: (v.word || []).join(''), parts: v.parts || [], order: v.order || [], selected: v.selected || [] }),
    done: (c, v) => ({ ...v, tractor: v.tractor || 'medium', parts: ['engine', 'clutch', 'gearbox', 'wheels'],
      order: ['engine', 'clutch', 'gearbox', 'differential', 'wheels'], word: v.word || [], selected: v.selected || [] }) },
  engine: { C: EngineLab, init: () => ({ parts: [], challenge: '' }),
    out: (v) => ({ parts: v.parts || [], challenge: v.challenge || '' }),
    done: (c, v) => ({ ...v, _done: true, parts: ['piston', 'cylinder', 'rod', 'crankshaft'] }) },
  receiving: { C: Receiving, init: () => ({ decisions: {}, value: '' }),
    out: (v) => ({ decisions: v.decisions || {}, value: v.value ?? '' }) },
  factory: { C: FactoryTourLab, init: () => ({ visited: [], mini: {}, order: [], faults: {} }),
    out: (v) => ({ visited: v.visited || [], mini: v.mini || {}, order: v.order || [], faults: v.faults || {} }),
    done: (c, v) => {
      const st = c.stations || [];
      return { ...v, _done: true,
        visited: st.map((s) => s.id),
        mini: Object.fromEntries(st.map((s) => [s.id, s.id])),
        order: (v.order || []).length === st.length ? v.order : st.map((s) => s.id),
        faults: v.faults || {} };
    } },
  watercards: { C: WaterCards, init: (c) => ({ phase: 'intro', round: 0, lives: c?.lives || 3, firsts: {}, reveal: null }),
    out: (v) => ({ firsts: v.firsts || {} }),
    canSend: (v) => v.phase === 'won',
    done: (c, v) => ({ ...v, phase: 'won', reveal: null, _done: true }) },
  // اختبار ميول بلا إجابة صحيحة: يرسل بعد عرض النتيجة، ويظل قابلا للإعادة حتى بعد إنجاز المهمة.
  pathfinder: { C: PathFinderLab, init: (c) => ({ phase: 'welcome', idx: 0, answers: Array((c?.questions || []).length).fill(null) }),
    out: (v) => ({ answers: v.answers || [] }),
    canSend: (v) => v.phase === 'results' && (v.answers || []).length > 0 && v.answers.every((a) => Number.isInteger(a)),
    sendLabel: 'سجل النتيجة وأكمل المهمة', doneLabel: 'تم تسجيل نتيجتك', replayable: true,
    done: (c, v) => ({ ...v, _done: true }) },
  workshop_safety: {
    C: WorkshopSafetyLab,
    init: () => ({ inspect: {}, ppe: {}, emergency: {} }),
    out: (v) => ({
      inspect: v.inspect || {},
      ppe: v.ppe || {},
      emergency: v.emergency || {},
    }),
    canSend: (v) => {
      const i = Object.values(v.inspect || {}).filter((p) => p?.scene).length;
      const p = Object.values(v.ppe || {}).filter(Boolean).length;
      const e = Object.values(v.emergency || {}).filter(Boolean).length;
      return i >= 4 && p >= 5 && e >= 4;
    },
    sendLabel: 'التحقق النهائي وإصدار العلم',
    done: (c, v) => ({ ...v, _done: true }),
  },
  explore_network: {
    C: ExploreNetworkLab,
    init: (c) => ({
      devices: { slots: {}, functions: {} },
      ip: {},
      route: { order: (c?.route?.steps || []).map((s) => s.id), packets: '' },
      problem: {},
      final: {},
    }),
    out: (v) => ({
      devices: { slots: v.devices?.slots || {}, functions: v.devices?.functions || {} },
      ip: v.ip || {},
      route: { order: v.route?.order || [], packets: v.route?.packets || '' },
      problem: v.problem || {},
      final: v.final || {},
    }),
    canSend: (v) => {
      const filled = (obj, n) => Object.values(obj || {}).filter((x) => typeof x === 'string' && x).length >= n;
      return filled(v.devices?.slots, 4)
        && filled(v.devices?.functions, 4)
        && filled(v.ip, 2)
        && (v.route?.order || []).length === 3
        && !!v.route?.packets
        && !!v.problem?.first_check
        && filled(v.final, 4);
    },
    sendLabel: 'التحقق النهائي وإصدار العلم',
    done: (c, v) => ({ ...v, _done: true }),
  },
  tractor_workshop: {
    C: TractorWorkshopLab,
    init: (c) => ({
      mode: c?.mode || 'breakdown_report',
      explored: [],
      matching: {},
      inspected: [],
      diagnosis: { cause: '', reason: '' },
      repair: { removed: '', installed: '' },
      safetyAck: false,
      step: 1,
    }),
    out: (v) => (v?.mode === 'engine_intro'
      ? { mode: 'engine_intro', explored: v.explored || [], matching: v.matching || {} }
      : {
        mode: 'breakdown_report',
        inspected: v?.inspected || [],
        diagnosis: v?.diagnosis || {},
        repair: v?.repair || {},
        safety_ack: !!v?.safetyAck,
      }),
    canSend: (v, c) => {
      if (v?.mode === 'engine_intro') {
        const comps = c?.components || [];
        const items = c?.matching_items || [];
        return comps.length > 0
          && comps.every((x) => (v.explored || []).includes(x.id))
          && items.length > 0
          && items.every((it) => typeof v.matching?.[it.id] === 'string' && v.matching[it.id] !== '');
      }
      const spots = c?.scene?.spots || [];
      const need = spots.length || 3;
      return Number(v?.step) === 5
        && (v?.inspected || []).length >= need
        && !!v?.diagnosis?.cause
        && !!v?.diagnosis?.reason
        && !!v?.repair?.installed
        && !!v?.safetyAck;
    },
    sendLabel: (c, v) => (v?.mode === 'engine_intro' ? 'تسليم إجابات المطابقة' : 'تسليم تقرير العمل'),
    doneLabel: 'تم إكمال المهمة',
    done: (c, v) => {
      if (v?.mode === 'engine_intro') {
        const comps = c?.components || [];
        return {
          ...v,
          _done: true,
          explored: comps.length ? comps.map((x) => x.id) : (v.explored || []),
        };
      }
      const spots = c?.scene?.spots || [];
      return {
        ...v,
        _done: true,
        step: 5,
        inspected: spots.length ? spots.map((s) => s.id) : (v?.inspected || []),
        diagnosis: v?.diagnosis?.cause && v?.diagnosis?.reason
          ? v.diagnosis
          : { cause: 'fuel_filter', reason: 'clogged' },
        repair: v?.repair?.installed
          ? v.repair
          : { removed: c?.repair?.old?.id || 'old_fuel_filter', installed: c?.repair?.new?.id || 'new_fuel_filter' },
        safetyAck: true,
      };
    },
  },
  engineering_drawing: {
    C: EngineeringDrawingLab,
    init: () => ({ tools: {}, lines: {}, shapes: {}, board: {} }),
    out: (v) => ({
      tools: v?.tools || {},
      lines: v?.lines || {},
      shapes: v?.shapes || {},
      board: v?.board || {},
    }),
    canSend: (v, c) => {
      const filled = (obj, n) => Object.values(obj || {}).filter((x) => typeof x === 'string' && x).length >= n;
      const lineDone = (item) => !!item
        && typeof item.tool === 'string' && !!item.tool
        && [item.x1, item.y1, item.x2, item.y2].every((n) => Number.isFinite(n));
      const nTools = (c?.tool_tasks || []).length || 5;
      const nLines = (c?.line_tasks || []).length || 3;
      const nShapes = (c?.shape_tasks || []).length || 3;
      const nBoard = (c?.board?.items || []).length || 4;
      const lines = Object.values(v?.lines || {});
      const shapes = Object.values(v?.shapes || {});
      return filled(v?.tools, nTools)
        && lines.length >= nLines && lines.every(lineDone)
        && shapes.length >= nShapes && shapes.every(lineDone)
        && filled(v?.board, nBoard);
    },
    sendLabel: 'التحقق النهائي وإصدار العلم',
    done: (c, v) => ({ ...v, _done: true }),
  },
};
