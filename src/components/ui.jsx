import { Bug, Droplets, Leaf, Sprout, Sun, Tractor, Wheat, CloudRain } from 'lucide-react';

const ICONS = [Sprout, Tractor, Droplets, Wheat, Bug, Leaf, Sun, CloudRain];
const TONES = [['#14532d', '#a3ea2a'], ['#0c4a6e', '#38d9c8'], ['#713f12', '#f5c542'], ['#4a1d5c', '#e879a8'], ['#1e3a5f', '#8ab4ff'], ['#3f4a12', '#d4f04a']];
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Cover image if the admin uploaded one, otherwise a generated agri-themed tile (stable per seed).
export function Thumb({ src, seed = '', className = '' }) {
  if (src) return <img className={`thumb ${className}`} src={src} alt="" loading="lazy" />;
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

export function HeroArt() {
  return (<svg className="hero-art" viewBox="0 0 420 300" aria-hidden>
    <defs>
      <linearGradient id="scr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#10243a" /><stop offset=".6" stopColor="#14532d" /><stop offset="1" stopColor="#5b21b6" /></linearGradient>
      <linearGradient id="shd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4ade80" /><stop offset="1" stopColor="#15803d" /></linearGradient>
    </defs>
    <ellipse cx="215" cy="268" rx="190" ry="20" fill="#000" opacity=".25" />
    <g transform="skewY(-4)"><path d="M70 222 330 236 400 205 130 192z" fill="#4b5563" /><path d="M130 192 400 205 392 214 126 200z" fill="#6b7280" /></g>
    <g transform="translate(78 28) skewY(-4)"><rect x="0" y="0" width="270" height="170" rx="8" fill="#6b7280" /><rect x="8" y="8" width="254" height="154" rx="4" fill="url(#scr)" /></g>
    <g stroke="#e2c15a" strokeWidth="3" strokeLinecap="round" fill="none"><path d="M120 40 300 130" /><path d="M310 38 126 132" /></g>
    <g fill="#e2c15a">{[0, 1, 2, 3].map((i) => <ellipse key={i} cx={128 + i * 9} cy={44 + i * 5} rx="3" ry="6" transform={`rotate(-60 ${128 + i * 9} ${44 + i * 5})`} />)}
      {[0, 1, 2, 3].map((i) => <ellipse key={i} cx={302 - i * 9} cy={42 + i * 5} rx="3" ry="6" transform={`rotate(60 ${302 - i * 9} ${42 + i * 5})`} />)}</g>
    <path d="M205 52 262 72v48c0 32-24 52-57 62-33-10-57-30-57-62V72z" fill="url(#shd)" stroke="#d9f99d" strokeWidth="4" />
    <path d="M205 158v-52m0 0c0-20 14-28 32-28 0 20-12 28-32 28zm0 20c0-17-13-22-27-22 0 17 8 22 27 22z" stroke="#f7fee7" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>);
}
