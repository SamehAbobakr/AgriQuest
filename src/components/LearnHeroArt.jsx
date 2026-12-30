import { useEffect, useRef, useState } from 'react';

function ArtFallback() {
  return (
    <svg viewBox="0 0 420 280" aria-hidden="true" className="learn-hero-fallback">
      <rect x="56" y="25" width="308" height="197" rx="12" fill="#48566a" />
      <rect x="65" y="35" width="290" height="176" rx="5" fill="#0b2433" />
      <path d="M210 64 257 80v42c0 33-22 54-47 64-25-10-47-31-47-64V80Z" fill="#176a63" stroke="#a9dbdc" strokeWidth="5" />
      <path d="M32 222h356l-12 15H44Z" fill="#77879a" />
    </svg>
  );
}

export default function LearnHeroArt() {
  const host = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      import('./learn-hero-scene').then(({ mountLearnHero }) => {
        if (cancelled) return;
        try { cleanup = mountLearnHero(host.current); }
        catch { setFailed(true); }
      }).catch(() => { if (!cancelled) setFailed(true); });
    });
    observer.observe(host.current);
    return () => { cancelled = true; observer.disconnect(); cleanup(); };
  }, []);
  return <div ref={host} className="learn-hero-art" aria-hidden="true">{failed && <ArtFallback />}</div>;
}
