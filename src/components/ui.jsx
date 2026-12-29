import { useState } from 'react';
import { Bug, Droplets, Leaf, Sprout, Sun, Tractor, Wheat, CloudRain } from 'lucide-react';
import ResponsiveImage from './ResponsiveImage';
import { bareIcon, iconColor, isIcon } from '../lib/imageSize';

const ICONS = [Sprout, Tractor, Droplets, Wheat, Bug, Leaf, Sun, CloudRain];
const TONES = [['#14532d', '#a3ea2a'], ['#0c4a6e', '#38d9c8'], ['#713f12', '#f5c542'], ['#4a1d5c', '#e879a8'], ['#1e3a5f', '#8ab4ff'], ['#3f4a12', '#d4f04a']];
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Cover image if the admin uploaded one, otherwise a generated agri-themed tile (stable per seed).
export function Thumb({ src, seed = '', className = '', sizes = '(max-width: 900px) 45vw, 200px' }) {
  // If a cover URL fails to load (deleted R2 object, offline), fall back to the generated agri tile.
  const [failedSrc, setFailedSrc] = useState(null);
  if (src && failedSrc !== src) {
    return <ResponsiveImage className={`thumb ${className}${isIcon(src) ? ' fit-icon' : ''}`} src={bareIcon(src)} style={isIcon(src) ? { '--band': iconColor(src) } : undefined} alt="" loading="lazy" decoding="async" sizes={sizes}
      onError={() => setFailedSrc(src)} />;
  }
  const h = hash(seed); const Icon = ICONS[h % ICONS.length]; const [a, b] = TONES[(h >>> 3) % TONES.length];
  return (<span className={`thumb gen ${className}`} aria-hidden style={{ '--a': a, '--b': b }}>
    <svg viewBox="0 0 90 90" className="thumb-art"><g stroke="currentColor" strokeWidth="1.4" fill="none" opacity=".35">
      {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M-5 ${78 - i * 14} Q45 ${64 - i * 14} 95 ${78 - i * 14}`} />)}</g></svg>
    <Icon size={34} strokeWidth={1.6} /></span>);
}

const LEVEL = { easy: 1, medium: 2, hard: 3, insane: 4 };
const LABEL = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', insane: 'مجنون' };
// Four ascending bars, like the signal icon on the reference cards.
export function Bars({ level = 'easy' }) {
  const n = LEVEL[level] || 1;
  return (<span className={`bars d${n}`} role="img" aria-label={`الصعوبة: ${LABEL[level]}`}>
    {[1, 2, 3, 4].map((i) => <i key={i} className={i <= n ? 'on' : ''} style={{ height: 4 + i * 3 }} />)}</span>);
}

export function Ring({ pct = 0, size = 30 }) {
  const r = (size - 5) / 2; const c = 2 * Math.PI * r;
  return (<span className="ring" style={{ width: size, height: size }} role="img" aria-label={`${pct}%`}>
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}><circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></svg>
    <b>{pct}%</b></span>);
}

export function Shield({ size = 52 }) {
  return (<svg className="shield" width={size} height={size * 1.1} viewBox="0 0 60 66" aria-hidden>
    <defs><linearGradient id="shg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f7a3a" /><stop offset="1" stopColor="#0f3d22" /></linearGradient></defs>
    <path d="M30 3 55 12v22c0 15-11 25-25 29C16 59 5 49 5 34V12z" fill="url(#shg)" stroke="#a3ea2a" strokeWidth="2.5" />
    <path d="M30 44V27m0 0c0-8 6-11 12-11 0 8-4 11-12 11zm0 6c0-7-5-9-10-9 0 7 3 9 10 9z" stroke="#d9f99d" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>);
}

// One wheat sprig: stem plus paired grains, drawn upright from (0,0) and then rotated/placed by the caller.
function Ear({ x, y, angle, len = 100 }) {
  const rows = [0, 1, 2, 3, 4, 5];
  return (<g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d={`M0 0V${-len}`} stroke="#c9a640" strokeWidth="3" strokeLinecap="round" fill="none" />
    <g fill="#ecca5c">
      {rows.map((k) => (<g key={k}>
        <ellipse cx="-5.5" cy={-len + 8 + k * 9} rx="3.2" ry="7" transform={`rotate(-28 -5.5 ${-len + 8 + k * 9})`} />
        <ellipse cx="5.5" cy={-len + 8 + k * 9} rx="3.2" ry="7" transform={`rotate(28 5.5 ${-len + 8 + k * 9})`} />
      </g>))}
      <ellipse cx="0" cy={-len - 3} rx="3" ry="7.5" />
    </g>
  </g>);
}

// Front-facing laptop: metal lid and base, a screen showing the shield-and-sprout emblem, a small XP bar, wheat on both sides.
export function HeroArt() {
  return (<svg className="hero-art" viewBox="0 0 420 270" aria-hidden>
    <defs>
      <linearGradient id="hr-lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6b7686" /><stop offset="1" stopColor="#434c5b" /></linearGradient>
      <linearGradient id="hr-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a94a4" /><stop offset=".55" stopColor="#5d6676" /><stop offset="1" stopColor="#3f4756" /></linearGradient>
      <linearGradient id="hr-scr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0d2236" /><stop offset=".62" stopColor="#10452a" /><stop offset="1" stopColor="#14532d" /></linearGradient>
      <linearGradient id="hr-shd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5eea8a" /><stop offset="1" stopColor="#15803d" /></linearGradient>
      <radialGradient id="hr-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#a3ea2a" stopOpacity=".38" /><stop offset="1" stopColor="#a3ea2a" stopOpacity="0" /></radialGradient>
      <pattern id="hr-grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#a3ea2a" strokeOpacity=".07" /></pattern>
      <clipPath id="hr-clip"><rect x="72" y="30" width="276" height="166" rx="5" /></clipPath>
      <filter id="hr-blur" x="-10%" y="-100%" width="120%" height="300%"><feGaussianBlur stdDeviation="7" /></filter>
    </defs>

    <ellipse cx="210" cy="246" rx="172" ry="10" fill="#000" opacity=".4" filter="url(#hr-blur)" />

    {/* base (keyboard deck seen from the front) */}
    <path d="M26 208H394a4 4 0 0 1 4 4v3c0 8-6 14-14 14H36c-8 0-14-6-14-14v-3a4 4 0 0 1 4-4z" fill="url(#hr-base)" />
    <path d="M30 208H390" stroke="#aab3c2" strokeOpacity=".55" strokeWidth="1.5" />
    <path d="M172 208H248v3a6 6 0 0 1-6 6h-64a6 6 0 0 1-6-6z" fill="#2f3643" />
    <rect x="30" y="226" width="360" height="3" rx="1.5" fill="#2a303c" opacity=".7" />

    {/* lid */}
    <rect x="60" y="18" width="300" height="192" rx="12" fill="url(#hr-lid)" />
    <rect x="60.75" y="18.75" width="298.5" height="190.5" rx="11.5" fill="none" stroke="#98a2b3" strokeOpacity=".45" strokeWidth="1.5" />
    <rect x="72" y="30" width="276" height="166" rx="5" fill="#070d16" />
    <circle cx="210" cy="24" r="2" fill="#1b2230" />

    {/* screen */}
    <g clipPath="url(#hr-clip)">
      <rect x="72" y="30" width="276" height="166" fill="url(#hr-scr)" />
      <rect x="72" y="30" width="276" height="166" fill="url(#hr-grid)" />
      <ellipse cx="210" cy="112" rx="104" ry="86" fill="url(#hr-glow)" />
      <g fill="#fff" opacity=".07"><path d="M72 30H190L120 196H72z" /></g>
      <circle cx="86" cy="42" r="2.6" fill="#fb7185" opacity=".8" /><circle cx="96" cy="42" r="2.6" fill="#fbbf24" opacity=".8" /><circle cx="106" cy="42" r="2.6" fill="#4ade80" opacity=".8" />
      <rect x="278" y="38" width="58" height="8" rx="4" fill="#fff" opacity=".12" /><rect x="278" y="38" width="36" height="8" rx="4" fill="#a3ea2a" opacity=".85" />
      <rect x="96" y="181" width="228" height="6" rx="3" fill="#fff" opacity=".12" /><rect x="96" y="181" width="150" height="6" rx="3" fill="#a3ea2a" opacity=".9" />
    </g>

    <Ear x={158} y={172} angle={-13} len={98} />
    <Ear x={262} y={172} angle={13} len={98} />
    <path d="M210 62 250 76v34c0 28-18 46-40 54-22-8-40-26-40-54V76z" fill="url(#hr-shd)" stroke="#d9f99d" strokeWidth="3.5" strokeLinejoin="round" />
    <path d="M210 146V116" stroke="#f7fee7" strokeWidth="4.5" strokeLinecap="round" fill="none" />
    <path d="M210 116c0-14 10-21 23-21 0 14-9 21-23 21z" fill="#f7fee7" />
    <path d="M210 130c0-12-9-17-20-17 0 12 7 17 20 17z" fill="#d9f99d" />
  </svg>);
}
