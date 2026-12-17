import { Award, Building2, CalendarCheck, Flag, Flame, Footprints, Map as MapIcon, Medal, Mountain, ShieldCheck, Star, Trophy, Zap } from 'lucide-react';
const ICONS = { Award, Building2, CalendarCheck, Flag, Flame, Footprints, Map: MapIcon, Medal, Mountain, ShieldCheck, Star, Trophy, Zap };
export const ICON_NAMES = Object.keys(ICONS);
const RARITY = { common: 'عادية', rare: 'نادرة', epic: 'ملحمية', legendary: 'أسطورية' };
export default function BadgeGrid({ badges }) {
  if (!badges?.length) return <p className="muted">لا توجد شارات بعد.</p>;
  return (<ul className="badges list">{badges.map((b) => { const Icon = ICONS[b.icon] || Award; const got = !!b.awarded_at;
    return (<li key={b.slug} className={`badge ${b.rarity} ${got ? 'got' : 'lock'}`}>
      <Icon size={28} aria-hidden /><strong>{b.name}</strong><small className="muted">{b.description}</small>
      <span className="chip">{RARITY[b.rarity]}</span>
      {got ? <small className="ok">حصلت عليها {new Date(b.awarded_at).toLocaleDateString('ar-EG')}</small>
        : <><span className="mini" aria-hidden><span style={{ width: `${Math.round((b.value / b.threshold) * 100)}%` }} /></span><small className="muted">{b.value} / {b.threshold} (غير مكتسبة بعد)</small></>}
    </li>); })}</ul>);
}
