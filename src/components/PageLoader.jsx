// Full-page loading state inspired by the hooded-mascot splash screens:
// a floating lime leaf-cloak character, a sliding progress bar and a short hint.
// Used as the route/Suspense fallback, while auth or the profile is still resolving,
// and (with compact) for inline loading placeholders inside pages, popovers and panels.
export default function PageLoader({ text = 'لحظة واحدة…', compact = false }) {
  return (
    <div className={`page-loader${compact ? ' compact' : ''}`} role="status" aria-live="polite" aria-busy="true">
      <div className="pl-stage" aria-hidden="true">
        <svg className="pl-mascot" viewBox="0 0 220 220">
          <defs>
            <linearGradient id="plHood" x1=".12" y1=".05" x2=".88" y2=".95">
              <stop offset="0" stopColor="#dcff74" />
              <stop offset=".35" stopColor="#a8ee31" />
              <stop offset=".72" stopColor="#7bc71b" />
              <stop offset="1" stopColor="#4b8a0e" />
            </linearGradient>
            <linearGradient id="plLining" x1=".2" y1="0" x2=".9" y2="1">
              <stop offset="0" stopColor="#79c31b" />
              <stop offset="1" stopColor="#356607" />
            </linearGradient>
            <radialGradient id="plFace" cx=".34" cy=".28" r=".85">
              <stop offset="0" stopColor="#1b2638" />
              <stop offset=".6" stopColor="#0c1320" />
              <stop offset="1" stopColor="#070b13" />
            </radialGradient>
            <radialGradient id="plGlow" cx=".5" cy=".5" r=".5">
              <stop offset="0" stopColor="#a3ea2a" stopOpacity=".22" />
              <stop offset="1" stopColor="#a3ea2a" stopOpacity="0" />
            </radialGradient>
            <filter id="plBlur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" />
            </filter>
          </defs>

          <circle cx="108" cy="108" r="104" fill="url(#plGlow)" />
          <ellipse className="pl-shadow" cx="114" cy="200" rx="46" ry="7" fill="#04080f" opacity=".55" filter="url(#plBlur)" />

          <g className="pl-body">
            {/* leaf-cloak hood */}
            <path
              d="M108 20C152 18 190 48 193 90c3 36-18 66-49 82-18 9-35 20-45 40-2-19-14-33-33-46-25-17-41-42-39-70 3-40 38-74 81-76Z"
              fill="url(#plHood)"
              stroke="#12260a"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            {/* inner hood lining on the right */}
            <path
              d="M171 54c14 19 18 42 11 65-8 25-28 40-51 52 17-17 28-40 29-65 1-21 5-37 11-52Z"
              fill="url(#plLining)"
              opacity=".8"
            />
            {/* rim highlight */}
            <path d="M54 60C70 40 92 30 120 29" fill="none" stroke="#f3ffc8" strokeWidth="5" strokeLinecap="round" opacity=".62" />
            {/* face opening */}
            <path
              d="M104 60c28 0 49 17 50 40 1 24-18 41-44 43-26 2-47-11-49-32-2-24 15-49 43-51Z"
              fill="url(#plFace)"
            />
            {/* eyes */}
            <g className="pl-eyes">
              <ellipse cx="85" cy="107" rx="13.5" ry="17.5" fill="#fff" transform="rotate(-12 85 107)" />
              <ellipse cx="124" cy="100" rx="10.5" ry="13" fill="#fff" transform="rotate(16 124 100)" />
            </g>
          </g>
        </svg>
      </div>
      <div className="pl-bar" aria-hidden="true"><i /></div>
      <p className="pl-text">{text}</p>
    </div>
  );
}
