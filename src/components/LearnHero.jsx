import LearnHeroArt from './LearnHeroArt';
import './learn-hero.css';

export function deriveHeroCounts(rooms, paths, stats) {
  const available = rooms && new Set(rooms.filter((r) => r.published && r.access_status !== 'unavailable').map((r) => r.id)).size;
  const certified = paths && new Set(paths.filter((p) => Number(stats[p.id]?.rooms_total) > 0).map((p) => p.id)).size;
  return { available, certified };
}

export default function LearnHero({ rooms, paths, stats, roomsError, pathsError }) {
  const { available, certified } = deriveHeroCounts(rooms, paths, stats);
  const items = [
    [available, roomsError, <span className="learn-hero-stat-label"><span>غرف تدريب</span><span>تفاعلية</span></span>],
    [certified, pathsError, <span className="learn-hero-stat-label"><span>مسارات تعليمية</span><span>بشهادة</span></span>],
  ];
  return (
    <section className="learn-hero bleed" aria-labelledby="learn-hero-title">
      <div className="wrap learn-hero-inner">
        <div className="learn-hero-copy" dir="rtl">
          <h1 id="learn-hero-title">تعلم الهندسة الزراعية والزراعة</h1>
          <p>تعلم الزراعة والهندسة الزراعية بطريقة ممتعة وتفاعلية. شخص الأعطال، واحسب الري، وابن مهارات عملية من خلال المهام والمختبرات التعليمية.</p>
          <div className="learn-hero-stats" aria-label="إحصائيات المنصة" aria-live="polite">
            {items.map(([count, error, label], index) => (
              <div className="learn-hero-stat" key={index}>
                <strong><bdi>{error ? '—' : count == null ? '…' : count.toLocaleString('ar-EG')}</bdi></strong>
                {label}
                {error && <small>تعذر التحميل</small>}
              </div>
            ))}
          </div>
        </div>
        <LearnHeroArt />
      </div>
    </section>
  );
}
