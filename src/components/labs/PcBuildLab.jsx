import { useState } from 'react';
import { Check, Cpu, HardDrive, Plug } from 'lucide-react';
import './pc-build.css';

export default function PcBuildLab({ cfg, val, set }) {
  const [sel, setSel] = useState(null);
  const placed = val.placed || {};
  const used = new Set(Object.values(placed));
  const part = (id) => cfg.parts.find((p) => p.id === id);
  const icon = { cpu: Cpu, ssd: HardDrive, psu: Plug };
  const art = (p) => {
    const I = icon[p.id] || Cpu;
    return p.image ? <img src={p.image} alt="" /> : <I size={26} aria-hidden />;
  };
  const press = (z) => {
    const next = { ...placed };
    if (sel) { next[z] = sel; setSel(null); } else delete next[z];
    const order = (val.order || []).filter((x) => x !== z);
    if (next[z]) order.push(z);
    set({ placed: next, order });
  };
  const count = Object.keys(placed).length;

  return (
    <div className="pcb">
      <div className="pcb-bench">
        <span className="pcb-live">منصة التجميع</span>
        <div className="pcb-board" dir="ltr">
          <img src={cfg.board} alt="لوحة أم فارغة على طاولة التجميع" />
          {cfg.zones.map((z, i) => (
            <button type="button" key={z.id} style={{ left: `${z.x}%`, top: `${z.y}%` }}
              className={placed[z.id] ? 'full' : sel ? 'ready' : ''} onClick={() => press(z.id)}
              aria-label={`${z.label}: ${placed[z.id] ? part(placed[z.id]).name : 'فارغ'}`}>
              {placed[z.id] ? art(part(placed[z.id])) : i + 1}
            </button>
          ))}
        </div>
      </div>
      <div className="pcb-side">
        <h3>صندوق القطع</h3>
        <p>{sel ? `اضغط على مكان تركيب ${part(sel).name}` : 'اختر قطعة ثم اضغط على مكانها. لفك قطعة اضغط عليها.'}</p>
        <div className="pcb-tray">
          {cfg.parts.map((p) => (
            <button type="button" key={p.id} disabled={used.has(p.id)} aria-pressed={sel === p.id}
              onClick={() => setSel(sel === p.id ? null : p.id)}>
              <span className="pcb-art">{used.has(p.id) ? <Check size={22} aria-hidden /> : art(p)}</span>
              <span><b>{p.name}</b><small>{p.en}</small></span>
            </button>
          ))}
        </div>
        <ol className="pcb-slots">
          {cfg.zones.map((z) => <li key={z.id}>{z.label}: <b>{placed[z.id] ? part(placed[z.id]).name : 'فارغ'}</b></li>)}
        </ol>
        <progress max={cfg.zones.length} value={count} />
        <small>ركّبت {count} من {cfg.zones.length}</small>
      </div>
    </div>
  );
}
