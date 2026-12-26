import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flame,
  HardHat,
  PhoneCall,
  RotateCcw,
  ShieldCheck,
  Siren,
  Zap,
} from 'lucide-react';
import './workshop-safety.css';

const TABS = [
  { id: 'inspect', label: 'جولة التفتيش', icon: Crosshair },
  { id: 'ppe', label: 'الوقاية والمخاطر', icon: HardHat },
  { id: 'emergency', label: 'الاستجابة للطوارئ', icon: Siren },
];

const EMERGENCY_NUMBERS = [
  { label: 'الإسعاف', num: '123', tone: 'med' },
  { label: 'المطافئ والحماية المدنية', num: '180', tone: 'fire' },
  { label: 'الشرطة', num: '122', tone: 'sec' },
];

function sceneIcon(id) {
  if (id === 'electrical') return Zap;
  if (id === 'sparks') return Flame;
  if (id === 'ppe') return HardHat;
  return AlertTriangle;
}

export default function WorkshopSafetyLab({ cfg, val, set }) {
  const scenes = cfg?.scenes || [];
  const prompts = cfg?.prompts || [];
  const ppeItems = cfg?.ppe || [];
  const emergencyItems = cfg?.emergency || [];

  const locked = !!val?._done;
  const pins = val?.inspect || {};
  const ppeAns = val?.ppe || {};
  const emergAns = val?.emergency || {};

  const [tab, setTab] = useState('inspect');
  const [activePrompt, setActivePrompt] = useState(() => prompts[0]?.id || null);
  const [activeScene, setActiveScene] = useState(() => scenes[0]?.id || null);

  const inspectDone = prompts.filter((p) => pins[p.id]?.scene).length;
  const ppeDone = ppeItems.filter((q) => ppeAns[q.id]).length;
  const emergDone = emergencyItems.filter((q) => emergAns[q.id]).length;
  const totalCount = prompts.length + ppeItems.length + emergencyItems.length;
  const doneCount = inspectDone + ppeDone + emergDone;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const counts = { inspect: inspectDone, ppe: ppeDone, emergency: emergDone };
  const totals = { inspect: prompts.length, ppe: ppeItems.length, emergency: emergencyItems.length };

  const curScene = scenes.find((s) => s.id === activeScene) || scenes[0];
  const curPrompt = prompts.find((p) => p.id === activePrompt) || prompts[0];
  const scenePins = prompts
    .map((p, idx) => ({ ...p, idx, pin: pins[p.id] }))
    .filter((p) => p.pin?.scene === curScene?.id);

  const missing = [];
  if (inspectDone < prompts.length) missing.push(`${prompts.length - inspectDone} نقطة تفتيش`);
  if (ppeDone < ppeItems.length) missing.push(`${ppeItems.length - ppeDone} سؤال وقاية`);
  if (emergDone < emergencyItems.length) missing.push(`${emergencyItems.length - emergDone} موقف طارئ`);

  const placePin = (sceneId, x, y) => {
    if (locked || !activePrompt) return;
    const clampedX = +Math.min(99, Math.max(1, x)).toFixed(2);
    const clampedY = +Math.min(99, Math.max(1, y)).toFixed(2);
    set({
      ...val,
      inspect: {
        ...pins,
        [activePrompt]: { scene: sceneId, x: clampedX, y: clampedY },
      },
    });
  };

  const clearPin = (promptId) => {
    if (locked) return;
    const next = { ...pins };
    delete next[promptId];
    set({ ...val, inspect: next });
  };

  const handleStageClick = (e) => {
    if (locked || !curScene) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    placePin(curScene.id, x, y);
  };

  const handleStageKey = (e) => {
    if (locked || !curScene || !activePrompt) return;
    const deltas = {
      ArrowLeft: [-3, 0],
      ArrowRight: [3, 0],
      ArrowUp: [0, -3],
      ArrowDown: [0, 3],
    };
    const d = deltas[e.key];
    if (!d && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const existing = pins[activePrompt]?.scene === curScene.id ? pins[activePrompt] : { x: 50, y: 50 };
    placePin(curScene.id, existing.x + (d?.[0] || 0), existing.y + (d?.[1] || 0));
  };

  const selectPrompt = (p) => {
    setActivePrompt(p.id);
    if (pins[p.id]?.scene) setActiveScene(pins[p.id].scene);
  };

  const pickPpe = (qid, oid) => {
    if (locked) return;
    set({ ...val, ppe: { ...ppeAns, [qid]: oid } });
  };

  const pickEmerg = (qid, oid) => {
    if (locked) return;
    set({ ...val, emergency: { ...emergAns, [qid]: oid } });
  };

  return (
    <div className="wslab">
      {/* Compact Photorealistic Hero */}
      <div className="wsl-hero">
        {cfg?.hero_url && (
          <img
            src={cfg.hero_url}
            alt="مشهد داخلي لورشة الهندسة الزراعية"
            className="wsl-hero-img"
          />
        )}
        <div className="wsl-hero-scrim" aria-hidden="true" />
        <div className="wsl-hero-content">
          <div className="wsl-eyebrow">
            <ShieldCheck size={14} aria-hidden />
            <span>التحدي العملي الشامل · 3 مراحل تفاعلية</span>
          </div>
          <h3>جولة مفتش السلامة في الورشة</h3>
          <p>
            افحص مشاهد الورشة الحقيقية، واختر معدات الوقاية المناسبة، واتخذ قرار التصرف الصحيح في مواقف الطوارئ.
          </p>
        </div>
        <div className="wsl-hero-prog" aria-label="التقدم الكلي في المختبر">
          <div className="wsl-hero-prog-top">
            <span>التقدم الكلي</span>
            <bdi>{doneCount}/{totalCount}</bdi>
          </div>
          <div
            className="wsl-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={totalCount}
            aria-valuenow={doneCount}
          >
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {/* Stage Navigation Tabs */}
      <nav className="wsl-tabs" role="tablist" aria-label="مراحل مختبر السلامة">
        {TABS.map((t, i) => {
          const Icon = t.icon;
          const active = tab === t.id;
          const complete = totals[t.id] > 0 && counts[t.id] === totals[t.id];
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`wsl-tab${active ? ' on' : ''}${complete ? ' done' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span className="wsl-tab-step" aria-hidden="true">
                {complete ? <Check size={13} strokeWidth={2.5} /> : i + 1}
              </span>
              <Icon size={15} className="wsl-tab-ico" aria-hidden />
              <span className="wsl-tab-label">{t.label}</span>
              <bdi className="wsl-tab-count">{counts[t.id]}/{totals[t.id]}</bdi>
            </button>
          );
        })}
      </nav>

      {/* STAGE 1: HOTSPOT INSPECTION */}
      {tab === 'inspect' && (
        <div className="wsl-stage-panel" role="tabpanel" aria-label="جولة التفتيش">
          <div className="wsl-inspect-grid">
            {/* Prompt Selector Column */}
            <aside className="wsl-prompts" aria-label="المطلوب تحديده">
              <div className="wsl-panel-head">
                <h4>1. اختر المطلوب تحديده</h4>
                <small>ثم اضغط على موضعه في الصورة المناسبة</small>
              </div>
              <ol className="wsl-prompt-list">
                {prompts.map((p, idx) => {
                  const isAct = activePrompt === p.id;
                  const pin = pins[p.id];
                  const pinScene = pin ? scenes.find((s) => s.id === pin.scene) : null;
                  return (
                    <li key={p.id}>
                      <div className={`wsl-prompt-card${isAct ? ' on' : ''}${pin ? ' marked' : ''}`}>
                        <button
                          type="button"
                          className="wsl-prompt-btn"
                          aria-pressed={isAct}
                          onClick={() => selectPrompt(p)}
                        >
                          <span className="wsl-prompt-num" aria-hidden="true">
                            {pin ? <Check size={13} strokeWidth={2.5} /> : idx + 1}
                          </span>
                          <span className="wsl-prompt-copy">
                            <strong>{p.text}</strong>
                            <small>
                              {pinScene ? `تم التحديد في: ${pinScene.title}` : 'لم يُحدَّد بعد'}
                            </small>
                          </span>
                        </button>
                        {pin && !locked && (
                          <button
                            type="button"
                            className="wsl-clear-btn"
                            title="إزالة العلامة"
                            aria-label={`إزالة علامة ${p.text}`}
                            onClick={() => clearPin(p.id)}
                          >
                            <RotateCcw size={13} aria-hidden />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </aside>

            {/* Large Interactive Scene Viewer */}
            <div className="wsl-viewer">
              <div className="wsl-viewer-bar">
                <div className="wsl-viewer-title">
                  <Crosshair size={15} aria-hidden />
                  <span>{curScene?.title}</span>
                  {curScene?.zone && <small className="wsl-zone-chip">{curScene.zone}</small>}
                </div>
                {curPrompt && (
                  <span className="wsl-active-pill">
                    النشط: <b>{prompts.findIndex((x) => x.id === curPrompt.id) + 1}</b>
                  </span>
                )}
              </div>

              {curScene && (
                <div
                  className={`wsl-canvas${locked ? ' locked' : ''}`}
                  role="application"
                  tabIndex={locked ? -1 : 0}
                  aria-label={`صورة ${curScene.title} — اضغط لتحديد الموضع أو استخدم الأسهم`}
                  onClick={handleStageClick}
                  onKeyDown={handleStageKey}
                >
                  <img src={curScene.image_url} alt={curScene.alt || curScene.title} draggable={false} />
                  {scenePins.map((item) => (
                    <span
                      key={item.id}
                      className={`wsl-pin${activePrompt === item.id ? ' on' : ''}`}
                      style={{ left: `${item.pin.x}%`, top: `${item.pin.y}%` }}
                      title={item.text}
                    >
                      {item.idx + 1}
                    </span>
                  ))}
                </div>
              )}

              {curPrompt && (
                <p className="wsl-hint-strip" role="status">
                  <b>المهمة الحالية ({prompts.findIndex((x) => x.id === curPrompt.id) + 1}):</b>{' '}
                  {curPrompt.text}
                </p>
              )}

              {/* 4-Scene Thumbnail Switcher */}
              <div className="wsl-thumbs" aria-label="اختر مشهدًا للفحص">
                {scenes.map((s) => {
                  const Icon = sceneIcon(s.id);
                  const countHere = prompts.filter((p) => pins[p.id]?.scene === s.id).length;
                  const on = curScene?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`wsl-thumb${on ? ' on' : ''}`}
                      aria-pressed={on}
                      onClick={() => setActiveScene(s.id)}
                    >
                      <div className="wsl-thumb-pic">
                        <img src={s.image_url} alt="" loading="lazy" />
                        {countHere > 0 && (
                          <span className="wsl-thumb-badge" aria-label={`${countHere} علامة`}>
                            {countHere}
                          </span>
                        )}
                      </div>
                      <span className="wsl-thumb-meta">
                        <Icon size={13} aria-hidden />
                        <b>{s.short || s.title}</b>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="wsl-stage-foot">
            <span className="wsl-foot-note">
              {inspectDone === prompts.length
                ? 'أكملت تحديد جميع نقاط التفتيش.'
                : `حددت ${inspectDone} من ${prompts.length} نقاط تفتيش.`}
            </span>
            <button type="button" className="wsl-next-btn" onClick={() => setTab('ppe')}>
              <span>المرحلة التالية: الوقاية والمخاطر</span>
              <ChevronLeft size={16} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {/* STAGE 2: PPE & HAZARDS MATCH */}
      {tab === 'ppe' && (
        <div className="wsl-stage-panel" role="tabpanel" aria-label="الوقاية والمخاطر">
          <div className="wsl-sub-hero">
            {cfg?.ppe_banner_url && (
              <img src={cfg.ppe_banner_url} alt="معدات الوقاية الشخصية على طاولة الورشة" />
            )}
            <div>
              <h4>اختيار معدات الوقاية والتعامل مع المخاطر</h4>
              <p>
                اختر الإجراء أو المعدة الأنسب لكل موقف من مواقف العمل داخل الورشة الزراعية.
              </p>
            </div>
          </div>

          <div className="wsl-q-grid">
            {ppeItems.map((q, idx) => {
              const picked = ppeAns[q.id];
              return (
                <fieldset key={q.id} className={`wsl-q-card${picked ? ' answered' : ''}`}>
                  <legend className="wsl-q-legend">
                    <span className="wsl-q-num" aria-hidden="true">
                      {picked ? <Check size={13} strokeWidth={2.5} /> : idx + 1}
                    </span>
                    <span className="wsl-q-text">
                      {q.tag && <small className="wsl-q-tag">{q.tag}</small>}
                      <strong>{q.prompt}</strong>
                    </span>
                  </legend>
                  <div className="wsl-q-opts">
                    {q.options.map((opt) => {
                      const on = picked === opt.id;
                      return (
                        <label key={opt.id} className={`wsl-opt${on ? ' on' : ''}`}>
                          <input
                            type="radio"
                            name={`wsl-ppe-${q.id}`}
                            value={opt.id}
                            checked={on}
                            disabled={locked}
                            onChange={() => pickPpe(q.id, opt.id)}
                          />
                          <span>{opt.text}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>

          <div className="wsl-stage-foot">
            <button type="button" className="wsl-prev-btn" onClick={() => setTab('inspect')}>
              <ChevronRight size={16} aria-hidden />
              <span>العودة للتفتيش</span>
            </button>
            <button type="button" className="wsl-next-btn" onClick={() => setTab('emergency')}>
              <span>المرحلة التالية: الاستجابة للطوارئ</span>
              <ChevronLeft size={16} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {/* STAGE 3: EMERGENCY RESPONSE */}
      {tab === 'emergency' && (
        <div className="wsl-stage-panel" role="tabpanel" aria-label="الاستجابة للطوارئ">
          <div className="wsl-sub-hero wsl-sub-hero-emg">
            {cfg?.emergency_banner_url && (
              <img
                src={cfg.emergency_banner_url}
                alt="لوحة الطوارئ والسلامة: طفاية حريق ومفتاح فصل الكهرباء وإسعافات أولية"
              />
            )}
            <div>
              <h4>التصرف الصحيح في حالات الطوارئ</h4>
              <p>
                حدد التصرف الآمن والمعتمد لكل طارئ داخل الورشة، وتذكّر أن سلامتك تأتي أولًا.
              </p>
            </div>
          </div>

          <div className="wsl-q-grid">
            {emergencyItems.map((q, idx) => {
              const picked = emergAns[q.id];
              return (
                <fieldset key={q.id} className={`wsl-q-card wsl-q-emg${picked ? ' answered' : ''}`}>
                  <legend className="wsl-q-legend">
                    <span className="wsl-q-num" aria-hidden="true">
                      {picked ? <Check size={13} strokeWidth={2.5} /> : idx + 1}
                    </span>
                    <span className="wsl-q-text">
                      {q.tag && <small className="wsl-q-tag">{q.tag}</small>}
                      <strong>{q.prompt}</strong>
                    </span>
                  </legend>
                  <div className="wsl-q-opts">
                    {q.options.map((opt) => {
                      const on = picked === opt.id;
                      return (
                        <label key={opt.id} className={`wsl-opt${on ? ' on' : ''}`}>
                          <input
                            type="radio"
                            name={`wsl-emg-${q.id}`}
                            value={opt.id}
                            checked={on}
                            disabled={locked}
                            onChange={() => pickEmerg(q.id, opt.id)}
                          />
                          <span>{opt.text}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>

          <div className="wsl-emg-numbers" aria-label="أرقام الطوارئ في مصر">
            <div className="wsl-emg-head">
              <PhoneCall size={15} aria-hidden />
              <span>مرجع سريع — أرقام الطوارئ في مصر</span>
            </div>
            <div className="wsl-emg-grid">
              {EMERGENCY_NUMBERS.map((e) => (
                <div key={e.num} className={`wsl-emg-card wsl-emg-${e.tone}`}>
                  <small>{e.label}</small>
                  <strong dir="ltr">{e.num}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="wsl-stage-foot">
            <button type="button" className="wsl-prev-btn" onClick={() => setTab('ppe')}>
              <ChevronRight size={16} aria-hidden />
              <span>العودة للوقاية والمخاطر</span>
            </button>
            <span className="wsl-foot-note">
              {missing.length === 0 ? (
                <>
                  <CheckCircle2 size={15} aria-hidden /> جاهز للتحقق النهائي من الإجابة!
                </>
              ) : (
                `المتبقي لإكمال المختبر: ${missing.join(' · ')}`
              )}
            </span>
          </div>
        </div>
      )}

      {/* Persistent readiness summary bar */}
      {!locked && (
        <div className={`wsl-ready-bar${missing.length === 0 ? ' ready' : ''}`} role="status">
          {missing.length === 0 ? (
            <>
              <CheckCircle2 size={16} aria-hidden />
              <span>أكملت جميع المراحل الثلاث (<bdi>{doneCount}/{totalCount}</bdi>). اضغط «تحقق من الإجابة» بالأسفل.</span>
            </>
          ) : (
            <>
              <AlertTriangle size={15} aria-hidden />
              <span>المتبقي للتحقق: {missing.join(' · ')}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
