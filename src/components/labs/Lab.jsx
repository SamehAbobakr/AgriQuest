import { Check } from 'lucide-react';
import { WIDGETS } from './widgets';
import { LAB_TYPES } from '../../lib/labs';

export const labInit = (task) => WIDGETS[task.lab_type]?.init(task.lab_config);

// The interactive part of a lab. Lives in the right-hand console; state is owned by the Room page.
export default function LabConsole({ task, solved, val, set, res, busy, onSend }) {
  const W = WIDGETS[task.lab_type];
  if (!W) return <p className="err">نوع اللاب غير مدعوم.</p>;
  return (<div className="lab-box">
    <div className="lh">{LAB_TYPES[task.lab_type]} <span className="chip">{task.points} XP</span></div>
    <div className="lbody">
      {solved && <div className="note-ok" role="status"><strong>✓ تم حل هذا المختبر.</strong> أُدخل العلم في خانة الإجابة بالمهمة.</div>}
      <fieldset className="lab-fs" disabled={solved}><W.C cfg={task.lab_config} val={solved ? W.done?.(task.lab_config, val) ?? val : val} set={set} /></fieldset>
      {task.hint && <details style={{ marginTop: 12 }}><summary>💡 تلميح للإجابة</summary><p className="muted">{task.hint}</p></details>}
      <div className="row" style={{ marginTop: 16 }}>
        {solved ? <span className="btn solved-btn"><Check size={16} aria-hidden /> إجابة صحيحة</span> : <button className="btn" onClick={() => onSend(task, W.out(val))} disabled={busy}>{busy ? 'جار التحقق…' : 'تحقق من الإجابة'}</button>}
      </div>
      {res && <p role="status" className={`fb ${res.ok ? 'good' : 'bad'}`}>{res.text}</p>}
      {res?.flag && <div className="note-ok" role="status"><strong>🚩 العلم:</strong> <bdi dir="ltr" style={{ fontFamily: 'var(--mono)', userSelect: 'all' }}>{res.flag}</bdi> <button type="button" className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(res.flag)}>نسخ</button></div>}
      {res?.ok && res.explanation && <div className="note-ok" role="status"><strong>الشرح:</strong> {res.explanation}</div>}
    </div>
  </div>);
}
