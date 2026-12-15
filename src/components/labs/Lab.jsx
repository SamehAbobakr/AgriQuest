import { WIDGETS } from './widgets';
import { LAB_TYPES } from '../../lib/labs';

export const labInit = (task) => WIDGETS[task.lab_type]?.init(task.lab_config);

// The interactive part of a lab. Lives in the right-hand console; state is owned by the Room page.
export default function LabConsole({ task, val, set, res, busy, onSend }) {
  const W = WIDGETS[task.lab_type];
  if (!W) return <p className="err">نوع اللاب غير مدعوم.</p>;
  return (<div className="lab-box">
    <div className="lh">{LAB_TYPES[task.lab_type]} <span className="chip">{task.points} XP</span></div>
    <div className="lbody">
      <W.C cfg={task.lab_config} val={val} set={set} />
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" onClick={() => onSend(task, W.out(val))} disabled={busy}>{busy ? 'جارٍ التحقق…' : 'تحقق من الإجابة'}</button>
      </div>
      {res && <p role="status" className={`fb ${res.ok ? 'good' : 'bad'}`}>{res.text}</p>}
      {res?.ok && res.explanation && <div className="note-ok" role="status"><strong>الشرح:</strong> {res.explanation}</div>}
    </div>
  </div>);
}
