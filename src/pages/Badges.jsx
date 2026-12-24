import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { RARITY } from '../lib/badgeIcons';
import BadgeEmblem from '../components/BadgeEmblem';
import PageLoader from '../components/PageLoader';

const fmtPct = (n) => `${Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 1 })}٪`;

function Select({ label, value, onChange, options }) {
  return (<label className="bd-select"><span className="sr">{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      <option value="">{label}</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select><ChevronDown size={16} aria-hidden /></label>);
}

export default function Badges() {
  const { username } = useParams();
  const [p, setP] = useState(undefined); const [badges, setBadges] = useState(null); const [stats, setStats] = useState({});
  const [status, setStatus] = useState(''); const [rarity, setRarity] = useState(''); const [cat, setCat] = useState('');

  useEffect(() => {
    let alive = true;
    setP(undefined); setBadges(null);
    supabase.from('profiles').select('id,username').eq('username', username).maybeSingle().then(({ data }) => {
      if (!alive) return;
      setP(data);
      if (!data) return;
      supabase.rpc('badge_status', { p_user: data.id }).then(({ data: b }) => { if (alive) setBadges(Array.isArray(b) ? b : []); });
    });
    // نسب الحاصلين على كل شارة (اختياري: إن لم تتوفر الدالة بعد تظهر الندرة بدون نسبة)
    supabase.rpc('badge_rarity_stats').then(({ data, error }) => {
      if (!alive || error || !Array.isArray(data)) return;
      setStats(Object.fromEntries(data.map((r) => [r.slug, r.pct])));
    });
    return () => { alive = false; };
  }, [username]);

  const list = useMemo(() => (Array.isArray(badges) ? badges : []), [badges]);
  const cats = useMemo(() => [...new Set(list.map((b) => b.category).filter(Boolean))], [list]);
  const shown = list.filter((b) => (!status || (status === 'earned') === !!b.awarded_at)
    && (!rarity || b.rarity === rarity) && (!cat || b.category === cat));
  const groups = useMemo(() => {
    const m = new Map();
    shown.forEach((b) => { const k = b.category || 'عام'; if (!m.has(k)) m.set(k, []); m.get(k).push(b); });
    return [...m.entries()];
  }, [shown]);
  const earned = list.filter((b) => b.awarded_at).length;

  if (p === undefined) return <PageLoader />;
  if (!p) return <p className="err">لا يوجد مستخدم بهذا الاسم.</p>;

  return (<div className="bd-page">
    <Link className="bd-back" to={`/u/${p.username}`}><ArrowRight size={16} aria-hidden /> العودة إلى الملف الشخصي</Link>
    <h1>الشارات</h1>
    <p className="bd-sub">اكسب الشارات بإكمال الغرف والتحديات والحفاظ على سلسلة أيامك. كلما تعلمت أكثر، حصلت على شارات أكثر!</p>
    {badges && <p className="bd-count"><bdi>{earned}</bdi> من <bdi>{list.length}</bdi> شارة مكتسبة</p>}
    <div className="bd-filters" role="group" aria-label="تصفية الشارات">
      <Select label="الحالة" value={status} onChange={setStatus} options={[['earned', 'مكتسبة'], ['locked', 'غير مكتسبة']]} />
      <Select label="الندرة" value={rarity} onChange={setRarity} options={Object.entries(RARITY)} />
      <Select label="التصنيف" value={cat} onChange={setCat} options={cats.map((c) => [c, c])} />
    </div>
    {badges === null && <PageLoader compact text="جار التحميل…" />}
    {badges && shown.length === 0 && <p className="muted">لا توجد شارات مطابقة للتصفية.</p>}
    {groups.map(([name, items]) => (<section key={name} className="bd-group" aria-label={name}>
      <h2>{name}</h2>
      <ul className="bd-grid list">{items.map((b) => { const got = !!b.awarded_at; const pct = stats[b.slug];
        return (<li key={b.slug} className={`bd-item ${got ? 'got' : 'lock'}`}>
          <BadgeEmblem badge={b} earned={got} size={112} />
          <div className="bd-txt">
            <h3>{b.name}</h3>
            <p>{b.description}</p>
            <span className={`rar ${b.rarity}`}>{RARITY[b.rarity]}{pct !== undefined && <>: <bdi>{fmtPct(pct)}</bdi></>}</span>
            {got ? <small className="ok">حصلت عليها {new Date(b.awarded_at).toLocaleDateString('ar-EG')}</small>
              : <span className="bd-prog"><span className="mini" aria-hidden><span style={{ width: `${Math.round((b.value / b.threshold) * 100)}%` }} /></span><small className="muted"><bdi>{b.value} / {b.threshold}</bdi></small></span>}
          </div>
        </li>); })}</ul>
    </section>))}
  </div>);
}
