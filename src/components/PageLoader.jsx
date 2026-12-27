import { useId } from 'react';

// Cyber loading screen used across the entire platform:
// Route/Suspense fallbacks, auth/profile gating, and (with compact) inline placeholders.
// Adapted from the user's Cyber loader design (progress bar adapted from Uiverse.io by KSAplay, MIT).
export default function PageLoader({ text = 'لحظة واحدة…', compact = false }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const barGradId = `plBar-${uid}`;
  const label = String(text || 'لحظة واحدة').replace(/[\s.…]+$/, '') || 'لحظة واحدة';

  return (
    <div
      className={`page-loader${compact ? ' compact' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      {!compact && <div className="pl-backdrop" aria-hidden="true" />}
      {!compact && <div className="pl-grid" aria-hidden="true" />}

      <div className="pl-inner">
        <div className="pl-stage" aria-hidden="true">
          <svg className="pl-emblem" viewBox="0 0 200 200" fill="none">
            <defs>
              <linearGradient id={barGradId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#b8f34a" />
                <stop offset="1" stopColor="#65b817" />
              </linearGradient>
            </defs>
            <circle
              className="pl-ring-outer"
              cx="100"
              cy="100"
              r="92"
              strokeWidth="2"
              strokeDasharray="4 10"
            />
            <g className="pl-ring-inner">
              <path
                className="pl-arc-lime"
                d="M100 22A78 78 0 0 1 178 100"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                className="pl-arc-cyan"
                d="M100 178A78 78 0 0 1 22 100"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </g>
            <path
              className="pl-hex"
              d="M100 46L146 73V127L100 154L54 127V73Z"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              className="pl-shackle"
              d="M88 96V86a12 12 0 0 1 24 0v10"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <rect
              className="pl-lock-body"
              x="80"
              y="96"
              width="40"
              height="30"
              rx="6"
              fill={`url(#${barGradId})`}
            />
            <g className="pl-keyhole">
              <circle cx="100" cy="109" r="3.4" />
              <path d="M98.4 111.5h3.2l.8 6.5h-4.8z" />
            </g>
          </svg>
        </div>

        {!compact && (
          <div className="pl-brand" dir="ltr" aria-hidden="true">
            AGRI<span className="pl-brand-accent">QUEST</span>
          </div>
        )}

        <p className="pl-text">
          {label}
          <span className="pl-dots" aria-hidden="true">
            <span className="pl-dot">.</span>
            <span className="pl-dot">.</span>
            <span className="pl-dot">.</span>
          </span>
        </p>

        <div className="pl-bar" aria-hidden="true">
          <div className="pl-bar-fill" />
        </div>
      </div>
    </div>
  );
}
