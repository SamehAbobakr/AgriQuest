import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { buildAnimationDoc, buildAnimationImage, hasAnimationMotion, normalizeAnimation } from '../lib/animationBlock';

const SMALL_SCREEN_QUERY = '(max-width: 768px)';

function readSmallScreen() {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') return window.matchMedia(SMALL_SCREEN_QUERY).matches;
  return window.innerWidth <= 768;
}

// عرض رسم داخل المهمة (وفي معاينة محرر الإدارة) داخل iframe sandbox
// بلا same-origin حتى لا يستطيع كود المستخدم الوصول لصفحة الموقع أو جلسة المستخدم.
// على الأجهزة الصغيرة تختفي بلوكات الحركة فقط، وتبقى الرسومات الثابتة ظاهرة.
export default function AnimationBlock({ data }) {
  const [run, setRun] = useState(0);
  const animated = useMemo(() => hasAnimationMotion(data), [data]);
  const [small, setSmall] = useState(readSmallScreen);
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
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(SMALL_SCREEN_QUERY);
    const onChange = () => setSmall(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, []);
  if (small && animated) return null;
  return (<figure className={`rt-anim${animated ? ' rt-anim-motion' : ''}`}>
    <div className="rt-anim-head">
      <button type="button" className="rt-anim-replay" onClick={() => setRun((n) => n + 1)} title={animated ? 'إعادة تشغيل الرسم المتحرك' : 'إعادة التشغيل'} aria-label={animated ? 'إعادة تشغيل الرسم المتحرك' : 'إعادة التشغيل'}>
        <RotateCcw size={14} aria-hidden /> إعادة التشغيل
      </button>
    </div>
    <div className="rt-anim-stage" style={{ display: 'block', width: '100%' }}>
      {image ? <img key={run} src={image} alt="رسم توضيحي" /> : (
        <iframe
          key={run}
          ref={frame}
          style={{ display: 'block', width: '100%', maxWidth: '100%', height, border: 0 }}
          title="رسم توضيحي"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={srcDoc}
        />
      )}
    </div>
  </figure>);
}
