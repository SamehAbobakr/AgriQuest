import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CircleHelp,
  FileText,
  GripVertical,
  LayoutTemplate,
  Loader2,
  PenLine,
  PencilRuler,
  RotateCcw,
  Shapes,
  ShieldCheck,
  Table2,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { clearLabItemFeedback } from '../../lib/labFeedback';
import ToolIcon from './engineeringDrawingArt';
import './engineering-drawing.css';

const STAGES = [
  { id: 'tools', icon: PencilRuler, title: 'اختيار الأدوات', short: 'اختيار الأدوات' },
  { id: 'lines', icon: PenLine, title: 'رسم الخطوط', short: 'رسم الخطوط' },
  { id: 'shapes', icon: Shapes, title: 'إنشاء الأشكال', short: 'إنشاء الأشكال' },
  { id: 'board', icon: LayoutTemplate, title: 'تنظيم اللوحة', short: 'تنظيم اللوحة' },
];
const STAGE_IDS = STAGES.map((s) => s.id);
const BOARD_ICONS = { title: FileText, lines: PenLine, shapes: Shapes, data: Table2 };

// Concise, stage-specific guidance (the task page already carries the general instructions).
const STAGE_GUIDE = {
  tools: 'اسحب الأداة المناسبة إلى كل عملية، أو اضغط الأداة ثم العملية.',
  lines: 'اختر الأداة المطلوبة لكل خط، ثم ارسمه على الورقة بالسحب.',
  shapes: 'اختر الأداة المطلوبة لكل شكل، ثم ارسمه على الورقة بالسحب.',
  board: 'اسحب كل عنصر إلى مكانه المناسب على اللوحة، أو اضغط العنصر ثم المكان.',
};

// Only the tools actually needed in each drawing stage are shown in its toolbar.
const STAGE_TOOLS = {
  lines: ['ruler', 'set_square'],
  shapes: ['ruler', 'compass'],
};
const TOOL_NOTES = {
  ruler: 'ترسم الخطوط والأشكال المستقيمة بأي زاوية.',
  set_square: 'تثبّت الخط تلقائيًا على زوايا 0° أو 45° أو 90°.',
  compass: 'ترسم دائرة من المركز إلى المحيط.',
  protractor: 'تقيس الزوايا.',
  drawing_board: 'تثبّت ورقة الرسم.',
};
// Requirements are stated explicitly per item (including the required tool) so every task is clear.
const TASK_SPECS = {
  lines: {
    horizontal: 'بالمسطرة الهندسية: خط أفقي مستقيم بطول 40 وحدة على الأقل.',
    vertical: 'بالمثلث الهندسي: خط رأسي مستقيم بطول 40 وحدة على الأقل.',
    inclined: 'بالمثلث الهندسي: خط مائل بزاوية 45° (يثبّت المثلث الزاوية تلقائيًا).',
  },
  shapes: {
    square: 'بالمسطرة الهندسية: مربع متساوي العرض والارتفاع (الضلع 36 وحدة على الأقل).',
    rectangle: 'بالمسطرة الهندسية: مستطيل بحيث يكون الطول 1.3 ضعف العرض على الأقل.',
    circle: 'بالفرجار: دائرة نصف قطرها من 20 إلى 160 وحدة.',
  },
};

// Drawing paper coordinate space (SVG viewBox). All coordinates are stored as-is and validated on the server.
const PAPER_W = 640;
const PAPER_H = 400;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;
const hasDrawing = (item) => !!item
  && typeof item.tool === 'string'
  && [item.x1, item.y1, item.x2, item.y2].every((n) => Number.isFinite(n));

// The set square locks a stroke to the nearest standard angle (0°, 45°, 90°, ...).
function applyToolConstraint(mode, tool, x1, y1, x2, y2) {
  if (mode !== 'lines' || tool !== 'set_square') return { x: x2, y: y2 };
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return { x: x2, y: y2 };
  const step = Math.PI / 4;
  const ang = Math.round(Math.atan2(dy, dx) / step) * step;
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  let maxLen = len;
  if (cs > 1e-6) maxLen = Math.min(maxLen, (PAPER_W - 4 - x1) / cs);
  else if (cs < -1e-6) maxLen = Math.min(maxLen, (4 - x1) / cs);
  if (sn > 1e-6) maxLen = Math.min(maxLen, (PAPER_H - 4 - y1) / sn);
  else if (sn < -1e-6) maxLen = Math.min(maxLen, (4 - y1) / sn);
  maxLen = Math.max(0, maxLen);
  return { x: round1(x1 + maxLen * cs), y: round1(y1 + maxLen * sn) };
}

function fbMessage(stage, fb) {
  if (!fb) return '';
  if (fb.ok) return 'صحيح ✓';
  if (fb.reason === 'missing') {
    if (stage === 'tools') return 'لم تختر أداة بعد';
    if (stage === 'board') return 'لم تضع العنصر بعد';
    return 'لم ترسم بعد';
  }
  if (stage === 'tools') return 'الأداة غير مناسبة لهذه العملية';
  if (stage === 'board') return 'المكان غير مناسب لهذا العنصر';
  if (fb.reason === 'bad_tool') return 'الأداة المستخدمة غير مناسبة';
  if (fb.reason === 'bad_geometry') {
    return stage === 'lines'
      ? 'أعد رسم الخط بحيث يطابق الاتجاه والطول المطلوبين'
      : 'أعد رسم الشكل بحيث يطابق النوع والأبعاد المطلوبة';
  }
  if (fb.reason === 'bad_geometry_and_tool') return 'الأداة والرسم غير مطابقين للمطلوب';
  return 'غير صحيح';
}

