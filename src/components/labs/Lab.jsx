import { Check, Lightbulb, Trophy } from 'lucide-react';
import { WIDGETS } from './widgets';
import { LAB_TYPES } from '../../lib/labs';
import FlagBox from '../FlagBox';
import brandLogo from '../../assets/logo.png';
import './lab-studio.css';

export const labInit = (task) => WIDGETS[task.lab_type]?.init(task.lab_config);

export default function LabConsole({ task, solved, val, set, res, busy, onSend }) {
  const W = WIDGETS[task.lab_type];
  if (!W) return <p className="err">نوع المختبر غير مدعوم.</p>;
  const flagReady = !solved && !!res?.ok && !!res?.flag;
  const sendLabel = typeof W.sendLabel === 'function' ? W.sendLabel(task.lab_config, val) : W.sendLabel;
  return (
    <section className={'lab-box lab-studio' + (task.lab_type === 'pcbuild' ? ' lab-pcb' : '') + (task.lab_type === 'workshop_safety' ? ' lab-wslab' : '') + (task.lab_type === 'explore_network' ? ' lab-enlab' : '') + (task.lab_type === 'tractor_workshop' ? ' lab-twlab' : '') + (task.lab_type === 'engineering_drawing' ? ' lab-edlab' : '') + (task.lab_config?.theme === 'workshop' ? ' lab-workshop' : '') + (task.lab_config?.scene === 'workshop_challenge' ? ' lab-challenge' : '')} dir="rtl" aria-label="المختبر التفاعلي">
      <header className="studio-header">
        <div className="studio-mark" aria-hidden="true"><img src={brandLogo} alt="" width="36" height="36" /></div>
        <div className="studio-heading">
          <h2>{task.lab_config?.scene === 'workshop_challenge' ? 'تحدي ورشة المهندس' : LAB_TYPES[task.lab_type]}</h2>
          <div className="studio-status" role="status">
            <span className={'studio-dot' + (solved || flagReady ? ' complete' : '')} aria-hidden="true" />
            {solved ? 'المختبر مكتمل' : flagReady ? 'ظهر العلم — انسخه وأدخله في المهمة' : 'المختبر جاهز للتجربة'}
          </div>
        </div>
        <span className="studio-xp"><Trophy size={15} aria-hidden /> <bdi>{task.points} XP</bdi></span>
      </header>
      <div className="lbody studio-body">
        {solved && <div className="note-ok" role="status"><strong><Check size={17} aria-hidden /> تم حل هذا المختبر.</strong> {task.lab_config?.flag ? 'تم قبول العلم وإكمال الجزء العملي.' : ''}</div>}
        <fieldset className="lab-fs" disabled={(solved || flagReady) && !W.replayable}>
          <W.C cfg={task.lab_config} val={solved ? W.done?.(task.lab_config, val) ?? val : val} set={set} taskId={task.id} res={res} />
        </fieldset>
        {task.lab_config?.theme === 'workshop' && task.lab_config?.credit_url === '/labs/workshop-credits.html' &&
          <a className="workshop-credits" href="/labs/workshop-credits.html" target="_blank" rel="noopener noreferrer">مصادر الصور وتراخيصها</a>}
        {task.hint && <details className="studio-hint"><summary><Lightbulb size={17} aria-hidden /> تلميح للإجابة</summary><p>{task.hint}</p></details>}
        <div className="studio-actions">
          {solved ? <span className="btn solved-btn"><Check size={16} aria-hidden /> {W.doneLabel || 'إجابة صحيحة'}</span>
            : flagReady ? <span className="btn solved-btn"><Check size={16} aria-hidden /> تم فتح العلم — انسخه للإجابة</span>
            : <button className="btn" onClick={() => onSend(task, W.out(val))} disabled={busy || (W.canSend && !W.canSend(val, task.lab_config))}>{busy ? 'جار التحقق…' : sendLabel || 'تحقق من الإجابة'}</button>}
        </div>
        {res && <p role="status" className={`fb ${res.ok ? 'good' : 'bad'}`}>{res.text}</p>}
        {res?.flag && <FlagBox flag={res.flag} />}
        {res?.ok && res.explanation && <div className="note-ok" role="status"><strong>الشرح:</strong> {res.explanation}</div>}
      </div>
    </section>
  );
}
