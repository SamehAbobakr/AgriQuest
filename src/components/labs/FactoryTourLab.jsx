import { useState } from 'react';
import ResponsiveImage from '../ResponsiveImage';
import { Check, Droplets, Eye, Factory, Filter, Flame, Package, RotateCcw, Route, Scissors, Search, Wrench, X } from 'lucide-react';

// «جولة داخل مصنع العصائر»: ثلاثة أنماط داخل نفس اللاب:
//   1) استكشف: خريطة مصنع تفاعلية + صورة حقيقية واسم ووظيفة + تحدٍّ مصغّر لكل محطة.
//   2) تتبّع: ترتيب المحطات الخمس حسب مسار المانجو من الاستلام إلى العبوة.
//   3) اختبر نفسك: تشخيص أعطال/أعراض وتحديد المحطة المسؤولة.
// التحقق النهائي (ترتيب المراحل الصحيح وإجابات الأعطال) يتم في submit_lab بقاعدة البيانات.
const ICONS = { washing: Droplets, peeling: Scissors, extraction: Filter, thermal: Flame, packaging: Package };
const FALLBACK_ICON = Factory;
const MODES = [
  { id: 'explore', label: 'استكشف', icon: Search },
  { id: 'trace', label: 'تتبّع', icon: Route },
  { id: 'quiz', label: 'اختبر نفسك', icon: Wrench },
];
const rotate = (arr, n) => (arr.length ? [...arr.slice(n % arr.length), ...arr.slice(0, n % arr.length)] : arr);
const stationIcon = (s) => ICONS[s?.id] || FALLBACK_ICON;

function ModeTabs({ mode, setMode, counts, total }) {
  return (
    <div className="fac-tabs" role="tablist" aria-label="أنماط الجولة داخل المصنع">
      {MODES.map((m) => {
        const Ico = m.icon; const on = mode === m.id;
        return (
          <button type="button" role="tab" aria-selected={on} key={m.id} className={`fac-tab${on ? ' on' : ''}`} onClick={() => setMode(m.id)}>
            <Ico size={15} aria-hidden />
            <span>{m.label}</span>
            <bdi className="fac-tab-n" title={`${counts[m.id]} من ${total[m.id]}`}>{counts[m.id]}/{total[m.id]}</bdi>
          </button>
        );
      })}
    </div>
  );
}

