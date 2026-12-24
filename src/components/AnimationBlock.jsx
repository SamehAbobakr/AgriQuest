import { useMemo, useState } from 'react';
import { Film, RotateCcw } from 'lucide-react';
import { buildAnimationDoc, normalizeAnimation } from '../lib/animationBlock';

// عرض رسم متحرك للطالب داخل المهمة (وفي معاينة محرر الإدارة) داخل iframe sandbox
// بلا same-origin حتى لا يستطيع كود المستخدم الوصول لصفحة الموقع أو جلسة المستخدم.
export default function AnimationBlock({ data }) {
  const [run, setRun] = useState(0);
  const srcDoc = useMemo(() => buildAnimationDoc(normalizeAnimation(data)), [data]);
  return (<figure className="rt-anim">
    <div className="rt-anim-head">
      <span className="rt-anim-label"><Film size={15} aria-hidden /> رسم متحرك</span>
      <button type="button" className="rt-anim-replay" onClick={() => setRun((n) => n + 1)} title="إعادة تشغيل الرسم المتحرك" aria-label="إعادة تشغيل الرسم المتحرك">
        <RotateCcw size={14} aria-hidden /> إعادة التشغيل
      </button>
    </div>
    <div className="rt-anim-stage">
      <iframe
        key={run}
        title="رسم متحرك"
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        loading="lazy"
        srcDoc={srcDoc}
      />
    </div>
  </figure>);
}
