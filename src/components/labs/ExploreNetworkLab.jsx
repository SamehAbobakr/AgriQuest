import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  CircleHelp,
  ClipboardCheck,
  GripVertical,
  Hash,
  Layers,
  ListOrdered,
  Loader2,
  Monitor,
  Network,
  Printer,
  Search,
  Send,
  ShieldCheck,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import DeviceArt from './exploreNetworkArt';
import './explore-network.css';

const STAGES = [
  { id: 'devices', icon: Network, label: 'تعرّف على مكونات الشبكة', short: 'مكونات الشبكة', points: 25 },
  { id: 'ip', icon: Hash, label: 'عناوين IP', short: 'عناوين IP', points: 25 },
  { id: 'route', icon: Send, label: 'رحلة البيانات', short: 'رحلة البيانات', points: 30 },
  { id: 'problem', icon: Search, label: 'اكتشف المشكلة', short: 'اكتشف المشكلة', points: 20 },
];
const FINAL_TAB = 'final';
const ALL_STAGES = [...STAGES.map((s) => s.id), FINAL_TAB];

export default function ExploreNetworkLab({ cfg, val, set, taskId, res }) {
  const challenges = cfg?.challenges || [];
  const challengeById = Object.fromEntries(challenges.map((c) => [c.id, c]));
  const devices = cfg?.devices || [];
  const deviceSlots = cfg?.device_slots || [];
  const deviceFunctions = cfg?.device_functions || [];
  const ipCfg = cfg?.ip || { computers: [], questions: [] };
  const routeCfg = cfg?.route || { steps: [], packets_question: null };
  const problemCfg = cfg?.problem || { options: [] };
  const finalQuestions = cfg?.final_questions || [];

  const locked = !!val?._done;
  const finalSuccess = !!res?.ok;
  const deviceVals = val?.devices || {};
  const slotsAns = deviceVals.slots || {};
  const funcsAns = deviceVals.functions || {};
  const ipAns = val?.ip || {};
  const routeAns = val?.route || {};
  const routeOrder = Array.isArray(routeAns.order) && routeAns.order.length
    ? routeAns.order
    : routeCfg.steps.map((s) => s.id);
  const problemAns = val?.problem || {};
  const finalAns = val?.final || {};

  const [tab, setTab] = useState('devices');
  const [selectedChip, setSelectedChip] = useState(null);
  const [dragOverSlot, setDragOverSlot] = useState(null);
  const [itemFb, setItemFb] = useState({ devices: {}, ip: {}, route: {}, problem: {}, final: {} });
  const [stageMsg, setStageMsg] = useState({ devices: null, ip: null, route: null, problem: null, final: null });
  const [checking, setChecking] = useState(null);

  const stageLabel = (id) => challengeById[id]?.title || STAGES.find((s) => s.id === id)?.label || id;
  const pointsFor = (id) => challengeById[id]?.points ?? STAGES.find((s) => s.id === id)?.points ?? 0;
  const stageItems = {
    devices: [...deviceSlots.map((s) => s.id), ...devices.map((d) => d.id)],
    ip: ipCfg.questions.map((q) => q.id),
    route: ['order', 'packets'],
    problem: ['first_check'],
    final: finalQuestions.map((q) => q.id),
  };
  const itemLabel = (stage, id) => {
    if (stage === 'devices') {
      const slotIdx = deviceSlots.findIndex((s) => s.id === id);
      if (slotIdx >= 0) return `صورة ${slotIdx + 1}`;
      const dev = devices.find((d) => d.id === id);
      return dev ? `وظيفة ${dev.name}` : id;
    }
    if (stage === 'ip') return ipCfg.questions.find((q) => q.id === id)?.short || (id === 'b_ip' ? 'عنوان الكمبيوتر B' : 'الجهاز صاحب العنوان .12');
    if (stage === 'route') return id === 'order' ? 'ترتيب خطوات رحلة البيانات' : 'سؤال الحزم (Packets)';
    if (stage === 'problem') return 'أول خطوة للتحقق من المشكلة';
    if (stage === 'final') {
      const idx = finalQuestions.findIndex((q) => q.id === id);
      return idx >= 0 ? `السؤال ${idx + 1}` : id;
    }
    return id;
  };

  // Sync server-side final verification details into per-item & per-stage feedback
  useEffect(() => {
    const d = res?.details;
    if (!d) return;
    setItemFb({
      devices: d.devices || {},
      ip: d.ip || {},
      route: d.route || {},
      problem: d.problem || {},
      final: d.final || {},
    });
    const next = {};
    for (const st of ALL_STAGES) {
      const map = d[st] || {};
      const wrong = Object.keys(map).filter((k) => map[k] && !map[k].ok).map((k) => itemLabel(st, k));
      const title = st === FINAL_TAB ? 'الاختبار النهائي' : `تحدي «${stageLabel(st)}»`;
      next[st] = wrong.length
        ? { ok: false, text: `يوجد خطأ في ${title} عند: ${wrong.join('، ')} — راجع العناصر المميزة بالأحمر ثم أعد المحاولة.` }
        : { ok: true, text: `أحسنت! جميع عناصر ${title} صحيحة ✓` };
    }
    setStageMsg(next);
  }, [res]); // eslint-disable-line react-hooks/exhaustive-deps

  const routeOrderDone = routeCfg.steps.length > 0
    && routeOrder.length === routeCfg.steps.length
    && routeCfg.steps.every((s) => routeOrder.includes(s.id));
  const stageDone = {
    devices: deviceSlots.filter((s) => slotsAns[s.id]).length + devices.filter((d) => funcsAns[d.id]).length,
    ip: ipCfg.questions.filter((q) => ipAns[q.id]).length,
    route: (routeOrderDone ? 1 : 0) + (routeAns.packets ? 1 : 0),
    problem: problemAns.first_check ? 1 : 0,
    final: finalQuestions.filter((q) => finalAns[q.id]).length,
  };
  const totalCount = ALL_STAGES.reduce((n, st) => n + stageItems[st].length, 0);
  const doneCount = ALL_STAGES.reduce((n, st) => n + stageDone[st], 0);
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const stageVerifiedOk = (st, ids) => finalSuccess || (ids.length > 0 && ids.every((id) => itemFb[st]?.[id]?.ok === true));
  const stageWrongCount = (st, ids) => ids.filter((id) => itemFb[st]?.[id] && !itemFb[st][id].ok).length;
  const stageStatus = Object.fromEntries(ALL_STAGES.map((st) => [
    st,
    stageVerifiedOk(st, stageItems[st]) ? 'ok' : stageWrongCount(st, stageItems[st]) > 0 ? 'bad' : null,
  ]));
  const verifiedChallenges = STAGES.filter((s) => stageVerifiedOk(s.id, stageItems[s.id])).length;

  const clearItemFeedback = (stage, ids) => {
    const list = Array.isArray(ids) ? ids : [ids];
    setItemFb((prev) => {
      let changed = false;
      const nextStage = { ...prev[stage] };
      for (const id of list) {
        if (nextStage[id]) { delete nextStage[id]; changed = true; }
      }
      return changed ? { ...prev, [stage]: nextStage } : prev;
    });
    setStageMsg((prev) => (prev[stage] ? { ...prev, [stage]: null } : prev));
  };

  async function verifyStage(stageId) {
    if (locked || checking) return;
    if (!taskId || taskId === 't1') {
      setStageMsg((prev) => ({
        ...prev,
        [stageId]: { ok: false, warn: true, text: 'التحقق من التحدي يعمل عند فتح المختبر داخل الغرفة المتصلة بقاعدة البيانات.' },
      }));
      return;
    }
    let payload;
    if (stageId === 'devices') payload = { check_stage: 'devices', devices: { slots: slotsAns, functions: funcsAns } };
    else if (stageId === 'ip') payload = { check_stage: 'ip', ip: ipAns };
    else if (stageId === 'route') payload = { check_stage: 'route', route: { order: routeOrder, packets: routeAns.packets || '' } };
    else if (stageId === 'problem') payload = { check_stage: 'problem', problem: problemAns };
    else return;

    setChecking(stageId);
    const { data, error } = await supabase.rpc('submit_lab', { p_task: taskId, p_response: payload });
    setChecking(null);
    if (error || !data || !data.items) {
      setStageMsg((prev) => ({
        ...prev,
        [stageId]: {
          ok: false,
          text: error?.message?.includes('too many') ? 'محاولات كثيرة، انتظر دقيقة ثم أعد المحاولة.' : 'تعذر التحقق من التحدي حاليًا، حاول مرة أخرى.',
        },
      }));
      return;
    }
    setItemFb((prev) => ({ ...prev, [stageId]: data.items }));
    const wrongLabels = stageItems[stageId].filter((id) => data.items[id] && !data.items[id].ok).map((id) => itemLabel(stageId, id));
    setStageMsg((prev) => ({
      ...prev,
      [stageId]: data.stage_ok
        ? { ok: true, text: `ممتاز! جميع عناصر تحدّي «${stageLabel(stageId)}» صحيحة ✓ (قيمة التحدي: ${pointsFor(stageId)} نقطة من 100).` }
        : {
            ok: false,
            text: wrongLabels.length
              ? `ليست الإجابة صحيحة بعد في: ${wrongLabels.join('، ')} — راجع العناصر المميزة بالأحمر ثم أعد التحقق.`
              : 'بعض الإجابات غير صحيحة — راجع العناصر المميزة بالأحمر ثم أعد التحقق.',
          },
    }));
  }

  function placeDevice(slotId, deviceId) {
    if (locked || !deviceId || !devices.some((d) => d.id === deviceId)) return;
    const nextSlots = { ...slotsAns };
    let previousSlot = null;
    for (const [sid, did] of Object.entries(nextSlots)) {
      if (did === deviceId) {
        delete nextSlots[sid];
        if (sid !== slotId) previousSlot = sid;
      }
    }
    nextSlots[slotId] = deviceId;
    clearItemFeedback('devices', previousSlot ? [slotId, previousSlot] : [slotId]);
    setSelectedChip(null);
    set({ ...val, devices: { ...deviceVals, slots: nextSlots, functions: funcsAns } });
  }

  function removeFromSlot(slotId) {
    if (locked) return;
    const nextSlots = { ...slotsAns };
    delete nextSlots[slotId];
    clearItemFeedback('devices', slotId);
    set({ ...val, devices: { ...deviceVals, slots: nextSlots, functions: funcsAns } });
  }

  function setDeviceFunction(deviceId, value) {
    if (locked) return;
    clearItemFeedback('devices', deviceId);
    set({ ...val, devices: { ...deviceVals, slots: slotsAns, functions: { ...funcsAns, [deviceId]: value } } });
  }

  function setIp(id, value) {
    if (locked) return;
    clearItemFeedback('ip', id);
    set({ ...val, ip: { ...ipAns, [id]: value } });
  }

  function setRoutePackets(oid) {
    if (locked) return;
    clearItemFeedback('route', 'packets');
    set({ ...val, route: { ...routeAns, order: routeOrder, packets: oid } });
  }

  function moveStep(index, dir) {
    if (locked) return;
    const target = index + dir;
    if (target < 0 || target >= routeOrder.length) return;
    const next = [...routeOrder];
    [next[index], next[target]] = [next[target], next[index]];
    clearItemFeedback('route', 'order');
    set({ ...val, route: { ...routeAns, order: next, packets: routeAns.packets || '' } });
  }

  function setProblem(oid) {
    if (locked) return;
    clearItemFeedback('problem', 'first_check');
    set({ ...val, problem: { ...problemAns, first_check: oid } });
  }

  function setFinal(qid, oid) {
    if (locked) return;
    clearItemFeedback('final', qid);
    set({ ...val, final: { ...finalAns, [qid]: oid } });
  }

  function renderMcq(q, value, onPick, fb, name) {
    return (
      <fieldset key={q.id} className={`en-mcq${fb ? (fb.ok ? ' is-ok' : ' is-bad') : ''}`}>
        <legend>
          <span className="en-mcq-prompt">{q.prompt}</span>
          {fb && (
            <span className={`en-item-badge ${fb.ok ? 'ok' : 'bad'}`} aria-label={fb.ok ? 'إجابة صحيحة' : 'إجابة غير صحيحة'}>
              {fb.ok ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
            </span>
          )}
        </legend>
        <div className="en-opts">
          {q.options.map((o) => {
            const selected = value === o.id;
            const state = selected && fb ? (fb.ok ? ' is-ok' : ' is-bad') : '';
            return (
              <label key={o.id} className={`en-opt${selected ? ' sel' : ''}${state}`}>
                <input type="radio" name={name} value={o.id} checked={selected} onChange={() => onPick(o.id)} />
                <span>{o.text}</span>
                {selected && fb && (fb.ok ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />)}
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  }

  function renderCheckBar(stageId, points) {
    const ids = stageItems[stageId];
    const doneHere = stageDone[stageId];
    const totalHere = ids.length;
    const canCheck = totalHere > 0 && doneHere === totalHere && !locked;
    const status = stageStatus[stageId];
    const msg = stageMsg[stageId];
    const isBusy = checking === stageId;
    return (
      <div className="en-check-wrap">
        <div className="en-check-row">
          <button
            type="button"
            className={`en-check-btn${status === 'ok' ? ' ok' : ''}`}
            disabled={!canCheck || isBusy}
            onClick={() => verifyStage(stageId)}
          >
            {isBusy ? (
              <Loader2 size={15} className="spin" aria-hidden />
            ) : status === 'ok' ? (
              <CheckCircle2 size={15} aria-hidden />
            ) : (
              <ShieldCheck size={15} aria-hidden />
            )}
            <span>
              {isBusy
                ? 'جارٍ التحقق…'
                : status === 'ok'
                  ? 'تم التحقق من هذا التحدي ✓'
                  : 'تحقق من هذا التحدي'}
            </span>
          </button>
          {!locked && !canCheck && (
            <small className="en-check-hint">
              أكمل {totalHere - doneHere} من عناصر هذا التحدي لتفعيل التحقق. (قيمة التحدي: {points} نقطة)
            </small>
          )}
        </div>
        {msg && (
          <p role="status" className={`en-stage-fb ${msg.warn ? 'warn' : msg.ok ? 'ok' : 'bad'}`}>
            {msg.ok ? <CheckCircle2 size={16} aria-hidden /> : msg.warn ? <AlertTriangle size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
            <span>{msg.text}</span>
          </p>
        )}
      </div>
    );
  }

  const availableDevices = devices.filter((d) => !Object.values(slotsAns).includes(d.id));
  const routeFb = itemFb.route || {};
  const problemFb = itemFb.problem?.first_check;

  function renderDevicesPanel() {
    return (
      <>
        <div className="en-section">
          <h4 className="en-section-title"><GripVertical size={15} aria-hidden /> النشاط 1: اسحب اسم الجهاز إلى الصورة المناسبة</h4>
          <p className="en-section-hint">
            اسحب بطاقة اسم الجهاز وأفلتها فوق الصورة التي تمثله، أو اضغط البطاقة ثم اضغط الصورة. لإزالة جهاز من صورة اضغط على اسمه داخلها.
          </p>
          <div className="en-chip-pool" aria-label="أسماء الأجهزة">
            {availableDevices.length === 0 ? (
              <span className="en-pool-empty"><CheckCircle2 size={14} aria-hidden /> تم وضع جميع الأجهزة — اضغط على أي جهاز في الصورة لإزالته.</span>
            ) : availableDevices.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`en-device-chip${selectedChip === d.id ? ' sel' : ''}`}
                draggable={!locked}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', d.id);
                  e.dataTransfer.effectAllowed = 'move';
                  setSelectedChip(d.id);
                }}
                onClick={() => { if (!locked) setSelectedChip((prev) => (prev === d.id ? null : d.id)); }}
                aria-pressed={selectedChip === d.id}
                title={`اسحب أو اضغط لاختيار ${d.name}`}
              >
                <DeviceArt kind={d.art} label="" className="en-chip-ico" />
                <span>{d.name}</span>
              </button>
            ))}
          </div>
          <div className="en-slots">
            {deviceSlots.map((slot, idx) => {
              const assignedId = slotsAns[slot.id] || '';
              const assigned = devices.find((d) => d.id === assignedId);
              const fb = itemFb.devices?.[slot.id];
              return (
                <div
                  key={slot.id}
                  className={`en-device-card${fb ? (fb.ok ? ' is-ok' : ' is-bad') : ''}${dragOverSlot === slot.id ? ' is-over' : ''}`}
                >
                  <div className="en-device-art"><DeviceArt kind={slot.art} label={slot.alt || `صورة جهاز ${idx + 1}`} /></div>
                  <button
                    type="button"
                    className={`en-drop${assignedId ? ' filled' : ''}`}
                    aria-label={assignedId ? `إزالة ${assigned?.name || ''} من الصورة ${idx + 1}` : `ضع اسم الجهاز على الصورة ${idx + 1}`}
                    onDragOver={(e) => { if (locked) return; e.preventDefault(); setDragOverSlot(slot.id); }}
                    onDragLeave={() => setDragOverSlot((prev) => (prev === slot.id ? null : prev))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (locked) return;
                      setDragOverSlot(null);
                      const id = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text');
                      if (id) placeDevice(slot.id, id);
                    }}
                    onClick={() => {
                      if (locked) return;
                      if (selectedChip) placeDevice(slot.id, selectedChip);
                      else if (assignedId) removeFromSlot(slot.id);
                    }}
                  >
                    {assignedId ? <><span>{assigned?.name || assignedId}</span><X size={14} aria-hidden /></> : <span>اسحب اسم الجهاز هنا</span>}
                  </button>
                  {fb && (
                    <small className={`en-item-msg ${fb.ok ? 'ok' : 'bad'}`}>
                      {fb.ok ? 'الاسم صحيح ✓' : fb.reason === 'missing' ? 'لم تضع اسمًا بعد' : 'الاسم غير مطابق لهذه الصورة'}
                    </small>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="en-section">
          <h4 className="en-section-title"><Monitor size={15} aria-hidden /> النشاط 2: طابق كل جهاز مع وظيفته الصحيحة</h4>
          <div className="en-fn-list">
            {devices.map((d) => {
              const fb = itemFb.devices?.[d.id];
              return (
                <label key={d.id} className={`en-fn-row${fb ? (fb.ok ? ' is-ok' : ' is-bad') : ''}`}>
                  <span className="en-fn-device">
                    <DeviceArt kind={d.art} label="" className="en-fn-ico" />
                    <span><strong>{d.name}</strong><small>{d.en}</small></span>
                  </span>
                  <select
                    value={funcsAns[d.id] || ''}
                    aria-label={`وظيفة ${d.name}`}
                    onChange={(e) => setDeviceFunction(d.id, e.target.value)}
                  >
                    <option value="">اختر الوظيفة المناسبة…</option>
                    {deviceFunctions.map((f) => <option key={f.id} value={f.id}>{f.text}</option>)}
                  </select>
                  {fb && (
                    <span className={`en-item-badge ${fb.ok ? 'ok' : 'bad'}`} title={fb.ok ? 'إجابة صحيحة' : 'إجابة غير صحيحة'}>
                      {fb.ok ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  function renderIpPanel() {
    return (
      <>
        <div className="en-section">
          <h4 className="en-section-title"><Hash size={15} aria-hidden /> عناوين IP في معمل الكمبيوتر</h4>
          <div className="en-ip-grid">
            {ipCfg.computers.map((c) => (
              <div key={c.id} className="en-ip-card">
                <Monitor size={25} aria-hidden />
                <strong>{c.name}</strong>
                <code>{c.ip}</code>
              </div>
            ))}
          </div>
          <p className="en-ip-note">
            <strong>لاحظ:</strong> الأجهزة الثلاثة على نفس الشبكة لأن أول ثلاثة أجزاء من العنوان متشابهة (<bdi>192.168.1</bdi>)، ويختلف الجزء الأخير ليميّز كل جهاز عن الآخر.
          </p>
        </div>
        <div className="en-section">
          <h4 className="en-section-title"><CircleHelp size={15} aria-hidden /> النشاط: اختر الإجابة الصحيحة</h4>
          {ipCfg.questions.map((q) => renderMcq(q, ipAns[q.id] || '', (oid) => setIp(q.id, oid), itemFb.ip?.[q.id], `en-ip-${q.id}`))}
        </div>
      </>
    );
  }

  function renderRoutePanel() {
    return (
      <>
        <div className="en-section">
          <h4 className="en-section-title"><Send size={15} aria-hidden /> شاهد: كيف ينتقل الملف على شكل حزم؟</h4>
          <div className="en-anim-card">
            <div className="en-anim-head">
              <span className="en-anim-title"><Send size={14} aria-hidden /> مثال متحرك لانتقال الحزم بين كمبيوترين</span>
              <span className="en-anim-legend">3 حزم (Packets)</span>
            </div>
            <div className="en-route-anim" aria-hidden="true">
              <div className="en-anim-node"><Monitor size={28} /><span>الكمبيوتر المُرسِل</span></div>
              <div className="en-wire">
                <span className="en-packet p1">1</span>
                <span className="en-packet p2">2</span>
                <span className="en-packet p3">3</span>
              </div>
              <div className="en-anim-node"><Monitor size={28} /><span>الكمبيوتر المُستقبِل</span></div>
            </div>
            <p className="en-anim-desc">الملف يُقسَّم إلى أجزاء صغيرة (حزم) تنتقل عبر الشبكة، ثم يعيد الجهاز المستقبِل تجميعها ليعيد بناء الملف.</p>
          </div>
        </div>
        <div className="en-section">
          <h4 className="en-section-title"><ListOrdered size={15} aria-hidden /> النشاط 1: رتّب خطوات إرسال الملف من البداية إلى النهاية</h4>
          <p className="en-section-hint">استخدم السهمين الأعلى والأسفل لتحريك كل خطوة إلى ترتيبها الصحيح.</p>
          <ol className="en-order-list" aria-label="خطوات إرسال الملف">
            {routeOrder.map((id, idx) => {
              const step = routeCfg.steps.find((s) => s.id === id);
              if (!step) return null;
              return (
                <li key={id} className="en-order-item">
                  <span className="en-order-num" aria-hidden="true">{idx + 1}</span>
                  <span className="en-order-text">{step.text}</span>
                  <span className="en-order-actions">
                    <button
                      type="button"
                      aria-label={`تحريك ${step.text} للأعلى`}
                      title="أعلى"
                      disabled={locked || idx === 0}
                      onClick={() => moveStep(idx, -1)}
                    >
                      <ArrowUp size={15} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`تحريك ${step.text} للأسفل`}
                      title="أسفل"
                      disabled={locked || idx === routeOrder.length - 1}
                      onClick={() => moveStep(idx, 1)}
                    >
                      <ArrowDown size={15} aria-hidden />
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
          {routeFb.order && (
            <p role="status" className={`en-inline-fb ${routeFb.order.ok ? 'ok' : 'bad'}`}>
              {routeFb.order.ok ? <CheckCircle2 size={15} aria-hidden /> : <XCircle size={15} aria-hidden />}
              <span>{routeFb.order.ok ? 'الترتيب صحيح ✓' : 'الترتيب غير صحيح — راجع ترتيب الخطوات من اختيار الملف حتى الاستقبال.'}</span>
            </p>
          )}
        </div>
        {routeCfg.packets_question && (
          <div className="en-section">
            <h4 className="en-section-title"><Layers size={15} aria-hidden /> النشاط 2: سؤال عن الحزم</h4>
            {renderMcq(routeCfg.packets_question, routeAns.packets || '', setRoutePackets, routeFb.packets, 'en-route-packets')}
          </div>
        )}
      </>
    );
  }

  function renderProblemPanel() {
    return (
      <>
        <div className="en-problem-card">
          <div className="en-problem-art" aria-hidden="true">
            <span className="en-problem-node"><Monitor size={26} /><small>كمبيوتر المعمل</small></span>
            <span className={`en-problem-link${problemFb ? (problemFb.ok ? ' ok' : ' bad') : ''}`}><i /><i /><i /></span>
            <span className="en-problem-node"><Printer size={26} /><small>الطابعة الشبكية</small></span>
          </div>
          <p className="en-scenario">{problemCfg.scenario}</p>
        </div>
        <div className="en-section">
          <h4 className="en-section-title"><Search size={15} aria-hidden /> ما أول شيء يجب أن تتحقق منه؟</h4>
          {renderMcq(
            { id: 'first_check', prompt: 'اختر أول خطوة للتحقق من المشكلة:', options: problemCfg.options },
            problemAns.first_check || '',
            setProblem,
            problemFb,
            'en-problem',
          )}
        </div>
      </>
    );
  }

  function renderFinalPanel() {
    const status = stageStatus.final;
    return (
      <section className="en-panel" role="tabpanel" aria-label="الاختبار النهائي">
        <div className="en-panel-head">
          <div>
            <span className="en-panel-eyebrow"><ClipboardCheck size={13} aria-hidden /> الخطوة الأخيرة</span>
            <h3>الاختبار النهائي</h3>
            <p className="en-panel-intro">
              أجب عن الأسئلة الأربعة للتأكد من فهمك لأساسيات الشبكة. سيتم التحقق من إجاباتك مع جميع التحديات عند الضغط على زر «التحقق النهائي وإصدار العلم».
            </p>
          </div>
          <span className={`en-panel-status${status ? ` ${status}` : ''}`}>
            {status === 'ok' ? <><CheckCircle2 size={14} aria-hidden /> تم التحقق</> : status === 'bad' ? <><XCircle size={14} aria-hidden /> يحتاج مراجعة</> : <><CircleHelp size={14} aria-hidden /> لم يتحقق بعد</>}
          </span>
        </div>
        <div className="en-final-check">
          <h4><ClipboardCheck size={16} aria-hidden /> حالة التحديات قبل الاختبار النهائي</h4>
          <ul>
            {STAGES.map((st) => {
              const ok = stageStatus[st.id] === 'ok';
              const label = stageLabel(st.id);
              const pts = pointsFor(st.id);
              return (
                <li key={st.id} className={ok ? 'ok' : ''}>
                  {ok ? <CheckCircle2 size={15} aria-hidden /> : <CircleHelp size={15} aria-hidden />}
                  <span>{label}</span>
                  <small>{ok ? `تم التحقق ✓ (${pts} نقطة)` : `قيمة التحدي: ${pts} نقطة — لم يتم التحقق بعد`}</small>
                  {!ok && <button type="button" className="en-link-btn" onClick={() => setTab(st.id)}>اذهب للتحدي</button>}
                </li>
              );
            })}
          </ul>
          <p className="en-final-note">
            بعد الإجابة عن الأسئلة الأربعة، اضغط زر <strong>«التحقق النهائي وإصدار العلم»</strong> بالأسفل. سيتم التحقق من جميع التحديات والاختبار النهائي معًا.
          </p>
        </div>
        <div className="en-final-grid">
          {finalQuestions.map((q, idx) => renderMcq(
            { ...q, prompt: `${idx + 1}. ${q.prompt}` },
            finalAns[q.id] || '',
            (oid) => setFinal(q.id, oid),
            itemFb.final?.[q.id],
            `en-final-${q.id}`,
          ))}
        </div>
        {stageMsg.final && (
          <p role="status" className={`en-stage-fb ${stageMsg.final.ok ? 'ok' : 'bad'}`}>
            {stageMsg.final.ok ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
            <span>{stageMsg.final.text}</span>
          </p>
        )}
      </section>
    );
  }

  function renderChallengePanel(stageId) {
    const st = STAGES.find((s) => s.id === stageId) || STAGES[0];
    const ch = challengeById[stageId] || {};
    const Icon = st.icon;
    const status = stageStatus[stageId];
    const points = pointsFor(stageId);
    return (
      <section className="en-panel" role="tabpanel" aria-label={stageLabel(stageId)}>
        <div className="en-panel-head">
          <div>
            <span className="en-panel-eyebrow">
              <Icon size={13} aria-hidden /> التحدي {STAGES.findIndex((s) => s.id === stageId) + 1} من 4 · {points} نقطة
            </span>
            <h3>{stageLabel(stageId)}</h3>
            {ch.intro && <p className="en-panel-intro">{ch.intro}</p>}
          </div>
          <span className={`en-panel-status${status ? ` ${status}` : ''}`}>
            {status === 'ok' ? <><CheckCircle2 size={14} aria-hidden /> تم التحقق</> : status === 'bad' ? <><XCircle size={14} aria-hidden /> يحتاج مراجعة</> : <><CircleHelp size={14} aria-hidden /> لم يتحقق بعد</>}
          </span>
        </div>
        {stageId === 'devices' && renderDevicesPanel()}
        {stageId === 'ip' && renderIpPanel()}
        {stageId === 'route' && renderRoutePanel()}
        {stageId === 'problem' && renderProblemPanel()}
        {renderCheckBar(stageId, points)}
      </section>
    );
  }

  return (
    <div className="enlab" dir="rtl">
      <div className="en-hero">
        <div className="en-hero-copy">
          <span className="en-hero-eyebrow"><Wifi size={14} aria-hidden /> 4 تحديات · 100 نقطة · مستوى مبتدئ</span>
          <h3>اكتشف الشبكة (Explore the Network)</h3>
          <p>
            ابدأ من الصفر: تعرّف على أجهزة الشبكة، واقرأ عناوين IP، وتابع رحلة البيانات في صورة حزم، ثم اكتشف المشكلة. لكل تحدٍ تحقق خاص به، وفي النهاية اختبار قصير لإصدار العلم.
          </p>
          <div className="en-hero-steps" aria-hidden="true">
            <span><Monitor size={14} /> أجهزة الشبكة</span>
            <span><Hash size={14} /> عناوين IP</span>
            <span><Send size={14} /> حزم البيانات</span>
            <span><Search size={14} /> حل المشكلة</span>
          </div>
        </div>
        <div className="en-hero-prog" aria-label="التقدم الكلي في المختبر">
          <div className="en-hero-prog-top"><span>التقدم الكلي</span><bdi>{doneCount}/{totalCount}</bdi></div>
          <div className="en-bar" role="progressbar" aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={doneCount}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <small className="en-hero-verified">تحديات تم التحقق منها: <bdi>{verifiedChallenges}/4</bdi></small>
        </div>
      </div>

      <nav className="en-tabs" role="tablist" aria-label="تحديات مختبر اكتشف الشبكة">
        {STAGES.map((st, i) => {
          const ch = challengeById[st.id] || {};
          const Icon = st.icon;
          const active = tab === st.id;
          const status = stageStatus[st.id];
          const complete = stageItems[st.id].length > 0 && stageDone[st.id] === stageItems[st.id].length;
          return (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`en-tab${active ? ' on' : ''}${status === 'ok' ? ' verified' : status === 'bad' ? ' has-err' : complete ? ' done' : ''}`}
              onClick={() => setTab(st.id)}
            >
              <span className="en-tab-step" aria-hidden="true">
                {status === 'ok' ? <Check size={13} strokeWidth={2.6} /> : status === 'bad' ? <X size={13} strokeWidth={2.6} /> : i + 1}
              </span>
              <Icon size={15} className="en-tab-ico" aria-hidden />
              <span className="en-tab-copy">
                <b>{ch.short || ch.title || st.short}</b>
                <small>{pointsFor(st.id)} نقطة</small>
              </span>
              <bdi className="en-tab-count">
                {status === 'bad' ? `! ${stageWrongCount(st.id, stageItems[st.id])}` : `${stageDone[st.id]}/${stageItems[st.id].length}`}
              </bdi>
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={tab === FINAL_TAB}
          className={`en-tab en-tab-final${tab === FINAL_TAB ? ' on' : ''}${stageStatus.final === 'ok' ? ' verified' : stageStatus.final === 'bad' ? ' has-err' : ''}`}
          onClick={() => setTab(FINAL_TAB)}
        >
          <span className="en-tab-step" aria-hidden="true">
            {stageStatus.final === 'ok' ? <Check size={13} strokeWidth={2.6} /> : stageStatus.final === 'bad' ? <X size={13} strokeWidth={2.6} /> : 5}
          </span>
          <ClipboardCheck size={15} className="en-tab-ico" aria-hidden />
          <span className="en-tab-copy"><b>الاختبار النهائي</b><small>لإصدار العلم</small></span>
          <bdi className="en-tab-count">{stageDone.final}/{stageItems.final.length}</bdi>
        </button>
      </nav>

      {!locked && res && !res.ok && res.details && (
        <div className="en-summary-bar" role="alert">
          <div className="en-summary-title">
            <XCircle size={16} aria-hidden />
            <span>نتيجة التحقق النهائي: توجد أخطاء — اختر العنصر لفتحه وتصحيحه:</span>
          </div>
          <div className="en-summary-chips">
            {STAGES.map((st) => {
              const ids = stageItems[st.id];
              const wrongN = stageWrongCount(st.id, ids);
              const ok = wrongN === 0 && res.details.stage_ok?.[st.id];
              return (
                <button key={st.id} type="button" className={`en-sum-chip ${ok ? 'ok' : 'bad'}`} onClick={() => setTab(st.id)}>
                  {ok ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
                  <span>{stageLabel(st.id)}: {ok ? 'صحيحة' : `${wrongN} خطأ`}</span>
                </button>
              );
            })}
            {(() => {
              const finalWrong = stageWrongCount(FINAL_TAB, stageItems.final);
              const finalOk = finalWrong === 0 && res.details.stage_ok?.final;
              return (
                <button type="button" className={`en-sum-chip ${finalOk ? 'ok' : 'bad'}`} onClick={() => setTab(FINAL_TAB)}>
                  {finalOk ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
                  <span>الاختبار النهائي: {finalOk ? 'صحيح' : `${finalWrong} خطأ`}</span>
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {tab === FINAL_TAB ? renderFinalPanel() : renderChallengePanel(tab)}
    </div>
  );
}
