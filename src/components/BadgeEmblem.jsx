import { useId } from 'react';
import { Check } from 'lucide-react';
import { ICONS } from '../lib/badgeIcons';

// ألوان الشارة: (a) الحافة الفاتحة، (b) الوسط، (c) الظل الداكن
const PALETTES = {
  lime: { a: '#d9f99d', b: '#84cc16', c: '#365314' },
  green: { a: '#86efac', b: '#22c55e', c: '#14532d' },
  teal: { a: '#99f6e4', b: '#14b8a6', c: '#134e4a' },
  blue: { a: '#93c5fd', b: '#3b82f6', c: '#1e3a8a' },
  purple: { a: '#e9d5ff', b: '#a855f7', c: '#4c1d95' },
  red: { a: '#fca5a5', b: '#ef4444', c: '#7f1d1d' },
  gold: { a: '#fef08a', b: '#f59e0b', c: '#78350f' },
};

// سلاسل الأيام تتدرج في اللون حسب الطول (مثل 3 / 7 / 30 / 90 يوم)، وغيرها حسب الندرة
export function paletteFor(badge) {
  if (badge.icon === 'Flame') {
    const t = badge.threshold || 0;
    return PALETTES[t >= 90 ? 'gold' : t >= 30 ? 'red' : t >= 7 ? 'green' : 'lime'];
  }
  return PALETTES[{ common: 'teal', rare: 'green', epic: 'purple', legendary: 'gold' }[badge.rarity] || 'teal'];
}

// سداسي رأسه لأعلى (pointy-top) داخل مساحة 120×120
const hex = (r) => Array.from({ length: 6 }, (_, i) => {
  const ang = (Math.PI / 180) * (60 * i - 90);
  return `${(60 + r * Math.cos(ang)).toFixed(2)},${(60 + r * Math.sin(ang)).toFixed(2)}`;
}).join(' ');

export default function BadgeEmblem({ badge, earned, size = 112 }) {
  const id = useId().replace(/:/g, '');
  const Icon = ICONS[badge.icon] || ICONS.Award;
  const p = paletteFor(badge); const flame = badge.icon === 'Flame';
  return (<span className={`emblem ${earned ? 'on' : 'off'}`} style={{ width: size, height: size }}>
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden focusable="false">
      <defs>
        <linearGradient id={`o${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.a} /><stop offset="1" stopColor={p.c} /></linearGradient>
        <radialGradient id={`i${id}`} cx=".35" cy=".25" r=".95"><stop offset="0" stopColor={p.a} stopOpacity=".9" /><stop offset=".45" stopColor={p.b} /><stop offset="1" stopColor={p.c} /></radialGradient>
        <filter id={`s${id}`} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity=".45" /></filter>
      </defs>
      <g filter={`url(#s${id})`}>
        <polygon points={hex(54)} fill={`url(#o${id})`} strokeLinejoin="round" stroke={p.c} strokeWidth="3" />
        <polygon points={hex(45)} fill={`url(#i${id})`} strokeLinejoin="round" stroke={p.a} strokeOpacity=".55" strokeWidth="1.5" />
        <polygon points={hex(45)} fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="1" transform="translate(0 -1.5)" />
      </g>
      <Icon x="34" y="34" width="52" height="52" color="#fff" strokeWidth={flame ? 1.6 : 1.9} fill={flame ? 'rgba(255,255,255,.28)' : 'none'}
        style={{ filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.45))' }} />
    </svg>
    {earned && <span className="emblem-ok" title="تم الحصول عليها"><Check size={16} strokeWidth={3.2} aria-hidden /></span>}
  </span>);
}
