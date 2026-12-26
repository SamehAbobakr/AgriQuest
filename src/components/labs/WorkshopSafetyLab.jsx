import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flame,
  HardHat,
  Loader2,
  PhoneCall,
  RotateCcw,
  ShieldCheck,
  Siren,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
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

function inspectReasonText(reason) {
  if (reason === 'ok') return 'موضع صحيح ومطابق للخطر المطلوب.';
  if (reason === 'wrong_scene') return 'اخترت مشهدًا غير صحيح — جرّب مشهدًا آخر من الأسفل.';
  if (reason === 'off_target') return 'العلامة بعيدة قليلًا عن موضع الخطر — اضغط بدقة أكبر على العنصر المطلوب.';
  if (reason === 'missing') return 'لم تحدد موضعًا لهذا العنصر بعد.';
  return 'راجع موضع العلامة وحاول مرة أخرى.';
}

function stageTitle(id) {
  return TABS.find((t) => t.id === id)?.label || id;
}

export default function WorkshopSafetyLab({ cfg, val, set, taskId, res }) {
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

  // Per-stage verification state (UI-only; never included in final out(val) payload)
  const [itemFb, setItemFb] = useState({ inspect: {}, ppe: {}, emergency: {} });
  const [stageMsg, setStageMsg] = useState({ inspect: null, ppe: null, emergency: null });
  const [checking, setChecking] = useState(null);

  // Sync server-side final verification details into per-item & per-stage feedback
  useEffect(() => {
    const d = res?.details;
    if (!d) return;
    setItemFb({
      inspect: d.inspect || {},
      ppe: d.ppe || {},
      emergency: d.emergency || {},
    });
    const nextMsg = {};
    for (const [st, list] of [
      ['inspect', prompts],
      ['ppe', ppeItems],
      ['emergency', emergencyItems],
    ]) {
      const map = d[st] || {};
      const wrongNums = list
        .map((it, idx) => (map[it.id] && !map[it.id].ok ? idx + 1 : null))
        .filter(Boolean);
      nextMsg[st] = wrongNums.length
        ? { ok: false, text: `يوجد خطأ في رقم (${wrongNums.join('، ')}) — راجع العناصر المميزة بالأحمر.` }
        : { ok: true, text: `أحسنت! جميع إجابات مرحلة «${stageTitle(st)}» صحيحة.` };
    }
    setStageMsg(nextMsg);
  }, [res]); // eslint-disable-line react-hooks/exhaustive-deps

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
    .map((p, idx) => ({ ...p, idx, pin: pins[p.id], fb: itemFb.inspect?.[p.id] }))
    .filter((p) => p.pin?.scene === curScene?.id);

  const missing = [];
  if (inspectDone < prompts.length) missing.push(`${prompts.length - inspectDone} نقطة تفتيش`);
  if (ppeDone < ppeItems.length) missing.push(`${ppeItems.length - ppeDone} سؤال وقاية`);
  if (emergDone < emergencyItems.length) missing.push(`${emergencyItems.length - emergDone} موقف طارئ`);

  const stageWrongCount = (st, list) =>
    list.filter((it) => itemFb[st]?.[it.id] && !itemFb[st][it.id].ok).length;
  const stageVerifiedOk = (st, list) =>
    list.length > 0 && list.every((it) => itemFb[st]?.[it.id]?.ok === true);

  const stageStatus = {
    inspect: stageVerifiedOk('inspect', prompts) ? 'ok' : stageWrongCount('inspect', prompts) > 0 ? 'bad' : null,
    ppe: stageVerifiedOk('ppe', ppeItems) ? 'ok' : stageWrongCount('ppe', ppeItems) > 0 ? 'bad' : null,
    emergency: stageVerifiedOk('emergency', emergencyItems) ? 'ok' : stageWrongCount('emergency', emergencyItems) > 0 ? 'bad' : null,
  };
  const verifiedStagesCount = Object.values(stageStatus).filter((x) => x === 'ok').length;

  const clearItemFeedback = (stage, id) => {
    setItemFb((prev) => {
      if (!prev[stage]?.[id]) return prev;
      const nextStage = { ...prev[stage] };
      delete nextStage[id];
      return { ...prev, [stage]: nextStage };
    });
    setStageMsg((prev) => (prev[stage] ? { ...prev, [stage]: null } : prev));
  };

  async function verifyStage(stageId) {
    if (locked || checking) return;
    if (!taskId || taskId === 't1') {
      setStageMsg((prev) => ({
        ...prev,
        [stageId]: {
          ok: false,
          warn: true,
          text: 'التحقق من المرحلة يعمل عند فتح المختبر داخل الغرفة المتصلة بقاعدة البيانات.',
        },
      }));
      return;
    }
    const list = stageId === 'inspect' ? prompts : stageId === 'ppe' ? ppeItems : emergencyItems;
    const payload = {
      check_stage: stageId,
      [stageId]: stageId === 'inspect' ? pins : stageId === 'ppe' ? ppeAns : emergAns,
    };
    setChecking(stageId);
    const { data, error } = await supabase.rpc('submit_lab', { p_task: taskId, p_response: payload });
    setChecking(null);

    if (error || !data || !data.items) {
      setStageMsg((prev) => ({
        ...prev,
        [stageId]: {
          ok: false,
          text: error?.message?.includes('too many')
            ? 'محاولات كثيرة، انتظر دقيقة ثم أعد المحاولة.'
            : 'تعذر التحقق من المرحلة حاليًا، حاول مرة أخرى.',
        },
      }));
      return;
    }

    setItemFb((prev) => ({ ...prev, [stageId]: data.items }));
    const wrongNums = list
      .map((it, idx) => (data.items[it.id] && !data.items[it.id].ok ? idx + 1 : null))
      .filter(Boolean);

    setStageMsg((prev) => ({
      ...prev,
      [stageId]: data.stage_ok
        ? { ok: true, text: `ممتاز! جميع إجابات مرحلة «${stageTitle(stageId)}» صحيحة.` }
        : {
            ok: false,
            text: `يوجد خطأ في رقم (${wrongNums.join('، ')}) — راجع العناصر المميزة بالأحمر ثم أعد التحقق.`,
          },
    }));
  }

  const placePin = (sceneId, x, y) => {
    if (locked || !activePrompt) return;
    const clampedX = +Math.min(99, Math.max(1, x)).toFixed(2);
    const clampedY = +Math.min(99, Math.max(1, y)).toFixed(2);
    clearItemFeedback('inspect', activePrompt);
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
    clearItemFeedback('inspect', promptId);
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
    clearItemFeedback('ppe', qid);
    set({ ...val, ppe: { ...ppeAns, [qid]: oid } });
  };

  const pickEmerg = (qid, oid) => {
    if (locked) return;
    clearItemFeedback('emergency', qid);
    set({ ...val, emergency: { ...emergAns, [qid]: oid } });
  };

  const renderStageCheckBar = (stageId, list) => {
    const doneHere = counts[stageId];
    const totalHere = totals[stageId];
    const canCheck = doneHere === totalHere && totalHere > 0 && !locked;
    const msg = stageMsg[stageId];
    const isBusy = checking === stageId;

    return (
      <div className="wsl-check-wrap">
        <div className="wsl-check-row">
          <button
            type="button"
            className={`wsl-check-btn${stageStatus[stageId] === 'ok' ? ' ok' : ''}`}
            disabled={!canCheck || isBusy}
            onClick={() => verifyStage(stageId)}
          >
            {isBusy ? (
              <Loader2 size={15} className="spin" aria-hidden />
            ) : stageStatus[stageId] === 'ok' ? (
              <CheckCircle2 size={15} aria-hidden />
            ) : (
              <ShieldCheck size={15} aria-hidden />
            )}
            <span>
              {isBusy
                ? 'جارٍ التحقق…'
                : stageStatus[stageId] === 'ok'
                  ? 'تم التحقق — المرحلة صحيحة ✓'
                  : 'تحقق من هذه المرحلة'}
            </span>
          </button>
          {!locked && !canCheck && (
            <small className="wsl-check-hint">
              أكمل {totalHere - doneHere} من عناصر هذه المرحلة لتفعيل التحقق.
            </small>
          )}
        </div>
        {msg && (
          <p
            role="status"
            className={`wsl-stage-fb ${msg.warn ? 'warn' : msg.ok ? 'ok' : 'bad'}`}
          >
            {msg.ok ? (
              <CheckCircle2 size={16} aria-hidden />
            ) : msg.warn ? (
              <AlertTriangle size={16} aria-hidden />
            ) : (
              <XCircle size={16} aria-hidden />
            )}
            <span>{msg.text}</span>
          </p>
        )}
        {stageStatus[stageId] === 'bad' && list.length > 0 && (
          <div className="wsl-err-jumps" aria-label="الانتقال إلى الأخطاء">
            {list.map((it, idx) => {
              const st = itemFb[stageId]?.[it.id];
              if (!st || st.ok) return null;
              return (
                <button
                  key={it.id}
                  type="button"
                  className="wsl-err-chip"
                  onClick={() => {
                    if (stageId === 'inspect') selectPrompt(it);
                  }}
                >
                  <X size={12} aria-hidden />
                  <span>خطأ #{idx + 1}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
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
            <span>3 مراحل بتحقق مستقل + تحقق نهائي</span>
          </div>
          <h3>جولة مفتش السلامة في الورشة</h3>
          <p>
            افحص مشاهد الورشة الحقيقية، واختر معدات الوقاية، واتخذ قرار الطوارئ. تحقّق من كل مرحلة فورًا ثم اضغط التحقق النهائي لإصدار العلم.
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
          {verifiedStagesCount > 0 && (
            <small className="wsl-hero-verified">
              مراحل تم التحقق منها: <bdi>{verifiedStagesCount}/3</bdi>
            </small>
          )}
        </div>
      </div>

      {/* Stage Navigation Tabs */}
      <nav className="wsl-tabs" role="tablist" aria-label="مراحل مختبر السلامة">
        {TABS.map((t, i) => {
          const Icon = t.icon;
          const active = tab === t.id;
          const st = stageStatus[t.id];
          const complete = totals[t.id] > 0 && counts[t.id] === totals[t.id];
          const wrongN = stageWrongCount(
            t.id,
            t.id === 'inspect' ? prompts : t.id === 'ppe' ? ppeItems : emergencyItems
          );
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`wsl-tab${active ? ' on' : ''}${st === 'ok' ? ' verified' : st === 'bad' ? ' has-err' : complete ? ' done' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span className="wsl-tab-step" aria-hidden="true">
                {st === 'ok' ? (
                  <Check size={13} strokeWidth={2.5} />
                ) : st === 'bad' ? (
                  <X size={13} strokeWidth={2.5} />
                ) : complete ? (
                  <Check size={13} strokeWidth={2.5} />
                ) : (
                  i + 1
                )}
              </span>
              <Icon size={15} className="wsl-tab-ico" aria-hidden />
              <span className="wsl-tab-label">{t.label}</span>
              <bdi className="wsl-tab-count">
                {st === 'bad' ? `! ${wrongN}` : `${counts[t.id]}/${totals[t.id]}`}
              </bdi>
            </button>
          );
        })}
      </nav>

      {/* Final-check overview banner when mistakes exist across stages */}
      {!locked && res && !res.ok && res.details && (
        <div className="wsl-summary-bar" role="alert">
          <div className="wsl-summary-title">
            <XCircle size={16} aria-hidden />
            <span>نتيجة التحقق النهائي: يوجد أخطاء — اضغط على المرحلة لفتحها وتصحيحها:</span>
          </div>
          <div className="wsl-summary-chips">
            {TABS.map((t) => {
              const list = t.id === 'inspect' ? prompts : t.id === 'ppe' ? ppeItems : emergencyItems;
              const wrongN = stageWrongCount(t.id, list);
              const ok = wrongN === 0 && res.details.stage_ok?.[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`wsl-sum-chip ${ok ? 'ok' : 'bad'}`}
                  onClick={() => setTab(t.id)}
                >
                  {ok ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
                  <span>{t.label}: {ok ? 'صحيحة' : `${wrongN} خطأ`}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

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
                  const fb = itemFb.inspect?.[p.id];
                  const fbClass = fb ? (fb.ok ? ' is-ok' : ' is-bad') : '';
                  return (
                    <li key={p.id}>
                      <div className={`wsl-prompt-card${isAct ? ' on' : ''}${pin ? ' marked' : ''}${fbClass}`}>
                        <button
                          type="button"
                          className="wsl-prompt-btn"
                          aria-pressed={isAct}
                          onClick={() => selectPrompt(p)}
                        >
                          <span className="wsl-prompt-num" aria-hidden="true">
                            {fb ? (
                              fb.ok ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />
                            ) : pin ? (
                              <Check size={13} strokeWidth={2.5} />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <span className="wsl-prompt-copy">
                            <strong>{p.text}</strong>
                            <small>
                              {pinScene ? `تم التحديد في: ${pinScene.title}` : 'لم يُحدَّد بعد'}
                            </small>
                            {fb && (
                              <small className={`wsl-item-msg ${fb.ok ? 'ok' : 'bad'}`}>
                                {inspectReasonText(fb.reason)}
                              </small>
                            )}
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
                  {scenePins.map((item) => {
                    const pinState = item.fb ? (item.fb.ok ? ' is-ok' : ' is-bad') : '';
                    return (
                      <span
                        key={item.id}
                        className={`wsl-pin${activePrompt === item.id ? ' on' : ''}${pinState}`}
                        style={{ left: `${item.pin.x}%`, top: `${item.pin.y}%` }}
                        title={item.text}
                      >
                        {item.fb ? (item.fb.ok ? '✓' : '!') : item.idx + 1}
                      </span>
                    );
                  })}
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

          {renderStageCheckBar('inspect', prompts)}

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
                اختر الإجراء أو المعدة الأنسب لكل موقف، ثم اضغط «تحقق من هذه المرحلة» للتأكد من إجاباتك.
              </p>
            </div>
          </div>

          <div className="wsl-q-grid">
            {ppeItems.map((q, idx) => {
              const picked = ppeAns[q.id];
              const fb = itemFb.ppe?.[q.id];
              const fbClass = fb ? (fb.ok ? ' is-ok' : ' is-bad') : '';
              return (
                <fieldset key={q.id} className={`wsl-q-card${picked ? ' answered' : ''}${fbClass}`}>
                  <legend className="wsl-q-legend">
                    <span className="wsl-q-num" aria-hidden="true">
                      {fb ? (
                        fb.ok ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />
                      ) : picked ? (
                        <Check size={13} strokeWidth={2.5} />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <span className="wsl-q-text">
                      {q.tag && <small className="wsl-q-tag">{q.tag}</small>}
                      <strong>{q.prompt}</strong>
                    </span>
                  </legend>
                  <div className="wsl-q-opts">
                    {q.options.map((opt) => {
                      const on = picked === opt.id;
                      const optBad = on && fb && !fb.ok;
                      const optOk = on && fb && fb.ok;
                      return (
                        <label key={opt.id} className={`wsl-opt${on ? ' on' : ''}${optBad ? ' opt-bad' : optOk ? ' opt-ok' : ''}`}>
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
                  {fb && (
                    <p className={`wsl-card-fb ${fb.ok ? 'ok' : 'bad'}`} role="status">
                      {fb.ok ? <CheckCircle2 size={14} aria-hidden /> : <XCircle size={14} aria-hidden />}
                      <span>
                        {fb.ok
                          ? 'إجابة صحيحة.'
                          : 'إجابة غير صحيحة — راجع اختيارك لهذا الموقف وحاول مرة أخرى.'}
                      </span>
                    </p>
                  )}
                </fieldset>
              );
            })}
          </div>

          {renderStageCheckBar('ppe', ppeItems)}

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
                حدد التصرف الآمن لكل طارئ، وتحقّق من هذه المرحلة ثم اضغط «التحقق النهائي وإصدار العلم».
              </p>
            </div>
          </div>

          <div className="wsl-q-grid">
            {emergencyItems.map((q, idx) => {
              const picked = emergAns[q.id];
              const fb = itemFb.emergency?.[q.id];
              const fbClass = fb ? (fb.ok ? ' is-ok' : ' is-bad') : '';
              return (
                <fieldset key={q.id} className={`wsl-q-card wsl-q-emg${picked ? ' answered' : ''}${fbClass}`}>
                  <legend className="wsl-q-legend">
                    <span className="wsl-q-num" aria-hidden="true">
                      {fb ? (
                        fb.ok ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />
                      ) : picked ? (
                        <Check size={13} strokeWidth={2.5} />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <span className="wsl-q-text">
                      {q.tag && <small className="wsl-q-tag">{q.tag}</small>}
                      <strong>{q.prompt}</strong>
                    </span>
                  </legend>
                  <div className="wsl-q-opts">
                    {q.options.map((opt) => {
                      const on = picked === opt.id;
                      const optBad = on && fb && !fb.ok;
                      const optOk = on && fb && fb.ok;
                      return (
                        <label key={opt.id} className={`wsl-opt${on ? ' on' : ''}${optBad ? ' opt-bad' : optOk ? ' opt-ok' : ''}`}>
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
                  {fb && (
                    <p className={`wsl-card-fb ${fb.ok ? 'ok' : 'bad'}`} role="status">
                      {fb.ok ? <CheckCircle2 size={14} aria-hidden /> : <XCircle size={14} aria-hidden />}
                      <span>
                        {fb.ok
                          ? 'إجابة صحيحة.'
                          : 'تصرف غير آمن لهذا الطارئ — اختر الإجراء الصحيح وأعد التحقق.'}
                      </span>
                    </p>
                  )}
                </fieldset>
              );
            })}
          </div>

          {renderStageCheckBar('emergency', emergencyItems)}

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
                  <CheckCircle2 size={15} aria-hidden /> جاهز للتحقق النهائي بالأسفل!
                </>
              ) : (
                `المتبقي لإكمال المختبر: ${missing.join(' · ')}`
              )}
            </span>
          </div>
        </div>
      )}

      {/* Persistent readiness summary bar for final verification */}
      {!locked && (
        <div className={`wsl-ready-bar${missing.length === 0 ? ' ready' : ''}`} role="status">
          {missing.length === 0 ? (
            <>
              <CheckCircle2 size={16} aria-hidden />
              <span>
                أكملت جميع المراحل (<bdi>{doneCount}/{totalCount}</bdi>). اضغط «التحقق النهائي وإصدار العلم» بالأسفل.
              </span>
            </>
          ) : (
            <>
              <AlertTriangle size={15} aria-hidden />
              <span>المتبقي للتحقق النهائي: {missing.join(' · ')}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
