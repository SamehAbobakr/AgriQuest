import { useEffect, useRef, useState } from 'react';

function ArtFallback() {
  return (
    <svg viewBox="0 0 420 280" aria-hidden="true" className="learn-hero-fallback">
      <defs>
        <linearGradient id="greenhouse-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#63aebc" stopOpacity=".75" />
          <stop offset="1" stopColor="#0b4051" stopOpacity=".65" />
        </linearGradient>
      </defs>
      <g fill="url(#greenhouse-glass)" stroke="#8faeb8" strokeWidth="3" strokeLinejoin="round">
        <path d="M32 127 176 152v82L32 205Z" />
        <path d="M176 152 265 82 354 139v77l-178 18Z" />
        <path d="M32 127 120 65 265 82 176 152Z" />
        <path d="M120 65 209 16 354 139 265 82Z" />
      </g>
      <g fill="none" stroke="#7098a5" strokeWidth="2.5">
        <path d="M68 133v79m36-72v79m36-73v80M68 133l88-64m-52 71 88-67m-52 73 88-68M156 69l53-53m-17 57 53-34m-17 39 53-15M219 135v94m89-116v108M240 227v-75l46-5v75m-46-70 23-5 23 0" />
      </g>
      <path d="m40 143 127 23" stroke="#57ff85" strokeWidth="2" opacity=".85" />
      <path d="m32 205 144 29 178-18" fill="none" stroke="#416a73" strokeWidth="6" />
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
