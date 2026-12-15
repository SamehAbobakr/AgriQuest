const LEVELS = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4);
const iso = (d) => d.toISOString().slice(0, 10);
// 53 weeks x 7 days ending today (today comes from the server, in the learner's own time zone)
import { useEffect, useRef } from 'react';
export default function Heatmap({ data }) {
  const box = useRef(null);
  useEffect(() => { const el = box.current; if (el) el.scrollLeft = el.scrollWidth; }, [data?.today]); // open on the most recent weeks
  const map = new Map((data.days || []).map((d) => [d.day, d]));
  const end = new Date(`${data.today}T00:00:00Z`); const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - end.getUTCDay() - 52 * 7);
  const cells = []; const months = []; let lastM = -1;
  for (let w = 0; w < 53; w++) {
    const first = new Date(start); first.setUTCDate(start.getUTCDate() + w * 7);
    const m = first.getUTCMonth();
    if (m !== lastM && first <= end) { lastM = m; months.push(<span key={w} style={{ gridColumn: w + 1 }}>{first.toLocaleDateString('ar-EG', { month: 'short', timeZone: 'UTC' })}</span>); }
  }
  for (let i = 0; i < 53 * 7; i++) {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); const k = iso(d);
    if (d > end) { cells.push(<span key={k} className="hm-cell none" />); continue; }
    const n = map.get(k)?.actions || 0;
    cells.push(<span key={k} className={`hm-cell l${LEVELS(n)}`} title={`${k}: ${n} مهمة`} />);
  }
  const active = (data.days || []).length;
  return (<div className="hm-box" ref={box}><div className="hm-in" dir="ltr">
    <div className="hm-months" aria-hidden>{months}</div>
    <div className="hm" role="img" aria-label={`${active} يوم نشاط خلال آخر سنة`}>{cells}</div>
    <p className="muted hm-legend" aria-hidden>أقل <span className="hm-cell l0" /><span className="hm-cell l1" /><span className="hm-cell l2" /><span className="hm-cell l3" /><span className="hm-cell l4" /> أكثر</p>
  </div></div>);
}