function lineReadout(item) {
  if (!hasDrawing(item)) return '';
  const dx = Math.abs(item.x2 - item.x1);
  const dy = Math.abs(item.y2 - item.y1);
  const len = Math.hypot(dx, dy);
  const deg = len ? Math.round((Math.atan2(dy, dx) * 180) / Math.PI) : 0;
  return `الطول ${Math.round(len)} · الزاوية ${deg}°`;
}

export default function EngineeringDrawingLab({ cfg, val, set, taskId, res }) {
  const tools = cfg?.tools || [];
  const toolTasks = cfg?.tool_tasks || [];
  const lineTasks = cfg?.line_tasks || [];
  const shapeTasks = cfg?.shape_tasks || [];
  const zones = cfg?.board?.zones || [];
  const boardItems = cfg?.board?.items || [];
  const stageInfo = Object.fromEntries((cfg?.stages || []).map((s) => [s.id, s]));

  const locked = !!val?._done;
  const finalSuccess = !!res?.ok;
  const frozen = locked || finalSuccess;
  const toolsAns = val?.tools || {};
  const linesAns = val?.lines || {};
  const shapesAns = val?.shapes || {};
  const boardAns = val?.board || {};

  const [tab, setTab] = useState('tools');
  const [itemFb, setItemFb] = useState({ tools: {}, lines: {}, shapes: {}, board: {} });
  const [stageMsg, setStageMsg] = useState({ tools: null, lines: null, shapes: null, board: null });
  const [checking, setChecking] = useState(null);
  // tools stage
  const [pickedTool, setPickedTool] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  // drawing stages
  const [selectedTool, setSelectedTool] = useState('ruler');
  const [activeLine, setActiveLine] = useState(
    () => lineTasks.find((l) => !hasDrawing(val?.lines?.[l.id]))?.id || lineTasks[0]?.id || 'horizontal',
  );
  const [activeShape, setActiveShape] = useState(
    () => shapeTasks.find((s) => !hasDrawing(val?.shapes?.[s.id]))?.id || shapeTasks[0]?.id || 'square',
  );
  const [draft, setDraft] = useState(null);
  const [selBoardItem, setSelBoardItem] = useState(null);
  const svgRef = useRef(null);
  const dragRef = useRef(null);

  function stageTitle(id) {
    return stageInfo[id]?.title || STAGES.find((s) => s.id === id)?.title || id;
  }
  function stagePoints(id) {
    return stageInfo[id]?.points ?? 0;
  }
  function itemLabel(stage, id) {
    if (stage === 'tools') {
      const t = toolTasks.find((x) => x.id === id);
      return t?.short || t?.text || id;
    }
    if (stage === 'lines') return lineTasks.find((l) => l.id === id)?.label || id;
    if (stage === 'shapes') return shapeTasks.find((s) => s.id === id)?.label || id;
    if (stage === 'board') return boardItems.find((i) => i.id === id)?.label || id;
    return id;
  }

  // Sync server-side final verification details into per-item and per-stage feedback.
  useEffect(() => {
    const d = res?.details;
    if (!d) return;
    setItemFb({
      tools: d.tools || {},
      lines: d.lines || {},
      shapes: d.shapes || {},
      board: d.board || {},
    });
    const next = {};
    for (const st of STAGE_IDS) {
      const map = d[st] || {};
      const wrong = Object.keys(map).filter((k) => map[k] && !map[k].ok).map((k) => itemLabel(st, k));
      const title = stageTitle(st);
      next[st] = wrong.length
        ? { ok: false, text: `يوجد خطأ في مرحلة «${title}» عند: ${wrong.join('، ')} — راجع العناصر المميزة بالأحمر ثم أعد المحاولة.` }
        : { ok: true, text: `أحسنت! جميع عناصر مرحلة «${title}» صحيحة ✓` };
    }
    setStageMsg(next);
  }, [res]); // eslint-disable-line react-hooks/exhaustive-deps

  const stageItems = {
    tools: toolTasks.map((t) => t.id),
    lines: lineTasks.map((l) => l.id),
    shapes: shapeTasks.map((s) => s.id),
    board: boardItems.map((i) => i.id),
  };
  const stageDone = {
    tools: toolTasks.filter((t) => toolsAns[t.id]).length,
    lines: lineTasks.filter((l) => hasDrawing(linesAns[l.id])).length,
    shapes: shapeTasks.filter((s) => hasDrawing(shapesAns[s.id])).length,
    board: boardItems.filter((i) => boardAns[i.id]).length,
  };
  const totalCount = STAGE_IDS.reduce((n, st) => n + stageItems[st].length, 0);
  const doneCount = STAGE_IDS.reduce((n, st) => n + stageDone[st], 0);
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const stageVerifiedOk = (st, ids) => finalSuccess || (ids.length > 0 && ids.every((id) => itemFb[st]?.[id]?.ok === true));
  const stageWrongCount = (st, ids) => ids.filter((id) => itemFb[st]?.[id] && !itemFb[st][id].ok).length;
  const stageStatus = Object.fromEntries(STAGE_IDS.map((st) => [
    st,
    stageVerifiedOk(st, stageItems[st]) ? 'ok' : stageWrongCount(st, stageItems[st]) > 0 ? 'bad' : null,
  ]));
  const allVerified = STAGES.every((s) => stageVerifiedOk(s.id, stageItems[s.id]));

  const clearItemFeedback = (stage, ids) => clearLabItemFeedback(stage, ids, setItemFb, setStageMsg);

  async function verifyStage(stageId) {
    if (frozen || checking) return;
    if (!taskId || taskId === 't1') {
      setStageMsg((prev) => ({
        ...prev,
        [stageId]: { ok: false, warn: true, text: 'التحقق من المرحلة يعمل عند فتح المختبر داخل الغرفة المتصلة بقاعدة البيانات.' },
      }));
      return;
    }
    const payload = { check_stage: stageId, tools: toolsAns, lines: linesAns, shapes: shapesAns, board: boardAns };
    setChecking(stageId);
    const { data, error } = await supabase.rpc('submit_lab', { p_task: taskId, p_response: payload });
    setChecking(null);
    if (error || !data || !data.items) {
      setStageMsg((prev) => ({
        ...prev,
        [stageId]: {
          ok: false,
          text: error?.message?.includes('too many') ? 'محاولات كثيرة، انتظر دقيقة ثم أعد المحاولة.' : 'تعذر التحقق من المرحلة حاليا، حاول مرة أخرى.',
        },
      }));
      return;
    }
    setItemFb((prev) => ({ ...prev, [stageId]: data.items }));
    const wrongLabels = stageItems[stageId].filter((id) => data.items[id] && !data.items[id].ok).map((id) => itemLabel(stageId, id));
    setStageMsg((prev) => ({
      ...prev,
      [stageId]: data.stage_ok
        ? { ok: true, text: `ممتاز! جميع عناصر مرحلة «${stageTitle(stageId)}» صحيحة ✓ (+${stagePoints(stageId)} نقطة).` }
        : {
            ok: false,
            text: wrongLabels.length
              ? `ليست الإجابة صحيحة بعد في: ${wrongLabels.join('، ')} — راجع العناصر المميزة بالأحمر ثم أعد المحاولة.`
              : 'بعض العناصر غير صحيحة — راجع العناصر المميزة بالأحمر ثم أعد المحاولة.',
          },
    }));
  }

  // ---------- Stage 1: tools drag & drop ----------
  function placeTool(taskKey, toolId) {
    if (frozen || !toolId || !tools.some((t) => t.id === toolId)) return;
    const next = { ...toolsAns };
    const affected = new Set([taskKey]);
    let previous = null;
    for (const [tid, usedId] of Object.entries(next)) {
      if (usedId === toolId) {
        delete next[tid];
        if (tid !== taskKey) {
          affected.add(tid);
          previous = tid;
        }
      }
    }
    next[taskKey] = toolId;
    clearItemFeedback('tools', [...affected]);
    setPickedTool(null);
    if (previous) setPickedTool(null);
    set({ ...val, tools: next });
  }

  function removeTool(taskKey) {
    if (frozen) return;
    const next = { ...toolsAns };
    delete next[taskKey];
    clearItemFeedback('tools', taskKey);
    set({ ...val, tools: next });
  }

  // ---------- Stages 2 & 3: drawing on paper ----------
  function eventPoint(e) {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      x: round1(clamp(((e.clientX - r.left) / r.width) * PAPER_W, 4, PAPER_W - 4)),
      y: round1(clamp(((e.clientY - r.top) / r.height) * PAPER_H, 4, PAPER_H - 4)),
    };
  }

  function onPaperDown(e) {
    if (frozen || (tab !== 'lines' && tab !== 'shapes')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = eventPoint(e);
    if (!p) return;
    e.preventDefault();
    try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const target = tab === 'lines' ? activeLine : activeShape;
    dragRef.current = { id: e.pointerId, mode: tab, tool: selectedTool, target, x1: p.x, y1: p.y, last: p };
    setDraft({ mode: tab, tool: selectedTool, target, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
  }

  function onPaperMove(e) {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = eventPoint(e);
    if (!p) return;
    d.last = p;
    const end = applyToolConstraint(d.mode, d.tool, d.x1, d.y1, p.x, p.y);
    setDraft((cur) => (cur ? { ...cur, x2: end.x, y2: end.y } : cur));
  }

  function endDrag(e, commit) {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    try { svgRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    setDraft(null);
    if (!commit || frozen) return;
    const rawEnd = d.last || { x: d.x1, y: d.y1 };
    const end = applyToolConstraint(d.mode, d.tool, d.x1, d.y1, rawEnd.x, rawEnd.y);
    if (Math.hypot(end.x - d.x1, end.y - d.y1) < 8) return; // a tap, not a stroke
    const item = { tool: d.tool, x1: d.x1, y1: d.y1, x2: end.x, y2: end.y };
    if (d.mode === 'lines' && lineTasks.some((l) => l.id === d.target)) {
      const next = { ...linesAns, [d.target]: item };
      clearItemFeedback('lines', d.target);
      set({ ...val, lines: next });
      const nextTarget = lineTasks.find((l) => l.id !== d.target && !hasDrawing(next[l.id]));
      if (nextTarget) setActiveLine(nextTarget.id);
    } else if (d.mode === 'shapes' && shapeTasks.some((s) => s.id === d.target)) {
      const next = { ...shapesAns, [d.target]: item };
      clearItemFeedback('shapes', d.target);
      set({ ...val, shapes: next });
      const nextTarget = shapeTasks.find((s) => s.id !== d.target && !hasDrawing(next[s.id]));
      if (nextTarget) setActiveShape(nextTarget.id);
    }
  }

  function resetLine(id) {
    if (frozen) return;
    const next = { ...linesAns };
    delete next[id];
    clearItemFeedback('lines', id);
    set({ ...val, lines: next });
    setActiveLine(id);
  }

  function resetShape(id) {
    if (frozen) return;
    const next = { ...shapesAns };
    delete next[id];
    clearItemFeedback('shapes', id);
    set({ ...val, shapes: next });
    setActiveShape(id);
  }

  // ---------- Stage 4: board organization ----------
  function placeBoard(zoneId, itemId) {
    if (frozen || !itemId || !zones.some((z) => z.id === zoneId) || !boardItems.some((i) => i.id === itemId)) return;
    const affected = new Set([itemId]);
    for (const [iid, zid] of Object.entries(boardAns)) {
      if (iid !== itemId && zid === zoneId) affected.add(iid);
    }
    const next = { ...boardAns, [itemId]: zoneId };
    for (const iid of Object.keys(next)) {
      if (iid !== itemId && next[iid] === zoneId) delete next[iid];
    }
    clearItemFeedback('board', [...affected]);
    setSelBoardItem(null);
    set({ ...val, board: next });
  }

  function removeBoard(itemId) {
    if (frozen) return;
    const next = { ...boardAns };
    delete next[itemId];
    clearItemFeedback('board', itemId);
    set({ ...val, board: next });
  }

  function switchTab(id) {
    setDraft(null);
    dragRef.current = null;
    setDraggingChecked(false);
    const allowed = STAGE_TOOLS[id];
    if (allowed && !allowed.includes(selectedTool)) setSelectedTool(allowed[0]);
    setTab(id);
  }

  // reset hover state when leaving a tab; helper kept tiny to avoid stale drag highlights
  function setDraggingChecked() {
    setDragOver(null);
    setPickedTool((p) => (p && !tools.some((t) => t.id === p) ? null : p));
  }

  const selectedToolInfo = tools.find((t) => t.id === selectedTool) || tools[0] || { id: 'ruler', name: 'المسطرة الهندسية' };
  const activeLineTask = lineTasks.find((l) => l.id === activeLine) || lineTasks[0];
  const activeShapeTask = shapeTasks.find((s) => s.id === activeShape) || shapeTasks[0];

  const ring = (fb) => (fb ? (fb.ok ? ' is-ok' : ' is-bad') : '');

  function stageGuide(stage) {
    return STAGE_GUIDE[stage] || '';
  }
  function taskSpec(stage, id) {
    return TASK_SPECS[stage]?.[id] || '';
  }
  const draftInfo = (() => {
    if (!draft) return '';
    if (draft.mode === 'lines') {
      const dx = Math.abs(draft.x2 - draft.x1);
      const dy = Math.abs(draft.y2 - draft.y1);
      const len = Math.hypot(dx, dy);
      const deg = len ? Math.round((Math.atan2(dy, dx) * 180) / Math.PI) : 0;
      return `الطول ${Math.round(len)} · الزاوية ${deg}°`;
    }
    if (draft.target === 'circle') {
      return `نصف القطر ${Math.round(Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1))}`;
    }
    return `العرض ${Math.round(Math.abs(draft.x2 - draft.x1))} × الارتفاع ${Math.round(Math.abs(draft.y2 - draft.y1))}`;
  })();

  function renderToolsPanel() {
    const used = new Set(Object.values(toolsAns).filter(Boolean));
    const pool = tools.filter((t) => !used.has(t.id));
    return (
      <div className="ed-section">
        <h4 className="ed-section-title"><GripVertical size={15} aria-hidden /> اسحب الأداة المناسبة إلى كل عملية</h4>
        <div className="ed-toolpool" aria-label="الأدوات المتاحة">
          {pool.length === 0 ? (
            <span className="ed-pool-empty"><CheckCircle2 size={14} aria-hidden /> تم استخدام جميع الأدوات — اضغط على أي أداة داخل العملية لإزالتها.</span>
          ) : pool.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ed-toolchip${pickedTool === t.id ? ' sel' : ''}`}
              draggable={!frozen}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', t.id);
                e.dataTransfer.effectAllowed = 'move';
                setPickedTool(t.id);
              }}
              onClick={() => { if (!frozen) setPickedTool((prev) => (prev === t.id ? null : t.id)); }}
              aria-pressed={pickedTool === t.id}
              title={`${t.name} — ${t.desc}`}
            >
              <ToolIcon id={t.id} />
              <span><b>{t.name}</b><small>{t.en}</small></span>
            </button>
          ))}
        </div>
        <div className="ed-tasklist">
          {toolTasks.map((task, idx) => {
            const assigned = tools.find((t) => t.id === toolsAns[task.id]);
            const fb = itemFb.tools?.[task.id];
            const over = dragOver === `tool:${task.id}`;
            return (
              <div key={task.id} className={`ed-taskcard${ring(fb)}${over ? ' is-over' : ''}`}>
                <span className="ed-tasknum" aria-hidden="true">{idx + 1}</span>
                <div className="ed-taskcopy">
                  <strong>{task.text}</strong>
                </div>
                <button
                  type="button"
                  className={`ed-dropslot${assigned ? ' filled' : ''}`}
                  aria-label={assigned ? `إزالة ${assigned.name} من العملية ${idx + 1}` : `ضع الأداة المناسبة للعملية ${idx + 1}`}
                  onDragOver={(e) => { if (frozen) return; e.preventDefault(); setDragOver(`tool:${task.id}`); }}
                  onDragLeave={() => setDragOver((prev) => (prev === `tool:${task.id}` ? null : prev))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (frozen) return;
                    setDragOver(null);
                    const id = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text');
                    if (id) placeTool(task.id, id);
                  }}
                  onClick={() => {
                    if (frozen) return;
                    if (pickedTool) placeTool(task.id, pickedTool);
                    else if (assigned) removeTool(task.id);
                  }}
                >
                  {assigned ? (<><ToolIcon id={assigned.id} size={22} /><span>{assigned.name}</span><X size={14} aria-hidden /></>) : (<span>{pickedTool ? 'اضغط لوضع الأداة' : 'اسحب الأداة هنا'}</span>)}
                </button>
                {fb && <small className={`ed-item-msg ${fb.ok ? 'ok' : 'bad'}`}>{fbMessage('tools', fb)}</small>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function stageToolList(kind) {
    const allowed = STAGE_TOOLS[kind] || [];
    const list = tools.filter((t) => allowed.includes(t.id));
    return list.length ? list : tools;
  }

  function renderToolbar(kind) {
    const list = stageToolList(kind);
    return (
      <div className="ed-toolbar" role="group" aria-label="أدوات الرسم المطلوبة في هذه المرحلة">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`ed-toolbtn${selectedTool === t.id ? ' sel' : ''}`}
            aria-pressed={selectedTool === t.id}
            title={t.desc}
            onClick={() => { if (!frozen) setSelectedTool(t.id); }}
          >
            <ToolIcon id={t.id} size={24} />
            <span>{t.name}</span>
          </button>
        ))}
      </div>
    );
  }

  function renderPaper(kind) {
    const isLines = kind === 'lines';
    const tasks = isLines ? lineTasks : shapeTasks;
    const answers = isLines ? linesAns : shapesAns;
    const active = isLines ? activeLine : activeShape;
    const activeTask = isLines ? activeLineTask : activeShapeTask;
    const feedback = isLines ? itemFb.lines : itemFb.shapes;
    const Icon = isLines ? PenLine : Shapes;
    return (
      <div className="ed-paperwrap">
        <div className="ed-paperhead">
          <span className="ed-paper-tag"><Icon size={14} aria-hidden /> ورقة الرسم</span>
          <span className="ed-paper-tip">
            {activeTask ? (<><b>{activeTask.label}</b> — {taskSpec(kind, activeTask.id)}</>) : 'اختر عنصرًا وارسمه على الورقة'}
          </span>
        </div>
        <svg
          ref={svgRef}
          className={`ed-paper${draft ? ' is-drawing' : ''}`}
          viewBox={`0 0 ${PAPER_W} ${PAPER_H}`}
          role="application"
          aria-label={`ورقة الرسم: اضغط واسحب لرسم ${activeTask?.label || ''}`}
          onPointerDown={onPaperDown}
          onPointerMove={onPaperMove}
          onPointerUp={(e) => endDrag(e, true)}
          onPointerCancel={(e) => endDrag(e, false)}
        >
          <defs>
            <pattern id="ed-grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M20 0H0V20" fill="none" stroke="#d7e0e7" strokeWidth="0.7" />
            </pattern>
            <pattern id="ed-grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" fill="url(#ed-grid-minor)" />
              <path d="M100 0H0V100" fill="none" stroke="#b6c7d4" strokeWidth="1.2" />
            </pattern>
          </defs>
          <rect width={PAPER_W} height={PAPER_H} fill="#fbfaf3" />
          <rect width={PAPER_W} height={PAPER_H} fill="url(#ed-grid-major)" />
          <rect x="10" y="10" width={PAPER_W - 20} height={PAPER_H - 20} fill="none" stroke="#9fb4c4" strokeWidth="1.2" strokeDasharray="7 6" rx="4" />

          {tasks.map((t, idx) => {
            const it = answers[t.id];
            if (!hasDrawing(it)) return null;
            const fb = feedback?.[t.id];
            const isActive = t.id === active;
            const badge = (() => {
              if (!isLines && t.id === 'circle') {
                const r = Math.hypot(it.x2 - it.x1, it.y2 - it.y1);
                return { x: clamp(it.x1, 24, PAPER_W - 24), y: clamp(it.y1 - r - 13, 20, PAPER_H - 14) };
              }
              return {
                x: clamp((it.x1 + it.x2) / 2, 24, PAPER_W - 24),
                y: clamp(Math.min(it.y1, it.y2) - 16, 20, PAPER_H - 14),
              };
            })();
            return (
              <g key={t.id} className={`ed-item${isActive ? ' is-active' : ''}${ring(fb)}`}>
                {isLines ? (
                  <>
                    <line className="ed-stroke" x1={it.x1} y1={it.y1} x2={it.x2} y2={it.y2} />
                    <circle className="ed-dot" cx={it.x1} cy={it.y1} r="4" />
                    <circle className="ed-dot" cx={it.x2} cy={it.y2} r="4" />
                  </>
                ) : t.id === 'circle' ? (
                  <>
                    <circle className="ed-stroke" cx={it.x1} cy={it.y1} r={Math.hypot(it.x2 - it.x1, it.y2 - it.y1)} />
                    <circle className="ed-dot" cx={it.x1} cy={it.y1} r="3.2" />
                  </>
                ) : (
                  <rect
                    className="ed-stroke"
                    x={Math.min(it.x1, it.x2)}
                    y={Math.min(it.y1, it.y2)}
                    width={Math.abs(it.x2 - it.x1)}
                    height={Math.abs(it.y2 - it.y1)}
                  />
                )}
                <g className="ed-badge" transform={`translate(${badge.x} ${badge.y})`}>
                  <rect x="-14" y="-13" width="28" height="24" rx="7" />
                  <text textAnchor="middle" y="5">{idx + 1}</text>
                </g>
              </g>
            );
          })}

          {draft && draft.mode === kind && (
            draft.mode === 'lines' ? (
              <g className="ed-draft-group">
                <line className="ed-draft" x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} />
                <circle className="ed-draft-dot" cx={draft.x1} cy={draft.y1} r="4" />
                <circle className="ed-draft-dot" cx={draft.x2} cy={draft.y2} r="4" />
              </g>
            ) : draft.target === 'circle' ? (
              <g className="ed-draft-group">
                <circle className="ed-draft" cx={draft.x1} cy={draft.y1} r={Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1)} />
                <circle className="ed-draft-dot" cx={draft.x1} cy={draft.y1} r="3.2" />
                <line className="ed-draft-radius" x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} />
              </g>
            ) : (
              <g className="ed-draft-group">
                <rect
                  className="ed-draft"
                  x={Math.min(draft.x1, draft.x2)}
                  y={Math.min(draft.y1, draft.y2)}
                  width={Math.abs(draft.x2 - draft.x1)}
                  height={Math.abs(draft.y2 - draft.y1)}
                />
              </g>
            )
          )}
        </svg>
        <div className="ed-paperfoot">
          <span>الأداة الحالية: <b>{selectedToolInfo.name}</b></span>
          {draftInfo ? <span className="ed-measure">{draftInfo}</span> : <span className="ed-tip">اضغط واسحب بالفأرة أو بإصبعك على الورقة</span>}
        </div>
      </div>
    );
  }

  function renderDrawPanel(kind) {
    const isLines = kind === 'lines';
    const tasks = isLines ? lineTasks : shapeTasks;
    const answers = isLines ? linesAns : shapesAns;
    const active = isLines ? activeLine : activeShape;
    const setActive = isLines ? setActiveLine : setActiveShape;
    const feedback = isLines ? itemFb.lines : itemFb.shapes;
    const reset = isLines ? resetLine : resetShape;
    const stage = kind;
    return (
      <div className="ed-draw">
        <div className="ed-draw-side">
          <div className="ed-side-block">
            <span className="ed-side-label">أدوات الرسم</span>
            {renderToolbar(kind)}
            <p className="ed-tool-note">{TOOL_NOTES[selectedTool] || selectedToolInfo.desc || ''}</p>
          </div>
          <div className="ed-side-block">
            <span className="ed-side-label">{isLines ? 'المطلوب رسمه' : 'المطلوب إنشاؤه'}</span>
            <div className="ed-targets">
              {tasks.map((t, idx) => {
                const it = answers[t.id];
                const fb = feedback?.[t.id];
                const isActive = t.id === active;
                const readout = isLines
                  ? lineReadout(it)
                  : (t.id === 'circle' && hasDrawing(it)
                    ? `نصف القطر ${Math.round(Math.hypot(it.x2 - it.x1, it.y2 - it.y1))}`
                    : (hasDrawing(it) ? `العرض ${Math.round(Math.abs(it.x2 - it.x1))} × الارتفاع ${Math.round(Math.abs(it.y2 - it.y1))}` : ''));
                return (
                  <div key={t.id} className={`ed-target${isActive ? ' is-active' : ''}${ring(fb)}`}>
                    <button
                      type="button"
                      className="ed-target-pick"
                      aria-pressed={isActive}
                      onClick={() => { if (!frozen) setActive(t.id); }}
                    >
                      <span className="ed-target-num" aria-hidden="true">{idx + 1}</span>
                      <span className="ed-target-copy">
                        <b>{t.label}</b>
                        <small>{fb ? fbMessage(stage, fb) : (it ? readout : (taskSpec(stage, t.id) || t.hint))}</small>
                      </span>
                      {fb && (fb.ok ? <CheckCircle2 size={17} aria-hidden /> : <XCircle size={17} aria-hidden />)}
                    </button>
                    {it && !frozen && (
                      <button type="button" className="ed-redraw" aria-label={`إعادة رسم ${t.label}`} title="إعادة الرسم" onClick={() => reset(t.id)}>
                        <RotateCcw size={14} aria-hidden />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {renderPaper(kind)}
      </div>
    );
  }

  function renderBoardPanel() {
    const placedByZone = {};
    for (const [itemId, zoneId] of Object.entries(boardAns)) {
      if (zoneId) placedByZone[zoneId] = itemId;
    }
    const pool = boardItems.filter((i) => !boardAns[i.id]);
    return (
      <div className="ed-section">
        <h4 className="ed-section-title"><GripVertical size={15} aria-hidden /> اسحب كل عنصر إلى مكانه الصحيح في اللوحة</h4>
        <div className="ed-boardpool" aria-label="عناصر اللوحة">
          {pool.length === 0 ? (
            <span className="ed-pool-empty"><CheckCircle2 size={14} aria-hidden /> تم وضع جميع العناصر — اضغط على أي عنصر داخل اللوحة لإزالته.</span>
          ) : pool.map((it) => {
            const Icon = BOARD_ICONS[it.id] || FileText;
            return (
              <button
                key={it.id}
                type="button"
                draggable={!frozen}
                className={`ed-boardchip${selBoardItem === it.id ? ' sel' : ''}`}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', it.id);
                  e.dataTransfer.effectAllowed = 'move';
                  setSelBoardItem(it.id);
                }}
                onClick={() => { if (!frozen) setSelBoardItem((prev) => (prev === it.id ? null : it.id)); }}
                aria-pressed={selBoardItem === it.id}
              >
                <Icon size={18} aria-hidden />
                <span>{it.label}</span>
              </button>
            );
          })}
        </div>
        <div className="ed-sheet" dir="ltr" aria-label="ورقة الرسم الهندسي">
          <div className="ed-sheet-frame">
            {zones.map((z) => {
              const placedId = placedByZone[z.id];
              const placed = boardItems.find((i) => i.id === placedId);
              const fb = placedId ? itemFb.board?.[placedId] : null;
              const over = dragOver === `zone:${z.id}`;
              const dropProps = {
                onDragOver: (e) => { if (frozen) return; e.preventDefault(); setDragOver(`zone:${z.id}`); },
                onDragLeave: () => setDragOver((prev) => (prev === `zone:${z.id}` ? null : prev)),
                onDrop: (e) => {
                  e.preventDefault();
                  if (frozen) return;
                  setDragOver(null);
                  const id = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text');
                  if (id) placeBoard(z.id, id);
                },
              };
              return (
                <div key={z.id} className={`ed-zone ed-zone-${z.id}${placed ? ' filled' : ''}${ring(fb)}${over ? ' is-over' : ''}`}>
                  <span className="ed-zone-label"><b>{z.label}</b><small>{z.hint}</small></span>
                  {placed ? (
                    <button
                      type="button"
                      className="ed-zone-item"
                      aria-label={`إزالة ${placed.label} من ${z.label}`}
                      {...dropProps}
                      onClick={() => {
                        if (frozen) return;
                        if (selBoardItem) placeBoard(z.id, selBoardItem);
                        else removeBoard(placed.id);
                      }}
                    >
                      {(() => { const Icon = BOARD_ICONS[placed.id] || FileText; return <Icon size={17} aria-hidden />; })()}
                      <span>{placed.label}</span>
                      {selBoardItem ? null : <X size={13} aria-hidden />}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ed-zone-empty"
                      {...dropProps}
                      onClick={() => { if (!frozen && selBoardItem) placeBoard(z.id, selBoardItem); }}
                    >
                      {selBoardItem ? 'ضع العنصر المحدد هنا' : 'اسحب العنصر هنا'}
                    </button>
                  )}
                  {fb && <small className={`ed-item-msg ${fb.ok ? 'ok' : 'bad'}`}>{fbMessage('board', fb)}</small>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  function renderCheckBar(stageId) {
    const ids = stageItems[stageId];
    const doneHere = stageDone[stageId];
    const totalHere = ids.length;
    const canCheck = totalHere > 0 && doneHere === totalHere && !frozen;
    const status = stageStatus[stageId];
    const msg = stageMsg[stageId];
    const isBusy = checking === stageId;
    return (
      <div className="ed-check-wrap">
        <div className="ed-check-row">
          <button
            type="button"
            className={`ed-check-btn${status === 'ok' ? ' ok' : ''}`}
            disabled={!canCheck || isBusy}
            onClick={() => verifyStage(stageId)}
          >
            {isBusy ? <Loader2 size={15} className="spin" aria-hidden /> : status === 'ok' ? <CheckCircle2 size={15} aria-hidden /> : <ShieldCheck size={15} aria-hidden />}
            <span>{isBusy ? 'جار التحقق…' : status === 'ok' ? 'تم التحقق من هذه المرحلة ✓' : 'تحقق من هذه المرحلة'}</span>
          </button>
          {!frozen && !canCheck && (
            <small className="ed-check-hint">
              أكمل {totalHere - doneHere} من عناصر هذه المرحلة لتفعيل التحقق.
            </small>
          )}
        </div>
        {msg && (
          <p role="status" className={`ed-stage-fb ${msg.warn ? 'warn' : msg.ok ? 'ok' : 'bad'}`}>
            {msg.ok ? <CheckCircle2 size={16} aria-hidden /> : msg.warn ? <CircleHelp size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
            <span>{msg.text}</span>
          </p>
        )}
      </div>
    );
  }

  function renderPanel() {
    const st = STAGES.find((s) => s.id === tab) || STAGES[0];
    const Icon = st.icon;
    const status = stageStatus[tab];
    return (
      <section className="ed-panel" role="tabpanel" aria-label={stageTitle(tab)}>
        <div className="ed-panel-head">
          <div>
            <span className="ed-panel-eyebrow">
              <Icon size={13} aria-hidden /> المرحلة {STAGES.findIndex((s) => s.id === tab) + 1} من 4
            </span>
            <h3>{stageTitle(tab)}</h3>
            {stageGuide(tab) && <p className="ed-panel-intro">{stageGuide(tab)}</p>}
          </div>
          <span className={`ed-panel-status${status ? ` ${status}` : ''}`}>
            {status === 'ok' ? (<><CheckCircle2 size={14} aria-hidden /> تم التحقق</>)
              : status === 'bad' ? (<><XCircle size={14} aria-hidden /> يحتاج مراجعة</>)
                : (<><CircleHelp size={14} aria-hidden /> لم يتحقق بعد</>)}
          </span>
        </div>
        {tab === 'tools' && renderToolsPanel()}
        {tab === 'lines' && renderDrawPanel('lines')}
        {tab === 'shapes' && renderDrawPanel('shapes')}
        {tab === 'board' && renderBoardPanel()}
        {renderCheckBar(tab)}
      </section>
    );
  }

  return (
    <div className="edlab" dir="rtl">
      <div className="ed-progress">
        <div className="ed-bar" role="progressbar" aria-label="تقدمك في المختبر" aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={doneCount}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <bdi className="ed-progress-txt">{doneCount}/{totalCount}</bdi>
      </div>

      <nav className="ed-tabs" role="tablist" aria-label="مراحل مختبر الرسم الهندسي">
        {STAGES.map((st, i) => {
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
              className={`ed-tab${active ? ' on' : ''}${status === 'ok' ? ' verified' : status === 'bad' ? ' has-err' : complete ? ' done' : ''}`}
              onClick={() => switchTab(st.id)}
            >
              <span className="ed-tab-step" aria-hidden="true">
                {status === 'ok' ? <Check size={13} strokeWidth={2.6} /> : status === 'bad' ? <X size={13} strokeWidth={2.6} /> : i + 1}
              </span>
              <Icon size={16} className="ed-tab-ico" aria-hidden />
              <span className="ed-tab-copy">
                <b>{stageInfo[st.id]?.short || st.short}</b>
              </span>
              <bdi className="ed-tab-count">
                {status === 'bad' ? `! ${stageWrongCount(st.id, stageItems[st.id])}` : `${stageDone[st.id]}/${stageItems[st.id].length}`}
              </bdi>
            </button>
          );
        })}
      </nav>

      {!frozen && !allVerified && res && !res.ok && res.details && (
        <div className="ed-summary-bar" role="alert">
          <div className="ed-summary-title">
            <XCircle size={16} aria-hidden />
            <span>نتيجة التحقق النهائي: توجد أخطاء — اختر المرحلة لفتحها وتصحيحها:</span>
          </div>
          <div className="ed-summary-chips">
            {STAGES.map((st) => {
              const wrongN = stageWrongCount(st.id, stageItems[st.id]);
              const ok = stageVerifiedOk(st.id, stageItems[st.id]);
              const pending = !ok && wrongN === 0;
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`ed-sum-chip ${ok ? 'ok' : pending ? 'pending' : 'bad'}`}
                  onClick={() => switchTab(st.id)}
                >
                  {ok ? <Check size={13} aria-hidden /> : pending ? <CircleHelp size={13} aria-hidden /> : <X size={13} aria-hidden />}
                  <span>{stageTitle(st.id)}: {ok ? 'صحيحة' : pending ? 'أعد التحقق' : `${wrongN} خطأ`}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {renderPanel()}
    </div>
  );
}
