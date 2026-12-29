import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Battery,
  BookOpen,
  Check,
  CheckCircle2,
  CircleHelp,
  ClipboardCheck,
  ClipboardList,
  Fuel,
  GripVertical,
  HardHat,
  Info,
  Loader2,
  Search,
  ShieldCheck,
  Stethoscope,
  Wind,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ResponsiveImage from '../ResponsiveImage';
import './tractor-workshop.css';

const VERIFY_WARN = 'التحقق من المرحلة يعمل عند فتح المختبر داخل الغرفة المتصلة بقاعدة البيانات.';

const errText = (msg) => (String(msg || '').includes('too many')
  ? 'محاولات كثيرة، انتظر دقيقة ثم أعد المحاولة.'
  : 'تعذر التحقق من المرحلة حاليًا، حاول مرة أخرى.');

async function callStage(taskId, payload) {
  if (!taskId || taskId === 't1') return { warn: true };
  try {
    const { data, error } = await supabase.rpc('submit_lab', { p_task: taskId, p_response: payload });
    if (error) return { error: error.message };
    return { data };
  } catch (e) {
    return { error: e?.message || 'error' };
  }
}

function Fb({ msg }) {
  if (!msg) return null;
  return (
    <p role="status" className={`tw-fb${msg.warn ? ' warn' : msg.ok ? ' ok' : ' bad'}`}>
      {msg.ok ? <CheckCircle2 size={16} aria-hidden /> : msg.warn ? <AlertTriangle size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
      <span>{msg.text}</span>
    </p>
  );
}

function CreditsLink() {
  return (
    <a className="tw-credits" href="/labs/tractor-workshop-credits.html" target="_blank" rel="noopener noreferrer">
      <BookOpen size={13} aria-hidden /> مصادر الصور وتراخيصها
    </a>
  );
}

/* ------------------------------- المهمة 1: تعرّف على محرك الجرار ------------------------------- */

function EngineIntro({ cfg, val, set, taskId, res }) {
  const comps = useMemo(() => cfg?.components || [], [cfg]);
  const compById = useMemo(() => Object.fromEntries(comps.map((c) => [c.id, c])), [comps]);
  const explorer = cfg?.explorer_images || [];
  const matchItems = cfg?.matching_items || [];

  const locked = !!val?._done || !!res?.ok;
  const explored = Array.isArray(val?.explored) ? val.explored : [];
  const matching = val?.matching && typeof val.matching === 'object' ? val.matching : {};

  const [active, setActive] = useState(null);
  const [fb, setFb] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const allExplored = comps.length > 0 && comps.every((c) => explored.includes(c.id));
  const matchFilled = matchItems.length > 0 && matchItems.every((it) => !!matching[it.id]);
  const matchPicked = matchItems.filter((it) => !!matching[it.id]).length;
  const pct = comps.length ? Math.round((explored.length / comps.length) * 100) : 0;
  const activeComp = active ? compById[active] : null;

  // تغذية راجعة من التحقق النهائي (عند التسليم) بدون كشف الإجابات الصحيحة
  useEffect(() => {
    const d = res?.details;
    if (!d) return;
    if (d.matching && Object.keys(d.matching).length) setFb(d.matching);
    if (res.ok === false && d.stage_ok && d.stage_ok.matching === false) {
      setMsg({ ok: false, text: 'بعض المطابقات غير صحيحة — راجع الصور المميزة بالأحمر ثم أعد المحاولة.' });
    } else if (res.ok === true && d.stage_ok?.matching) {
      setMsg({ ok: true, text: 'ممتاز! جميع المطابقات صحيحة ✓' });
    }
  }, [res]);

  const openSpot = (id) => {
    setActive(id);
    if (!locked && !explored.includes(id)) set({ ...val, explored: [...explored, id] });
  };

  const pick = (slotId, compId) => {
    if (locked) return;
    setFb((prev) => {
      if (!prev[slotId]) return prev;
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setMsg(null);
    set({ ...val, matching: { ...matching, [slotId]: compId } });
  };

  async function verifyMatching() {
    if (locked || busy || !matchFilled) return;
    setBusy(true);
    const r = await callStage(taskId, { check_stage: 'matching', mode: 'engine_intro', matching });
    setBusy(false);
    if (r.warn) { setMsg({ warn: true, text: VERIFY_WARN }); return; }
    if (r.error || !r.data) { setMsg({ ok: false, text: errText(r.error) }); return; }
    setFb(r.data.items || {});
    setMsg(r.data.stage_ok
      ? { ok: true, text: 'ممتاز! جميع المطابقات صحيحة ✓ اضغط زر «تسليم إجابات المطابقة» بالأسفل لإكمال المهمة.' }
      : { ok: false, text: 'بعض الاختيارات غير صحيحة — راجع الصور المميزة بالأحمر ثم أعد المحاولة.' });
  }

  return (
    <div className="twlab tw-intro" dir="rtl">
      <div className="tw-hero">
        <div className="tw-hero-copy">
          <span className="tw-eyebrow"><HardHat size={14} aria-hidden /> أول يوم في الورشة · مهمة تمهيدية</span>
          <h3>تعرّف على محرك الجرار</h3>
          <p>{cfg?.supervisor?.greeting}</p>
        </div>
        <div className="tw-progress-card" aria-label="تقدم الاستكشاف">
          <div className="tw-progress-top"><span>المكوّنات المستكشفة</span><bdi>{explored.length}/{comps.length}</bdi></div>
          <div className="tw-bar" role="progressbar" aria-valuemin={0} aria-valuemax={comps.length} aria-valuenow={explored.length}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <small>المطابقة: <bdi>{matchPicked}/{matchItems.length}</bdi></small>
        </div>
      </div>

      <section className="tw-section" aria-label="استكشاف مكوّنات المحرك">
        <h4 className="tw-sec-title"><Search size={15} aria-hidden /> 1) استكشف المكوّنات: اضغط على النقاط المضيئة</h4>
        <p className="tw-hint">كل نقطة تفتح بطاقة فيها صورة مقربة واسم المكوّن بالعربية والإنجليزية وشرح مبسّط.</p>
        <div className="tw-explorers">
          {explorer.map((img) => (
            <figure key={img.id} className="tw-explorer">
              <div className="tw-explorer-frame">
                <ResponsiveImage src={img.image_url} alt={img.alt || ''} sizes="(max-width: 900px) 100vw, 760px" />
                {(img.spots || []).map((sp) => {
                  const comp = compById[sp.id];
                  const seen = explored.includes(sp.id);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      className={`tw-hot${seen ? ' seen' : ''}${active === sp.id ? ' on' : ''}`}
                      style={{ left: `${sp.x}%`, top: `${sp.y}%` }}
                      aria-label={`${seen ? 'إعادة فتح' : 'اكتشف'}: ${comp?.name_ar || sp.id}`}
                      aria-pressed={active === sp.id}
                      onClick={() => openSpot(sp.id)}
                    >
                      {seen ? <Check size={15} aria-hidden /> : <span className="tw-hot-dot" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              <figcaption>{img.caption}</figcaption>
            </figure>
          ))}
        </div>

        <div className="tw-comp-card" role="region" aria-live="polite" aria-label="بطاقة المكوّن">
          {activeComp ? (
            <>
              <div className="tw-comp-media">
                <ResponsiveImage src={activeComp.image_url} alt={activeComp.image_alt || activeComp.name_ar} sizes="(max-width: 700px) 100vw, 320px" />
              </div>
              <div className="tw-comp-body">
                <span className="tw-comp-tag"><CheckCircle2 size={14} aria-hidden /> مكوّن مستكشف</span>
                <h5>{activeComp.name_ar} <bdi className="tw-en">{activeComp.name_en}</bdi></h5>
                <p>{activeComp.explanation}</p>
              </div>
            </>
          ) : (
            <p className="tw-comp-empty"><Info size={16} aria-hidden /> اختر أي نقطة مضيئة في الصور أعلاه لتظهر بطاقة المكوّن هنا.</p>
          )}
        </div>
      </section>

      <section className="tw-section" aria-label="مطابقة الأسماء بالصور">
        <h4 className="tw-sec-title"><ClipboardCheck size={15} aria-hidden /> 2) طابق كل اسم مع الصورة الصحيحة</h4>
        {!allExplored ? (
          <p className="tw-lock-note" role="status">
            <CircleHelp size={16} aria-hidden /> استكشف جميع المكوّنات أولًا (<bdi>{explored.length}/{comps.length}</bdi>) لتفتح مرحلة المطابقة.
          </p>
        ) : (
          <>
            <p className="tw-hint">اختر من القائمة اسم المكوّن الظاهر في كل صورة، ثم اضغط «تحقق من المطابقة».</p>
            <div className="tw-match-grid">
              {matchItems.map((it, i) => {
                const f = fb?.[it.id];
                const value = matching[it.id] || '';
                return (
                  <div key={it.id} className={`tw-match-card${f ? (f.ok ? ' is-ok' : ' is-bad') : ''}`}>
                    <div className="tw-match-media">
                      <ResponsiveImage src={it.image_url} alt={it.alt || `صورة المكوّن ${i + 1}`} sizes="(max-width: 640px) 46vw, 220px" />
                    </div>
                    <label className="tw-match-pick">
                      <span>الصورة {i + 1}</span>
                      <select
                        value={value}
                        disabled={locked}
                        aria-label={`اسم المكوّن في الصورة ${i + 1}`}
                        onChange={(e) => pick(it.id, e.target.value)}
                      >
                        <option value="">اختر الاسم…</option>
                        {comps.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                      </select>
                    </label>
                    {f && (
                      <small className={`tw-item-msg ${f.ok ? 'ok' : 'bad'}`}>
                        {f.ok
                          ? <><Check size={13} aria-hidden /> مطابقة صحيحة</>
                          : f.reason === 'missing'
                            ? 'اختر اسمًا لهذه الصورة'
                            : <><X size={13} aria-hidden /> الاسم غير مطابق</>}
                      </small>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="tw-check-row">
              <button type="button" className="tw-btn" disabled={!matchFilled || busy || locked} onClick={verifyMatching}>
                {busy ? <Loader2 size={15} className="spin" aria-hidden /> : <ShieldCheck size={15} aria-hidden />}
                {busy ? 'جارٍ التحقق…' : 'تحقق من المطابقة'}
              </button>
              {!matchFilled && !locked && <small>أكمل اختيار اسم لكل صورة لتفعيل التحقق.</small>}
            </div>
            <Fb msg={msg} />
          </>
        )}
      </section>
      <CreditsLink />
    </div>
  );
}

/* ------------------------------- المهمة 2: بلاغ عطل — الجرار لا يعمل ------------------------------- */

const STEPS = [
  { n: 1, label: 'استلام البلاغ', icon: ClipboardList },
  { n: 2, label: 'فحص الجرار', icon: Search },
  { n: 3, label: 'اكتشاف العطل', icon: Stethoscope },
  { n: 4, label: 'تنفيذ الإصلاح', icon: Wrench },
  { n: 5, label: 'تسليم المهمة', icon: ClipboardCheck },
];

function spotIcon(id) {
  if (id === 'battery') return <Battery size={16} aria-hidden />;
  if (id === 'air_filter') return <Wind size={16} aria-hidden />;
  return <Fuel size={16} aria-hidden />;
}

function BreakdownReport({ cfg, val, set, taskId, res }) {
  const report = cfg?.report || {};
  const scene = cfg?.scene || { spots: [] };
  const inspectItems = cfg?.inspect_items || {};
  const spots = scene.spots || [];
  const diagCfg = cfg?.diagnosis || { element_options: [], reason_options: [] };
  const repairCfg = cfg?.repair || {};
  const oldItem = repairCfg.old || {};
  const newItem = repairCfg.new || {};
  const distractors = repairCfg.distractors || [];
  const shelf = [distractors[0], newItem, ...distractors.slice(1)].filter(Boolean);

  const step = Math.min(5, Math.max(1, Number(val?.step) || 1));
  const inspected = Array.isArray(val?.inspected) ? val.inspected : [];
  const diagnosis = val?.diagnosis && typeof val.diagnosis === 'object' ? val.diagnosis : { cause: '', reason: '' };
  const repair = val?.repair && typeof val.repair === 'object' ? val.repair : { removed: '', installed: '' };
  const safetyAck = !!val?.safetyAck;
  const locked = !!val?._done || !!res?.ok;

  const [spot, setSpot] = useState(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagOk, setDiagOk] = useState(false);
  const [diagFb, setDiagFb] = useState(null);
  const [diagMsg, setDiagMsg] = useState(null);
  const [selShelf, setSelShelf] = useState(null);
  const [repairBusy, setRepairBusy] = useState(false);
  const [repairMsg, setRepairMsg] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const inspectedCount = spots.filter((s) => inspected.includes(s.id)).length;
  const allInspected = spots.length > 0 && inspectedCount === spots.length;
  const oldId = oldItem.id || 'old_fuel_filter';
  const removed = !!repair.removed;
  const installed = !!repair.installed;
  const causeLabel = (diagCfg.element_options || []).find((o) => o.id === diagnosis.cause)?.text || '';
  const reasonLabel = (diagCfg.reason_options || []).find((o) => o.id === diagnosis.reason)?.text || '';

  const stepDone = {
    1: true,
    2: allInspected,
    3: diagOk || locked,
    4: installed && safetyAck,
    5: false,
  };
  const nextHint = !stepDone[step]
    ? step === 2
      ? `افحص جميع النقاط (${inspectedCount}/${spots.length}) لتفعيل الانتقال إلى التشخيص.`
      : step === 3
        ? 'تحقق من التشخيص الصحيح لتفعيل الانتقال إلى الإصلاح.'
        : step === 4
          ? !installed
            ? 'أزل الفلتر القديم وركّب البديل الصحيح لتفعيل الانتقال.'
            : 'أقرّ بملاحظة السلامة لتفعيل الانتقال إلى التسليم.'
          : ''
    : '';

  // عند إعادة فتح مهمة مكتملة (done) يظهر التقرير النهائي مباشرة
  const showInstalled = installed;

  function go(n) {
    if (locked) return;
    if (n < 1 || n > 5) return;
    if (n > step && !stepDone[step]) return;
    set({ ...val, step: n });
  }

  function openSpot(id) {
    setSpot(id);
    if (!locked && !inspected.includes(id)) set({ ...val, inspected: [...inspected, id] });
  }

  function setDiag(k, id) {
    if (locked) return;
    setDiagFb(null);
    setDiagMsg(null);
    if (diagOk) setDiagOk(false);
    set({ ...val, diagnosis: { ...diagnosis, [k]: id } });
  }

  async function verifyDiagnosis() {
    if (locked || diagBusy || diagOk || !diagnosis.cause || !diagnosis.reason) return;
    setDiagBusy(true);
    const r = await callStage(taskId, { check_stage: 'diagnosis', mode: 'breakdown_report', diagnosis });
    setDiagBusy(false);
    if (r.warn) { setDiagMsg({ warn: true, text: VERIFY_WARN }); return; }
    if (r.error || !r.data) { setDiagMsg({ ok: false, text: errText(r.error) }); return; }
    setDiagFb(r.data.items || {});
    if (r.data.stage_ok) {
      setDiagOk(true);
      setDiagMsg({ ok: true, text: 'تشخيص صحيح ✓ يمكنك الآن الانتقال إلى مرحلة الإصلاح.' });
    } else {
      setDiagOk(false);
      setDiagMsg({ ok: false, text: 'التشخيص غير صحيح — أعد مراجعة نتائج الفحص ثم حاول مرة أخرى.' });
    }
  }

  function removeOld() {
    if (locked || removed) return;
    setRepairMsg(null);
    setSelShelf(null);
    set({ ...val, repair: { removed: oldId, installed: '' } });
  }

  async function attemptInstall(item) {
    if (locked || repairBusy || installed || !item) return;
    if (!removed) {
      setRepairMsg({ ok: false, text: 'أزل فلتر الوقود القديم أولًا ثم اختر البديل وركّبه في موضعه.' });
      return;
    }
    setRepairBusy(true);
    setRepairMsg(null);
    const r = await callStage(taskId, {
      check_stage: 'repair',
      mode: 'breakdown_report',
      repair: { removed: oldId, installed: item.id },
    });
    setRepairBusy(false);
    if (r.warn) { setRepairMsg({ warn: true, text: VERIFY_WARN }); return; }
    if (r.error || !r.data) { setRepairMsg({ ok: false, text: errText(r.error) }); return; }
    if (r.data.stage_ok) {
      setSelShelf(null);
      setRepairMsg(null);
      set({ ...val, repair: { removed: oldId, installed: item.id } });
    } else {
      setSelShelf(null);
      setRepairMsg({ ok: false, text: 'هذا الفلتر لا يناسب موضع فلتر الوقود — راجع نوع الفلتر المطلوب ثم اختر البديل الصحيح.' });
    }
  }

  function onMountDrop(e) {
    e.preventDefault();
    setDragOver(false);
    if (locked || installed) return;
    const id = e.dataTransfer?.getData('text/plain') || e.dataTransfer?.getData('text');
    const item = shelf.find((x) => x.id === id);
    if (item) attemptInstall(item);
  }

  const pts = (res?.points ?? 0) > 0 ? res.points : (cfg?.reward_points ?? 0);
  const submittedDone = !!val?._done || (!!res?.ok && !res?.flag);
  const flagRevealed = !!res?.ok && !!res?.flag && !val?._done;
  const evalText = submittedDone
    ? (pts > 0 ? `ناجح — تم إنجاز المهمة وتسجيل ${pts} نقطة في سجل التدريب.` : 'ناجح — المهمة مُنجزة ومسجلة في سجل التدريب.')
    : flagRevealed
      ? `ناجح — ظهر العلم. انسخه وأدخله في إجابة المهمة بالأسفل لتسجيل النتيجة${pts > 0 ? ` (${pts} نقطة)` : ''}.`
      : `بانتظار التسليم — اضغط زر «تسليم تقرير العمل» بالأسفل للتحقق النهائي وتسجيل النتيجة (${cfg?.reward_points ?? 0} نقطة).`;

  return (
    <div className="twlab tw-report" dir="rtl">
      <nav className="tw-steps" aria-label="مراحل المهمة">
        <ol>
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isDone = s.n < step || (s.n === step && (s.n === 5 ? locked : !!stepDone[s.n]));
            return (
              <li key={s.n} className={`${s.n === step ? 'current' : ''}${isDone ? ' done' : ''}`} aria-current={s.n === step ? 'step' : undefined}>
                <span className="tw-step-n" aria-hidden="true">{isDone && s.n !== step ? <Check size={13} strokeWidth={2.8} /> : s.n}</span>
                <Icon size={15} aria-hidden />
                <span className="tw-step-label">{s.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      {step === 1 && (
        <section className="tw-panel" aria-label="استلام البلاغ">
          <div className="tw-supervisor">
            <span className="tw-avatar" aria-hidden><HardHat size={22} /></span>
            <div>
              <strong>{cfg?.supervisor?.name || 'مسؤول الورشة'} <small>{cfg?.supervisor?.role}</small></strong>
              <p>«{cfg?.supervisor?.greeting}»</p>
            </div>
          </div>
          <div className="tw-order" aria-label="أمر عمل">
            <header>
              <span className="tw-order-ico" aria-hidden><ClipboardList size={20} /></span>
              <div><small>أمر عمل</small><h5>بلاغ عطل — الجرار لا يعمل</h5></div>
              <span className="tw-pill amber">{report.status}</span>
            </header>
            <dl className="tw-order-grid">
              <div><dt>رقم البلاغ</dt><dd><bdi>{report.id}</bdi></dd></div>
              <div><dt>نوع الجرار</dt><dd>{report.tractor_type}</dd></div>
              <div><dt>الشكوى</dt><dd>{report.complaint}</dd></div>
              <div><dt>القسم</dt><dd>{report.department}</dd></div>
              <div><dt>مستوى المهمة</dt><dd>{report.level}</dd></div>
              <div><dt>الحالة</dt><dd>{report.status}</dd></div>
            </dl>
            <p className="tw-order-note"><Info size={15} aria-hidden /> مهمتك: افحص الجرار بصريًا، اجمع الأدلة، حدّد سبب العطل، نفّذ الإصلاح، ثم سلّم تقريرك.</p>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="tw-panel" aria-label="فحص الجرار">
          <div className="tw-panel-head">
            <h4><Search size={16} aria-hidden /> فحص الجرار بصريًا</h4>
            <span className="tw-count"><bdi>{inspectedCount}/{spots.length}</bdi> نقاط مفحوصة</span>
          </div>
          <p className="tw-hint">اضغط على نقاط الفحص الثلاث في صورة الجرار لتفحص كل جزء. لا يمكن الانتقال قبل فحص جميع النقاط.</p>
          <div className="tw-inspect-grid">
            <div className="tw-scene">
              <ResponsiveImage src={scene.image_url} alt={scene.alt || ''} sizes="(max-width: 900px) 100vw, 640px" priority />
              {spots.map((s) => {
                const seen = inspected.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`tw-hot tw-spot${seen ? ' seen' : ''}${spot === s.id ? ' on' : ''}`}
                    style={{ left: `${s.x}%`, top: `${s.y}%` }}
                    aria-label={`${seen ? 'إعادة فحص' : 'فحص'}: ${s.label}`}
                    aria-pressed={spot === s.id}
                    onClick={() => openSpot(s.id)}
                  >
                    {seen ? <Check size={15} aria-hidden /> : <Search size={15} aria-hidden />}
                    <span className="tw-spot-tag" aria-hidden="true">{s.label}</span>
                  </button>
                );
              })}
              <span className="tw-scene-cap">{scene.caption}</span>
            </div>
            <div className="tw-inspect-panel">
              {spot && inspectItems[spot] ? (() => {
                const it = inspectItems[spot];
                return (
                  <article className="tw-inspect-card" aria-live="polite">
                    <div className="tw-inspect-media">
                      <ResponsiveImage src={it.image_url} alt={it.image_alt || it.name_ar} sizes="(max-width: 700px) 100vw, 260px" />
                    </div>
                    <div className="tw-inspect-body">
                      <span className="tw-comp-tag"><Search size={13} aria-hidden /> نتيجة الفحص</span>
                      <h5>{it.name_ar} <bdi className="tw-en">{it.name_en}</bdi></h5>
                      <p className="tw-desc">{it.description}</p>
                      <p className="tw-result"><strong>النتيجة:</strong> {it.result}</p>
                    </div>
                  </article>
                );
              })() : (
                <p className="tw-panel-empty"><Info size={16} aria-hidden /> اختر نقطة فحص من الصورة لعرض الصورة المقربة ووصف الفحص ونتيجته.</p>
              )}
              <ul className="tw-check-list" aria-label="قائمة نقاط الفحص">
                {spots.map((s) => {
                  const done = inspected.includes(s.id);
                  return (
                    <li key={s.id} className={done ? 'done' : ''}>
                      {done ? <CheckCircle2 size={15} aria-hidden /> : <CircleHelp size={15} aria-hidden />} {s.label}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="tw-panel" aria-label="اكتشاف العطل">
          <div className="tw-panel-head">
            <h4><Stethoscope size={16} aria-hidden /> اكتشاف العطل</h4>
          </div>
          <div className="tw-findings" aria-label="تقرير الفحص">
            <h5><ClipboardList size={16} aria-hidden /> تقرير الفحص الأولي</h5>
            <ul>
              {spots.map((s) => {
                const it = inspectItems[s.id];
                if (!it) return null;
                return (
                  <li key={s.id}>
                    <span className="tw-find-ico" aria-hidden>{spotIcon(s.id)}</span>
                    <div><strong>{it.name_ar}</strong><p>{it.result}</p></div>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="tw-diag">
            <fieldset className={`tw-opts${diagFb?.cause && !diagFb.cause.ok ? ' has-err' : ''}${diagFb?.cause?.ok ? ' is-ok' : ''}`}>
              <legend>{diagCfg.element_prompt || 'ما العنصر المسبب للمشكلة؟'}</legend>
              {(diagCfg.element_options || []).map((o) => (
                <label key={o.id} className={`tw-radio${diagnosis.cause === o.id ? ' sel' : ''}`}>
                  <input type="radio" name="tw-cause" checked={diagnosis.cause === o.id} disabled={locked} onChange={() => setDiag('cause', o.id)} />
                  <span>{o.text}</span>
                </label>
              ))}
              {diagFb?.cause && !diagFb.cause.ok && (
                <small className="tw-item-msg bad"><X size={13} aria-hidden /> {diagFb.cause.reason === 'missing' ? 'اختر عنصرًا' : 'هذا العنصر ليس المسبب للمشكلة'}</small>
              )}
            </fieldset>
            <fieldset className={`tw-opts${diagFb?.reason && !diagFb.reason.ok ? ' has-err' : ''}${diagFb?.reason?.ok ? ' is-ok' : ''}`}>
              <legend>{diagCfg.reason_prompt || 'ما سبب العطل؟'}</legend>
              {(diagCfg.reason_options || []).map((o) => (
                <label key={o.id} className={`tw-radio${diagnosis.reason === o.id ? ' sel' : ''}`}>
                  <input type="radio" name="tw-reason" checked={diagnosis.reason === o.id} disabled={locked} onChange={() => setDiag('reason', o.id)} />
                  <span>{o.text}</span>
                </label>
              ))}
              {diagFb?.reason && !diagFb.reason.ok && (
                <small className="tw-item-msg bad"><X size={13} aria-hidden /> {diagFb.reason.reason === 'missing' ? 'اختر سببًا' : 'هذا السبب غير صحيح'}</small>
              )}
            </fieldset>
          </div>
          <div className="tw-check-row">
            <button
              type="button"
              className="tw-btn"
              disabled={!diagnosis.cause || !diagnosis.reason || diagBusy || diagOk || locked}
              onClick={verifyDiagnosis}
            >
              {diagBusy ? <Loader2 size={15} className="spin" aria-hidden /> : diagOk ? <CheckCircle2 size={15} aria-hidden /> : <ShieldCheck size={15} aria-hidden />}
              {diagBusy ? 'جارٍ التحقق…' : diagOk ? 'تم التحقق من التشخيص ✓' : 'تحقق من التشخيص'}
            </button>
          </div>
          <Fb msg={diagMsg} />
        </section>
      )}

      {step === 4 && (
        <section className="tw-panel" aria-label="تنفيذ الإصلاح">
          <div className="tw-panel-head">
            <h4><Wrench size={16} aria-hidden /> {repairCfg.title || 'تنفيذ الإصلاح'}</h4>
          </div>
          <p className="tw-hint">{repairCfg.instruction}</p>
          <div className="tw-workspace">
            <div className="tw-mount-wrap">
              <span className="tw-ws-label"><Wrench size={14} aria-hidden /> موضع تركيب الفلتر</span>
              <div
                className={`tw-mount${dragOver ? ' over' : ''}${showInstalled ? ' done' : removed ? ' empty' : ' occupied'}`}
                onDragOver={(e) => { if (locked || showInstalled) return; e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onMountDrop}
              >
                {showInstalled ? (
                  <div className="tw-installed" role="status">
                    <span className="tw-ws-media">
                      <ResponsiveImage src={newItem.image_url} alt={newItem.image_alt || newItem.name_ar} sizes="(max-width: 640px) 60vw, 220px" />
                    </span>
                    <strong>{newItem.name_ar}</strong>
                    <span className="tw-pill ok"><CheckCircle2 size={13} aria-hidden /> مركّب في الموضع</span>
                  </div>
                ) : !removed ? (
                  <div className="tw-old">
                    <span className="tw-ws-media">
                      <ResponsiveImage src={oldItem.image_url} alt={oldItem.image_alt || oldItem.name_ar} sizes="(max-width: 640px) 60vw, 220px" />
                    </span>
                    <strong>{oldItem.name_ar}</strong>
                    <button type="button" className="tw-btn danger" onClick={removeOld} disabled={locked}>
                      <X size={15} aria-hidden /> إزالة الفلتر القديم
                    </button>
                  </div>
                ) : (
                  <div className="tw-empty">
                    <span className="tw-empty-ico" aria-hidden><Wrench size={22} /></span>
                    <p>{selShelf ? 'اضغط لتثبيت الفلتر المحدد من الرف في موضعه.' : 'موضع التركيب فارغ. اختر الفلتر البديل من الرف أولًا.'}</p>
                    <button
                      type="button"
                      className="tw-btn"
                      disabled={!selShelf || repairBusy || locked}
                      onClick={() => {
                        const item = shelf.find((x) => x.id === selShelf);
                        if (item) attemptInstall(item);
                      }}
                    >
                      {repairBusy ? <Loader2 size={15} className="spin" aria-hidden /> : <Wrench size={15} aria-hidden />}
                      {selShelf ? `ركّب ${shelf.find((x) => x.id === selShelf)?.name_ar || 'الفلتر'} هنا` : 'اختر فلترًا من الرف'}
                    </button>
                  </div>
                )}
              </div>
            </div>
            {!showInstalled && (
              <div className="tw-shelf-wrap">
                <span className="tw-ws-label"><GripVertical size={14} aria-hidden /> رف الفلاتر — اسحب الفلتر إلى موضع التركيب أو اضغطه ثم اضغط «ركّب هنا»</span>
                <div className="tw-shelf" aria-label="رف الفلاتر">
                  {shelf.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`tw-shelf-item${selShelf === item.id ? ' sel' : ''}`}
                      aria-label={item.name_ar}
                      aria-pressed={selShelf === item.id}
                      draggable={!locked && !showInstalled}
                      onDragStart={(e) => {
                        e.dataTransfer?.setData('text/plain', item.id);
                        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                        setSelShelf(item.id);
                      }}
                      onClick={() => {
                        if (locked || showInstalled) return;
                        setRepairMsg(null);
                        setSelShelf((prev) => (prev === item.id ? null : item.id));
                      }}
                    >
                      <span className="tw-shelf-media">
                        <ResponsiveImage src={item.image_url} alt={item.image_alt || item.name_ar} sizes="(max-width: 640px) 40vw, 150px" />
                      </span>
                      <span className="tw-shelf-name">{item.name_ar}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {repairMsg && !showInstalled && <Fb msg={repairMsg} />}
          {showInstalled && (
            <>
              <div className="tw-success" role="status">
                <CheckCircle2 size={20} aria-hidden />
                <div><strong>نجاح التركيب</strong><span>تم تركيب {newItem.name_ar} في موضعه بنجاح.</span></div>
              </div>
              <div className="tw-safety">
                <div className="tw-safety-head"><ShieldCheck size={18} aria-hidden /><strong>ملاحظة السلامة</strong></div>
                <p>{repairCfg.safety_note}</p>
                <label className="tw-ack">
                  <input
                    type="checkbox"
                    checked={safetyAck}
                    disabled={locked}
                    onChange={(e) => set({ ...val, safetyAck: e.target.checked })}
                  />
                  <span>أقرّ بأنني قرأت الملاحظة وفهمت أن هذه بيئة تدريبية، وأن الصيانة الفعلية تتطلب دليل الشركة المصنعة واحتياطات السلامة وإشراف مختص.</span>
                </label>
              </div>
            </>
          )}
        </section>
      )}

      {step === 5 && (
        <section className="tw-panel" aria-label="تسليم المهمة">
          <div className="tw-supervisor closing">
            <span className="tw-avatar" aria-hidden><HardHat size={22} /></span>
            <div>
              <strong>{cfg?.supervisor?.name || 'مسؤول الورشة'} <small>{cfg?.supervisor?.role}</small></strong>
              <p>«{cfg?.closing?.supervisor_message}»</p>
            </div>
          </div>
          <article className="tw-report-card" aria-label="تقرير العمل النهائي">
            <header>
              <ClipboardCheck size={19} aria-hidden />
              <h5>تقرير العمل النهائي</h5>
              <span className="tw-pill"><bdi>{report.id}</bdi></span>
            </header>
            <dl>
              <div>
                <dt>الشكوى الأصلية</dt>
                <dd>{report.complaint}</dd>
              </div>
              <div>
                <dt>نتائج الفحص</dt>
                <dd>
                  <ul className="tw-report-list">
                    {spots.map((s) => {
                      const it = inspectItems[s.id];
                      return <li key={s.id}><strong>{it?.name_ar || s.label}:</strong> {it?.result}</li>;
                    })}
                  </ul>
                </dd>
              </div>
              <div>
                <dt>سبب العطل</dt>
                <dd>{causeLabel || reasonLabel ? `${causeLabel}${reasonLabel ? ` — ${reasonLabel}` : ''}` : 'تم تحديد العنصر المسبب وسببه أثناء التشخيص.'}</dd>
              </div>
              <div>
                <dt>الإجراء التصحيحي</dt>
                <dd>إزالة {oldItem.name_ar || 'فلتر الوقود القديم'} وتركيب {newItem.name_ar || 'فلتر الوقود الجديد'} في موضعه.</dd>
              </div>
              <div>
                <dt>نتيجة تقييم الطالب</dt>
                <dd className={submittedDone ? 'ok' : ''}>{evalText}</dd>
              </div>
            </dl>
          </article>
        </section>
      )}

      {step < 5 && (
        <div className="tw-nav">
          <button type="button" className="tw-btn ghost" disabled={step === 1 || locked} onClick={() => go(step - 1)}>
            <ArrowRight size={15} aria-hidden /> السابق
          </button>
          <button type="button" className="tw-btn" disabled={!stepDone[step] || locked} onClick={() => go(step + 1)}>
            التالي <ArrowLeft size={15} aria-hidden />
          </button>
          {nextHint && <small className="tw-nav-hint" role="status">{nextHint}</small>}
        </div>
      )}

      <CreditsLink />
    </div>
  );
}

export default function TractorWorkshopLab(props) {
  const mode = props?.cfg?.mode || props?.val?.mode;
  if (mode === 'engine_intro') return <EngineIntro {...props} />;
  return <BreakdownReport {...props} />;
}
