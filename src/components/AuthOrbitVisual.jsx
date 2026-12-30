import { useEffect, useRef, useState } from 'react';
import './auth-orbit.css';

export default function AuthOrbitVisual() {
  const panel = useRef(null);
  const viewport = useRef(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let dispose = () => {};
    let cancelled = false;

    // Keep the 3D renderer out of the initial login bundle.
    import('./auth-orbit-scene').then(({ mountOrbitScene }) => {
      if (cancelled) return;
      try {
        dispose = mountOrbitScene(viewport.current, panel.current);
      } catch {
        setUnavailable(true);
      }
    }).catch(() => {
      if (!cancelled) setUnavailable(true);
    });

    return () => {
      cancelled = true;
      dispose();
    };
  }, []);

  return (
    <aside ref={panel} className="auth-visual auth-orbit" aria-label="QestoLabX">
      <div className="auth-orbit-brand" dir="ltr">Qesto<span>LabX</span></div>
      <div ref={viewport} className="auth-orbit-viewport" aria-hidden="true" />
      <div className="auth-orbit-caption">
        <p className="auth-orbit-tagline" dir="ltr">QestoLabX — Where Ideas Come Alive.</p>
        <h2 dir="rtl">عالم من المعرفة والإبداع.</h2>
        <p dir="rtl">أكثر من مجرد منصة تعليمية.</p>
      </div>
      {unavailable && <p className="auth-orbit-fallback">المشهد ثلاثي الأبعاد غير متاح على هذا الجهاز</p>}
    </aside>
  );
}
