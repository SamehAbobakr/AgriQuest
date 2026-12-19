import { ICON_NAMES, RARITY } from '../lib/badgeIcons';
import BadgeEmblem from './BadgeEmblem';

export { ICON_NAMES };
// شبكة مصغّرة للشارات (تُستخدم في الملف الشخصي)؛ الصفحة الكاملة في pages/Badges.jsx
export default function BadgeGrid({ badges }) {
  if (!badges?.length) return <p className="muted">لا توجد شارات بعد.</p>;
  return (<ul className="badges-mini list">{badges.map((b) => { const got = !!b.awarded_at;
    return (<li key={b.slug} className={`bm ${got ? 'got' : 'lock'}`} title={`${b.name} — ${b.description || ''}`}>
      <BadgeEmblem badge={b} earned={got} size={84} />
      <strong>{b.name}</strong>
      <small className="muted">{got ? `حصلت عليها ${new Date(b.awarded_at).toLocaleDateString('ar-EG')}` : `${b.value} / ${b.threshold}`}</small>
      <span className={`rar ${b.rarity}`}>{RARITY[b.rarity]}</span>
    </li>); })}</ul>);
}