export default function FactoryTourLab({ cfg, val, set }) {
  const stations = cfg?.stations || [];
  const faults = cfg?.faults || [];
  const locked = !!val._done;
  const visited = val.visited || [];
  const mini = val.mini || {};
  const order = val.order || [];
  const answers = val.faults || {};
  const [mode, setMode] = useState('explore');
  const [active, setActive] = useState(() => (val._done ? stations[0]?.id || null : null));

  const findStation = (id) => stations.find((s) => s.id === id);
  const visitedCount = stations.filter((s) => visited.includes(s.id)).length;
  const masteredCount = stations.filter((s) => mini[s.id] === s.id).length;
  const orderCount = stations.filter((s) => order.includes(s.id)).length;
  const faultCount = faults.filter((f) => answers[f.id]).length;
  const activeStation = active ? findStation(active) : null;

  const visit = (sid) => {
    if (locked) return;
    setMode('explore');
    setActive(sid);
    if (!visited.includes(sid)) set({ ...val, visited: [...visited, sid] });
  };
  const pickMini = (sid, opt) => {
    if (locked) return;
    set({ ...val, mini: { ...mini, [sid]: opt } });
  };
  const addToOrder = (sid) => {
    if (locked || order.includes(sid)) return;
    set({ ...val, order: [...order, sid] });
  };
  const removeFromOrder = (idx) => {
    if (locked) return;
    set({ ...val, order: order.filter((_, i) => i !== idx) });
  };
  const clearOrder = () => { if (!locked) set({ ...val, order: [] }); };
  const pickFault = (fid, sid) => {
    if (locked) return;
    set({ ...val, faults: { ...answers, [fid]: sid } });
  };

  const missing = [];
  if (visitedCount < stations.length) missing.push(`زيارة ${stations.length - visitedCount} محطة`);
  if (masteredCount < stations.length) missing.push(`إتقان تحدّي ${stations.length - masteredCount} محطة`);
  if (orderCount < stations.length) missing.push(`ترتيب ${stations.length - orderCount} محطة في «تتبّع»`);
  if (faultCount < faults.length) missing.push(`تشخيص ${faults.length - faultCount} عطل في «اختبر نفسك»`);
  const ready = missing.length === 0 && stations.length > 0 && faults.length > 0;

  const tabCounts = { explore: masteredCount, trace: orderCount, quiz: faultCount };
  const tabTotals = { explore: stations.length, trace: stations.length, quiz: faults.length };

  // ترتيب خيارات التحدي المصغّر يتغيّر مع كل محطة حتى لا تكون الإجابة دائمًا أول خيار
  const activeIdx = activeStation ? stations.findIndex((s) => s.id === activeStation.id) : 0;
  const miniOpts = rotate(stations, activeIdx + 1);
  // ترتيب عرض المحطات في نمط «تتبّع» مبدئي ومبعثر (ثابت أثناء الحل)
  const scrambled = rotate(stations, 2);
  const tracePool = scrambled.filter((s) => !order.includes(s.id));

  return (
    <div className="tlab faclab">
      {locked && (
        <p className="note-ok fac-done" role="status">
          <strong>✓ أحسنت! أتممت جولة المصنع كاملة.</strong> اكتب العلم الذي ظهر في خانة الإجابة بالمهمة، ثم أجب عن سؤال المهمة.
        </p>
      )}

      <div className="fac-head">
        <p className="muted fac-intro">{cfg?.intro || 'جولة داخل مصنع العصائر: خمس محطات على خط الإنتاج، جرّب الاستكشاف والتتبّع وتشخيص الأعطال.'}</p>
        <ModeTabs mode={mode} setMode={setMode} counts={tabCounts} total={tabTotals} />
      </div>

      <div className="fac-layout">
        <aside className="fac-side" aria-label="محطات المصنع وتقدم الجولة">
          <div className="fac-prog">
            <div className="fac-prog-top">
              <span>المحطات التي زرتها</span>
              <b><bdi>{visitedCount}/{stations.length}</bdi></b>
            </div>
            <div className="fac-bar" role="progressbar" aria-label="تقدم زيارة المحطات" aria-valuemin={0} aria-valuemax={stations.length} aria-valuenow={visitedCount}>
              <i style={{ width: `${stations.length ? (visitedCount / stations.length) * 100 : 0}%` }} />
            </div>
          </div>
          <ol className="fac-list">
            {stations.map((s) => {
              const Ico = stationIcon(s);
              const seen = visited.includes(s.id);
              const done = mini[s.id] === s.id;
              return (
                <li key={s.id}>
                  <button type="button" className={`fac-item${seen ? ' seen' : ''}${mode === 'explore' && active === s.id ? ' on' : ''}`} onClick={() => visit(s.id)}
                    aria-label={`${s.name} — ${done ? 'أتقنت المحطة' : seen ? 'تمت الزيارة' : 'لم تُزر بعد'}`}>
                    <span className="fac-item-ico"><Ico size={16} aria-hidden /></span>
                    <span className="fac-item-tx"><b>{s.name}</b><small>{done ? '✓ أتقنت المحطة' : seen ? 'تمت الزيارة' : 'لم تُزر بعد'}</small></span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="fac-key">
            <span><Eye size={13} aria-hidden /> زيارة</span>
            <span><Check size={13} aria-hidden /> إتقان التحدي</span>
          </div>
        </aside>

        <div className="fac-main">
          {mode === 'explore' && (
            <section role="tabpanel" aria-label="استكشف محطات المصنع" className="fac-panel">
              <h4 className="tlab-title"><span className="tlab-badge">1</span> خريطة المصنع — اضغط على أي محطة</h4>
              <div className="fac-map" role="group" aria-label="محطات خط إنتاج العصير">
                {stations.map((s) => {
                  const Ico = stationIcon(s);
                  const seen = visited.includes(s.id);
                  const done = mini[s.id] === s.id;
                  return (
                    <button type="button" key={s.id} className={`fac-node${active === s.id ? ' on' : ''}${seen ? ' seen' : ''}`}
                      aria-pressed={active === s.id} onClick={() => visit(s.id)}>
                      <span className="fac-node-ico"><Ico size={20} aria-hidden /></span>
                      <b>{s.name}</b>
                      <small dir="ltr">{s.en}</small>
                      {done && <i className="fac-tick" aria-hidden><Check size={11} /></i>}
                    </button>
                  );
                })}
              </div>

              {activeStation ? (
                <section className="fac-detail" aria-label={`تفاصيل ${activeStation.name}`}>
                  <div className={`fac-photo${activeStation.fit === 'contain' ? ' contain' : ''}`}>
                    <ResponsiveImage src={activeStation.image_url} alt={`معدة حقيقية: ${activeStation.name} (${activeStation.en})`} loading="lazy" sizes="(max-width: 900px) 100vw, 720px" />
                  </div>
                  <div className="fac-meta">
                    <div className="fac-name">
                      <strong>{activeStation.name}</strong>
                      <span className="eng-en" dir="ltr">{activeStation.en}</span>
                    </div>
                    <p className="fac-info">{activeStation.info}</p>
                    <div className="fac-mini">
                      <p className="fac-mini-q"><strong>تحدي مصغّر:</strong> ما الوظيفة الأساسية لهذه المعدة؟</p>
                      <div className="fac-mini-opts" role="radiogroup" aria-label={`تحدي ${activeStation.name}`}>
                        {miniOpts.map((o) => {
                          const picked = mini[activeStation.id] === o.id;
                          const right = picked && o.id === activeStation.id;
                          const wrong = picked && o.id !== activeStation.id;
                          const solvedMini = mini[activeStation.id] === activeStation.id;
                          return (
                            <label key={o.id} className={`fac-mini-opt${right ? ' ok' : ''}${wrong ? ' no' : ''}`}>
                              <input type="radio" name={`fac-mini-${activeStation.id}`} checked={picked} disabled={locked || solvedMini}
                                onChange={() => pickMini(activeStation.id, o.id)} />
                              <span>{o.short}</span>
                            </label>
                          );
                        })}
                      </div>
                      {mini[activeStation.id] === activeStation.id && (
                        <p className="note-ok fac-mini-fb" role="status"><strong>✓ إجابة صحيحة!</strong> أتقنت هذه المحطة.</p>
                      )}
                      {mini[activeStation.id] && mini[activeStation.id] !== activeStation.id && (
                        <p className="fb bad fac-mini-fb" role="alert">هذه الوظيفة تخص محطة أخرى — أعد المحاولة.</p>
                      )}
                    </div>
                  </div>
                </section>
              ) : (
                <div className="fac-empty">
                  <Factory size={28} aria-hidden />
                  <p>اختر محطة من خريطة المصنع أو من القائمة الجانبية لتبدأ الاستكشاف.</p>
                  <small className="muted">سترى صورة حقيقية للمعدة، اسمها بالعربية والإنجليزية، ووظيفتها، ثم تحدٍّ صغيرًا.</small>
                </div>
              )}
            </section>
          )}

          {mode === 'trace' && (
            <section role="tabpanel" aria-label="تتبّع مسار المانجو" className="fac-panel">
              <h4 className="tlab-title"><span className="tlab-badge">2</span> تتبّع مسار حبة المانجو</h4>
              <p className="muted fac-p">رتّب المحطات الخمس بالترتيب الصحيح من دخول المانجو إلى خروج العبوة. اضغط على المحطة لإضافتها إلى المسار، واضغط على الخطوة في المسار لإزالتها.</p>
              <ol className="fac-slots" aria-label="ترتيب مراحل الإنتاج">
                {stations.map((_, i) => {
                  const s = findStation(order[i]);
                  return (
                    <li key={i} className={`fac-slot${s ? ' filled' : ''}`}>
                      <span className="fac-slot-n">{i + 1}</span>
                      {s ? (
                        <button type="button" className="fac-slot-btn" onClick={() => removeFromOrder(i)} title="اضغط للإزالة" aria-label={`إزالة ${s.name} من الخطوة ${i + 1}`}>
                          <span>{s.name}</span><X size={14} aria-hidden />
                        </button>
                      ) : <span className="fac-slot-empty">فارغ — اختر محطة</span>}
                    </li>
                  );
                })}
              </ol>
              <div className="fac-pool" role="group" aria-label="المحطات المتبقية">
                {tracePool.length > 0 ? tracePool.map((s) => {
                  const Ico = stationIcon(s);
                  return (
                    <button type="button" key={s.id} className="fac-chip-btn" onClick={() => addToOrder(s.id)}>
                      <Ico size={15} aria-hidden /><span>{s.name}</span>
                    </button>
                  );
                }) : <span className="muted">وضعت كل المحطات في المسار.</span>}
              </div>
              {order.length > 0 && (
                <div className="row">
                  <button type="button" className="btn ghost sm" onClick={clearOrder}><RotateCcw size={14} aria-hidden /> إعادة الترتيب</button>
                </div>
              )}
              {orderCount === stations.length && stations.length > 0 && (
                <p className="note-ok fac-mini-fb" role="status">أكملت ترتيب المحطات الخمس — اضغط «تحقق من الإجابة» بالأسفل للتأكد مع بقية أجزاء الجولة.</p>
              )}
            </section>
          )}

          {mode === 'quiz' && (
            <section role="tabpanel" aria-label="اختبر نفسك وشخّص الأعطال" className="fac-panel">
              <h4 className="tlab-title"><span className="tlab-badge">3</span> اختبر نفسك — شخّص العطل</h4>
              <p className="muted fac-p">ظهرت أعراض عطل أو خلل في المصنع. حدّد المحطة المسؤولة عن كل حالة.</p>
              <div className="fac-faults">
                {faults.map((f, i) => {
                  const picked = answers[f.id] || '';
                  return (
                    <fieldset key={f.id} className="fac-fault">
                      <legend><span className="fac-fault-n">{i + 1}</span>{f.text}</legend>
                      <div className="fac-fault-opts">
                        {stations.map((s) => {
                          const Ico = stationIcon(s);
                          return (
                            <label key={s.id} className={`fac-fchip${picked === s.id ? ' on' : ''}`}>
                              <input type="radio" name={`fac-fault-${f.id}`} value={s.id} checked={picked === s.id}
                                onChange={() => pickFault(f.id, s.id)} />
                              <Ico size={14} aria-hidden /><span>{s.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {!locked && (
        <div className={`fac-ready${ready ? ' on' : ''}`} role="status">
          {ready
            ? <><strong>✓ كل الأقسام جاهزة.</strong> اضغط «تحقق من الإجابة» لإكمال الجولة وإظهار العلم.</>
            : <><strong>لسه فاضل:</strong> {missing.join(' · ')}</>}
        </div>
      )}
    </div>
  );
}
