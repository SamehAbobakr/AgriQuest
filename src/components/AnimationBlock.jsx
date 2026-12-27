import { useEffect, useMemo, useRef, useState } from 'react';
import { Film, RotateCcw } from 'lucide-react';
import { buildAnimationDoc, buildAnimationImage, normalizeAnimation } from '../lib/animationBlock';

// عرض رسم متحرك للطالب داخل المهمة (وفي معاينة محرر الإدارة) داخل iframe sandbox
// بلا same-origin حتى لا يستطيع كود المستخدم الوصول لصفحة الموقع أو جلسة المستخدم.
export default function AnimationBlock({ data }) {
  const [run, setRun] = useState(0);
  const srcDoc = useMemo(() => buildAnimationDoc(normalizeAnimation(data)), [data]);
  const image = useMemo(() => buildAnimationImage(data, run), [data, run]);
  const frame = useRef(null);
  const [height, setHeight] = useState(200);
  // الـ iframe يرسل ارتفاع محتواه، فيكبر المربع على قده
  useEffect(() => {
    const onMessage = (e) => {
      const h = e.data?.agriHeight;
      if (e.source !== frame.current?.contentWindow || !Number.isFinite(h)) return;
      setHeight(Math.min(Math.max(h, 120), 1600));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  return (<figure className="rt-anim">
    <div className="rt-anim-head">
      <span className="rt-anim-label"><Film size={15} aria-hidden /> رسم متحرك</span>
      <button type="button" className="rt-anim-replay" onClick={() => setRun((n) => n + 1)} title="إعادة تشغيل الرسم المتحرك" aria-label="إعادة تشغيل الرسم المتحرك">
        <RotateCcw size={14} aria-hidden /> إعادة التشغيل
      </button>
    </div>
    <div className="rt-anim-stage" style={{ display: 'block', width: '100%' }}>
      {image ? <img key={run} src={image} alt="رسم متحرك" /> : (
        <iframe
          key={run}
          ref={frame}
          style={{ display: 'block', width: '100%', maxWidth: '100%', height, border: 0 }}
          title="رسم متحرك"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={srcDoc}
        />
      )}
    </div>
  </figure>);
}
