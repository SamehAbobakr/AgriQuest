import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AppWindow, ArrowRight, Bookmark, Check, ChevronDown, ChevronUp, CircleAlert, Clock, ExternalLink, Facebook, FlaskConical, Info, Lightbulb, Link2, Linkedin, Lock, LogOut, Maximize2, Minimize2, Minus, RotateCcw, Settings, ThumbsUp, Sprout, Twitter, Video, X } from 'lucide-react';
import { supabase, DIFFICULTY } from '../lib/supabase';
import { isMissingFunctionError } from '../lib/supabaseErrors';
import { useAuth } from '../context/AuthContext';
import { invalidateLeaderboard } from '../lib/queries';
import { trackEvent } from '../lib/analytics';
import lazyRetry, { importWithRetry } from '../lib/lazyRetry';
import brandLogo from '../assets/logo.png';
import PageLoader from '../components/PageLoader';
const LabConsole = lazyRetry(() => import('../components/labs/Lab'));
const WindowsPractice = lazyRetry(() => import('../components/WindowsPractice'));
const DigitalSafetyLab = lazyRetry(() => import('../components/labs/DigitalSafetyLab'));
import RichText from '../components/RichText';
import ZoomImage from '../components/ZoomImage';
import { Bars, Ring, Thumb } from '../components/ui';
import { youtubeEmbed, parseLinks } from '../lib/youtube';
import '../room-join.css';
import { levelName } from '../lib/plural';
import { resolveRoomPath } from '../lib/roomPath';
import { answerWordLengths, answerWordMask, limitAnswerLetters, placeholderForAnswer, remainingAnswerMask } from '../lib/answerMask';
import { canonicalFlag, normalizeFlagInput } from '../lib/flag';
import NotFound from '../components/NotFound';
import { isWindowsRoom } from '../lib/windowsPractice';
import RoomCompleteFlow from '../components/RoomCompleteFlow';

// Number of letters the same way submit_question counts them: no spaces, tashkeel or tatweel.
const countLetters = (v) => [...String(v || '').replace(/[\s\u064B-\u065F\u0670\u0640]/g, '')].length;
const TOPIC_HEADERS = new Map([
  ['cf-computer-components', 'computer'],
  ['cf-operating-systems-windows', 'windows'],
  ['cf-internet-search', 'internet'],
]);

const QUESTION_FIELDS = 'id,task_id,position,prompt,hint,placeholder,kind,letter_count,letter_counts,answer_case,word_lengths';
const QUESTION_FIELDS_NO_WORD_LENGTHS = 'id,task_id,position,prompt,hint,placeholder,kind,letter_count,letter_counts,answer_case';

// Load the room's questions. If migration 068 (word_lengths) has not been applied on the project yet,
// retry with the older field list so the questions keep working (with the plain contiguous mask).
async function loadRoomQuestions(ids) {
  const res = await supabase.from('task_questions').select(QUESTION_FIELDS).in('task_id', ids).order('position');
  if (res?.error && /word_lengths/i.test(res.error.message || '')) {
    const legacy = await supabase.from('task_questions').select(QUESTION_FIELDS_NO_WORD_LENGTHS).in('task_id', ids).order('position');
    if (legacy?.error) return legacy;
    return { ...legacy, legacyMasks: true };
  }
  return res;
}

// Before migration 068 is applied there is no public word_lengths column. An admin may read the
// secret answer keys (RLS: admin_all), so derive the word lengths in memory and persist the spaced
// mask only into the public placeholder for auto-mask text questions. Students keep working with
// the plain mask until the admin opens the room (or the SQL migration is applied).
async function hydrateLegacyQuestionMasks(qRows) {
  if (!qRows.length) return qRows;
  const ids = qRows.map((q) => q.id);
  const { data: answers, error } = await supabase
    .from('task_question_answers').select('question_id,answer').in('question_id', ids);
  if (error || !Array.isArray(answers) || !answers.length) return qRows;
  const answerById = Object.fromEntries(answers.map((a) => [a.question_id, a.answer]));
  const patches = [];
  const next = qRows.map((q) => {
    if (q.kind === 'ack' || !(q.id in answerById)) return q;
    const lens = answerWordLengths(answerById[q.id]);
    if (!lens.length) return q;
    let placeholder = q.placeholder;
    if (q.kind === 'text') {
      const auto = placeholderForAnswer(q.placeholder, answerById[q.id], 'text');
      if (auto && auto !== String(q.placeholder ?? '').trim()) {
        placeholder = auto;
        patches.push({ id: q.id, placeholder: auto });
      }
    }
    return { ...q, word_lengths: lens, placeholder };
  });
  if (patches.length) {
    await Promise.all(patches.map((p) => supabase.from('task_questions').update({ placeholder: p.placeholder }).eq('id', p.id)));
  }
  return next;
}

// Render typed letters in the same case as the correct answer (upper/lower); Arabic/mixed stays as typed.
const formatCase = (v, mode) => {
  const s = String(v ?? '');
  if (mode === 'upper') return s.toUpperCase();
  if (mode === 'lower') return s.toLowerCase();
  return s;
};

export default function Room() {
  const { slug } = useParams(); const { user } = useAuth();
  return <RoomView key={`${slug}:${user?.id || 'guest'}`} />;
}

function RoomView() {
  const { slug } = useParams(); const { user, profile, refreshProfile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [room, setRoom] = useState(null); const [st, setSt] = useState(null); const [joined, setJoined] = useState(null); const [tasks, setTasks] = useState([]);
  const [done, setDone] = useState(new Set()); const [ans, setAns] = useState({}); const [fb, setFb] = useState({}); const [err, setErr] = useState('');
  const [open, setOpen] = useState(null); const [active, setActive] = useState(null); const [labVals, setLabVals] = useState({}); const [labRes, setLabRes] = useState({}); const [busy, setBusy] = useState(null);
  const [split, setSplit] = useState(46); const [labOpen, setLabOpen] = useState(false); const [full, setFull] = useState(false);
  const [labTabs, setLabTabs] = useState([]);
  const box = useRef(null); const consoleEl = useRef(null);
  const loadSeq = useRef(0); const dragCleanup = useRef(null);
  const [mine, setMine] = useState({}); const [saved, setSaved] = useState(false); const [saveBusy, setSaveBusy] = useState(false);
  const [liked, setLiked] = useState(false); const [likes, setLikes] = useState(0); const [likeBusy, setLikeBusy] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false); const [creators, setCreators] = useState([]); const [leaveArmed, setLeaveArmed] = useState(false);
  const [qs, setQs] = useState({}); const [qdone, setQdone] = useState({}); const [qans, setQans] = useState({}); const [qfb, setQfb] = useState({}); const [qbusy, setQbusy] = useState(null);
  const [hintOn, setHintOn] = useState({});
  const [rating, setRating] = useState(null); const [ratePick, setRatePick] = useState(null); const [rateBusy, setRateBusy] = useState(false); const [rateMsg, setRateMsg] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false); const [resetArmed, setResetArmed] = useState(false); const [resetBusy, setResetBusy] = useState(false); const [resetErr, setResetErr] = useState(''); const [notice, setNotice] = useState('');
  const [shareOpen, setShareOpen] = useState(null); const [copiedTask, setCopiedTask] = useState(null);
  const [complete, setComplete] = useState(null);
  const optsRef = useRef(null);
  const shareUrl = useCallback((idx) => `${window.location.origin}/rooms/${slug}#task-${idx + 1}`, [slug]);
  const copyTaskLink = useCallback(async (taskId, idx) => {
    const url = shareUrl(idx);
    try { await navigator.clipboard?.writeText(url); } catch { /* ignore clipboard block */ }
    setCopiedTask(taskId);
    setTimeout(() => { setCopiedTask((cur) => (cur === taskId ? null : cur)); setShareOpen((cur) => (cur === taskId ? null : cur)); }, 1200);
  }, [shareUrl]);
  useEffect(() => {
    if (!shareOpen) return undefined;
    const onDocClick = (e) => { if (!e.target?.closest?.('.task-share-wrap')) setShareOpen(null); };
    const onKey = (e) => { if (e.key === 'Escape') setShareOpen(null); };
    document.addEventListener('pointerdown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDocClick); document.removeEventListener('keydown', onKey); };
  }, [shareOpen]);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    // 1) Room + its tasks (embedded, filtered by RLS to the published room) in one round trip.
    const { data: r } = await supabase.from('rooms')
      .select('*, domains(id,name_ar,slug), tasks(id,position,title,body,kind,points,hint,image_url,links,lab_type,lab_config,main_answer,answer_case)')
      .eq('slug', slug).maybeSingle();
    if (seq !== loadSeq.current) return;
    if (!r) { setRoom(false); return; }
    const backPath = await resolveRoomPath(r);
    if (seq !== loadSeq.current) return;
    setRoom({ ...r, paths: backPath });
    const list = (r.tasks || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const ids = list.map((x) => x.id);
    // 2) Everything that depends only on the room id / current user runs in parallel (was 4 sequential waves).
    const [stRes, jRes, cRes, svRes, qRes, qcRes, mRes, rtRes] = await Promise.all([
      supabase.rpc('room_status', { p_room: r.id }),
      supabase.from('room_joins').select('*').eq('room_id', r.id).maybeSingle(),
      supabase.from('task_completions').select('task_id'),
      supabase.from('saved_rooms').select('room_id').eq('room_id', r.id).maybeSingle(),
      ids.length
        ? loadRoomQuestions(ids)
        : Promise.resolve({ data: [] }),
      user ? supabase.from('question_completions').select('question_id,answer') : Promise.resolve({ data: [] }),
      user ? supabase.rpc('my_answers', { p_room: r.id }) : Promise.resolve({ data: null }),
      user ? supabase.from('room_ratings').select('score').eq('room_id', r.id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (seq !== loadSeq.current) return;
    let qRows = qRes?.data || [];
    if (qRes?.legacyMasks && isAdmin) {
      qRows = await hydrateLegacyQuestionMasks(qRows);
      if (seq !== loadSeq.current) return;
    }
    const d = new Set((cRes.data || []).map((x) => x.task_id));
    const g = {}; qRows.forEach((q) => { (g[q.task_id] ||= []).push(q); });
    setQs(g); setQdone(Object.fromEntries((qcRes.data || []).map((x) => [x.question_id, x.answer || ''])));
    const myRating = rtRes?.data?.score ?? null;
    setRating(myRating); setRatePick(myRating); setRateMsg(null);
    setSt(stRes.data ?? null); setJoined(jRes.data || null); setSaved(!!svRes.data); setTasks(list); setDone(d);
    if (mRes?.data) setMine((o) => ({ ...o, ...mRes.data }));
    if (list.some((x) => x.kind === 'lab')) {
      const { labInit } = await importWithRetry(() => import('../components/labs/Lab'));
      if (seq !== loadSeq.current) return;
      setLabVals((v) => { const n = { ...v }; list.forEach((x) => { if (x.kind === 'lab' && n[x.id] === undefined) n[x.id] = labInit(x); }); return n; });
    }
    setOpen((o) => o ?? (list.find((x) => !d.has(x.id)) || list[0])?.id ?? null);
  }, [slug, user, isAdmin]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  // Close the room options menu on outside click / Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (optsRef.current && !optsRef.current.contains(e.target)) { setMenuOpen(false); setResetArmed(false); } };
    const onKey = (e) => { if (e.key === 'Escape') { setMenuOpen(false); setResetArmed(false); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);
  // Remove any in-progress split-drag listeners if the page unmounts mid-drag.
  useEffect(() => () => { dragCleanup.current?.(); }, []);

  async function join() {
    setErr(''); const { error } = await supabase.rpc('join_room', { p_room: room.id });
    if (error) setErr(error.message.includes('prerequisites') ? 'أكمل الغرف المطلوبة أولا' : error.message.includes('temporarily') ? 'الغرفة غير متاحة مؤقتا' : 'تعذر الانضمام');
    else { trackEvent('room_join', { room: room.slug }); load(); }
  }
  const verdict = (data) => {
    if (data.flag) return 'إجابة صحيحة! ظهر لك العلم';
    if (data.pending_questions) return 'إجابة صحيحة — أجب عن أسئلة المهمة لتكتمل';
    const text = data.correct ? (data.points ? `إجابة صحيحة (+${data.points} XP)` : 'إجابة صحيحة (أنجزت سابقا)') : 'إجابة غير صحيحة، حاول مرة أخرى';
    const bn = data.new_badges?.length ? ` — شارة جديدة: ${data.new_badges.map((b) => b.name).join('، ')}` : '';
    return (data.room_completed ? `${text} — أكملت الغرفة!` : text) + bn;
  };
  // TryHackMe-style completion sequence opens right after the submission that completed the room.
  const openComplete = (data) => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setComplete({ key: Date.now(), points: Number(data?.points) || 0, badges: Array.isArray(data?.new_badges) ? data.new_badges : [] });
  };
  async function submit(t) {
    const flagTask = t.kind !== 'question' || isPracticeTask(t) || isSafetyTask(t);
    const answer = flagTask ? canonicalFlag(ans[t.id] || '') : (ans[t.id] || '');
    const { data, error } = await supabase.rpc('submit_answer', { p_task: t.id, p_answer: answer });
    if (error) return setFb((s) => ({ ...s, [t.id]: { ok: false, text: error.message.includes('too many') ? 'محاولات كثيرة، انتظر دقيقة' : 'تعذر الإرسال' } }));
    setFb((s) => ({ ...s, [t.id]: { ok: data.correct, text: verdict(data) } }));
    if (data.correct) {
      if (data.room_completed) trackEvent('room_complete', { room: room.slug });
      setMine((o) => ({ ...o, [t.id]: answer.trim() })); invalidateLeaderboard();
    }
    await load(); refreshProfile();
    if (data.correct && data.room_completed) openComplete(data);
  }
  async function submitQuestion(t, q) {
    setQbusy(q.id);
    const answer = q.kind === 'ack' ? '' : (q.kind === 'flag' ? canonicalFlag(qans[q.id] || '') : (qans[q.id] || ''));
    const { data, error } = await supabase.rpc('submit_question', { p_question: q.id, p_answer: answer });
    setQbusy(null);
    if (error) return setQfb((s) => ({ ...s, [q.id]: { ok: false, text: error.message.includes('too many') ? 'محاولات كثيرة، انتظر دقيقة' : 'تعذر الإرسال' } }));
    const mismatchText = `عدد الحروف غير مطابق — المطلوب ${data.expected_length ?? data.expected_lengths?.[0] ?? q.letter_count} أحرف`;
    let text = data.length_mismatch ? mismatchText : 'إجابة غير صحيحة، حاول مرة أخرى';
    if (data.correct) {
      if (data.task_completed) text = verdict(data);
      else if (data.needs_main) text = 'إجابة صحيحة — بقي الجزء العملي أو العلم لتكتمل المهمة';
      else {
        const mainLeft = (t.kind === 'lab' ? !!t.lab_config?.flag : t.main_answer !== false) && mine[t.id] === undefined ? 1 : 0;
        const left = (data.remaining || 0) + mainLeft;
        text = left ? `إجابة صحيحة — بقي ${left} من الأسئلة` : 'إجابة صحيحة';
      }
    }
    setQfb((s) => ({ ...s, [q.id]: { ok: data.correct, text } }));
    if (data.correct) { setQdone((o) => ({ ...o, [q.id]: q.kind === 'ack' ? '' : (qans[q.id] || '').trim() })); invalidateLeaderboard(); await load(); refreshProfile(); }
    if (data.correct && data.room_completed) openComplete(data);
  }
  async function submitLab(t, response) {
    setBusy(t.id);
    const { data, error } = await supabase.rpc('submit_lab', { p_task: t.id, p_response: response });
    // اختبار الميول ليس فيه «إجابة صحيحة»: نفس الرسالة (النقاط/الغرفة/الشارات) بصياغة مناسبة.
    const said = (d) => (t.lab_type === 'pathfinder' ? verdict(d).replace('إجابة صحيحة', 'تم تسجيل نتيجتك') : verdict(d));
    const r = error ? { ok: false, text: error.message.includes('too many') ? 'محاولات كثيرة، انتظر دقيقة' : 'تعذر الإرسال' } : { ok: data.correct, text: said(data), explanation: data.explanation, flag: data.flag, ...(data?.details ? { details: data.details } : {}) };
    setLabRes((s) => ({ ...s, [t.id]: r })); setBusy(null);
    if (!error) {
      if (data?.correct) {
        trackEvent('lab_complete', { room: room.slug, lab_type: t.lab_type });
        if (data.room_completed) trackEvent('room_complete', { room: room.slug });
        invalidateLeaderboard();
      }
      await load(); refreshProfile();
    }
    if (!error && data?.correct && data.room_completed) openComplete(data);
  }
  function isPracticeTask(t) { return isWindowsRoom(room) && tasks[2]?.id === t?.id; }
  // لاب «أمن عالمك الرقمي»: المهمة السادسة في غرفة الأمان الرقمي (بدون تعديل محتواها)
  function isSafetyTask(t) {
    const title = String(room?.title || '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');
    return /(الامان|الامن) الرقمي/.test(title) && tasks[5]?.id === t?.id;
  }
  function openTask(t) { setOpen(open === t.id ? null : t.id); }
  function addLabTab(id) { setLabTabs((prev) => (prev.includes(id) ? prev : [...prev, id])); }
  const showSplit = () => setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  function toLab(t) { addLabTab(t.id); setActive(t.id); setLabOpen(true); showSplit(); consoleEl.current?.scrollTo({ top: 0, behavior: 'smooth' }); }
  async function submitRating() {
    if (!ratePick) return;
    setRateBusy(true); setRateMsg(null);
    const { data, error } = await supabase.rpc('rate_room', { p_room: room.id, p_score: ratePick });
    setRateBusy(false);
    if (error) {
      setRateMsg({ ok: false, text: isMissingFunctionError(error.message) ? 'ميزة التقييم غير مفعلة بعد. نفذ ملف 066_room_ratings_reset_progress.sql في Supabase أولا.' : 'تعذر إرسال التقييم، حاول مرة أخرى.' });
      return;
    }
    const score = data?.score ?? ratePick;
    setRating(score); setRatePick(score);
    setRateMsg({ ok: true, text: data?.updated ? 'تم تحديث تقييمك، شكرا لك!' : 'تم إرسال تقييمك، شكرا لك!' });
  }
  async function resetProgress() {
    setResetBusy(true); setResetErr(''); setErr(''); setNotice('');
    const { error } = await supabase.rpc('reset_room_progress', { p_room: room.id });
    setResetBusy(false);
    if (error) {
      setResetErr(isMissingFunctionError(error.message) ? 'ميزة إعادة الضبط غير مفعلة بعد. نفذ ملف 066_room_ratings_reset_progress.sql في Supabase أولا.' : 'تعذرت إعادة ضبط التقدم، حاول مرة أخرى.');
      return;
    }
    setResetArmed(false); setMenuOpen(false);
    // Clear local progress so the reloaded room starts fresh (answers, feedback, labs...).
    setDone(new Set()); setMine({}); setAns({}); setFb({}); setQdone({}); setQans({}); setQfb({}); setLabVals({}); setLabRes({});
    if (document.fullscreenElement) document.exitFullscreen();
    setOpen(null); setLabTabs([]); setLabOpen(false); setActive(null);
    setNotice('تمت إعادة ضبط تقدمك في هذه الغرفة. يمكنك إعادة حل المهام من جديد.');
    invalidateLeaderboard();
    await load(); refreshProfile();
  }
  function closeReset() {
    if (resetBusy) return;
    setResetArmed(false); setResetErr('');
  }
  useEffect(() => {
    if (!resetArmed) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !resetBusy) { setResetArmed(false); setResetErr(''); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [resetArmed, resetBusy]);
  async function toggleLike() {
    const was = liked; setErr(''); setLikeBusy(true); setLiked(!was); setLikes((c) => c + (was ? -1 : 1));
    const { error } = was ? await supabase.from('room_likes').delete().eq('room_id', room.id) : await supabase.from('room_likes').insert({ room_id: room.id });
    setLikeBusy(false);
    if (error && error.code !== '23505') { setLiked(was); setLikes((c) => c + (was ? 1 : -1)); setErr('تعذر تسجيل الإعجاب'); }
  }
  async function leaveRoom() {
    setErr('');
    const { error } = await supabase.rpc('leave_room', { p_room: room.id });
    if (error) { setErr('تعذرت مغادرة الغرفة'); return; }
    setMenuOpen(false); setLeaveArmed(false); setLabOpen(false); setJoined(null);
  }
  async function toggleSave() {
    setErr(''); const was = saved; setSaved(!was); setSaveBusy(true);
    const { error } = was ? await supabase.from('saved_rooms').delete().eq('room_id', room.id) : await supabase.from('saved_rooms').insert({ room_id: room.id });
    setSaveBusy(false);
    if (error && error.code !== '23505') { setSaved(was); setErr('تعذر حفظ الغرفة'); }
  }
  function closeLab() { if (document.fullscreenElement) document.exitFullscreen(); setLabOpen(false); }
  function closeTab(id) {
    const next = labTabs.filter((x) => x !== id);
    setLabTabs(next);
    if (active !== id) return;
    const allLabs = tasks.filter((x) => x.kind === 'lab' || isPracticeTask(x) || isSafetyTask(x));
    const remaining = allLabs.filter((x) => next.includes(x.id));
    const curIdx = allLabs.findIndex((x) => x.id === id);
    const fallback = remaining.slice(0, curIdx).pop() || remaining[0] || null;
    if (fallback) setActive(fallback.id);
    else { setActive(null); if (document.fullscreenElement) document.exitFullscreen(); setLabOpen(false); }
  }
  function selectTab(id) { setActive(id); consoleEl.current?.scrollTo({ top: 0, behavior: 'smooth' }); }
  function drag(e) {
    e.preventDefault(); const el = box.current; if (!el) return; const r = el.getBoundingClientRect();
    dragCleanup.current?.(); // finish any previous drag first so listeners never stack up
    const mv = (ev) => setSplit(Math.round(Math.min(65, Math.max(28, ((ev.clientX - r.left) / r.width) * 100))));
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      dragCleanup.current = null;
    };
    dragCleanup.current = up;
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  const gkey = (e) => { if (e.key === 'ArrowLeft') setSplit((s) => Math.max(28, s - 3)); if (e.key === 'ArrowRight') setSplit((s) => Math.min(65, s + 3)); };
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : consoleEl.current?.requestFullscreen?.());

  useEffect(() => {
    setLiked(false); setLikes(0);
    if (!room?.id) return undefined;
    let live = true;
    supabase.rpc('room_like_count', { p_room: room.id }).then(({ data }) => { if (live) setLikes(Number(data) || 0); });
    if (user) supabase.from('room_likes').select('room_id').eq('room_id', room.id).maybeSingle().then(({ data }) => { if (live) setLiked(!!data); });
    return () => { live = false; };
  }, [room?.id, user?.id]);

  // منشئو الغرفة: أسماء المستخدمين من rooms.creators مفصولة بفاصلة
  useEffect(() => {
    if (!infoOpen) return undefined;
    const names = String(room?.creators || 'sameh').split(/[,،\s]+/).filter(Boolean);
    setCreators(names.map((username) => ({ username })));
    let live = true;
    supabase.from('profiles').select('username,avatar_url').in('username', names).then(({ data }) => {
      if (live && data) setCreators(names.map((n) => data.find((x) => x.username === n) || { username: n }));
    });
    return () => { live = false; };
  }, [infoOpen, room?.creators]);

  if (room === null) return <PageLoader />;
  if (room === false) return <NotFound title="الغرفة دي مش موجودة" text="ممكن الرابط اتغير أو الغرفة لسه مش منشورة." />;
  // `done` holds completions from every room, so count only this room's tasks.
  const doneHere = tasks.filter((t) => done.has(t.id)).length;
  const pct = tasks.length ? Math.min(100, Math.round((doneHere / tasks.length) * 100)) : 0;
  const shownPct = joined ? pct : 0; // the bar is visible to everyone, it stays at 0% until the learner joins
  const labsOpen = tasks.filter((t) => (t.kind === 'lab' || isPracticeTask(t) || isSafetyTask(t)) && labTabs.includes(t.id));
  const lab = tasks.find((t) => t.id === active);
  const roomDone = !!joined?.completed_at;

  const embed = youtubeEmbed(room.video_url);
  const workshopHeader = room.slug === 'agri-eng-workshop-safety';
  const topicHeader = TOPIC_HEADERS.get(room.slug);
  const defaultHeader = !workshopHeader && !topicHeader;
  const hero = (<header className={`room-hero${defaultHeader ? ' room-hero-thm' : ''}${defaultHeader && isWindowsRoom(room) ? ' room-hero-winbg' : ''}${workshopHeader ? ' room-hero-workshop' : ''}${topicHeader ? ` room-hero-${topicHeader}` : ''}${menuOpen ? ' menu-open' : ''}`}>
    {topicHeader
      ? <div className="rh-topic-art" aria-hidden="true" />
      : workshopHeader
      ? <div className="rh-workshop-art" aria-hidden="true" />
      : <div className="rh-bg" aria-hidden style={room.cover_url ? { backgroundImage: `url(${room.cover_url})` } : undefined} />}
    <div className="wrap rh-in">
      <Link className="rh-back" to={room.paths ? `/paths/${room.paths.slug}` : '/learn?tab=rooms'}><ArrowRight size={16} aria-hidden /> {room.paths ? `العودة إلى مسار ${levelName(room.paths.name_ar)}` : 'العودة إلى الغرف'}</Link>
      <div className="rh-main">
        <Thumb className="rh-cover" src={room.cover_url || (workshopHeader ? '/labs/workshop-zones.webp' : undefined)} seed={room.slug} />
        <div className="rh-text">
          <h1>{room.title}</h1>
          {room.description && <p>{room.description}</p>}
          <span className="meta"><span className={`lvl ${room.difficulty}`} tabIndex={0}><Bars level={room.difficulty} /><span className="lvl-name">{DIFFICULTY[room.difficulty]}</span></span>{!room.paths && !room.module_id && <span className="tag standalone-tag">{room.domains?.name_ar ? `غرفة مستقلة · ${room.domains.name_ar}` : 'غرفة مستقلة'}</span>}<span><Clock size={17} aria-hidden /> <bdi dir="ltr">{room.est_minutes} min</bdi></span></span>
          </div>
          <div className="rh-actions">
            {!user && <Link className="btn ghost" to="/login" state={{ from: `/rooms/${slug}` }}><Bookmark size={16} aria-hidden /> حفظ الغرفة</Link>}
            {user && <button type="button" className={`btn ghost ${saved ? 'saved' : ''}`} aria-pressed={saved} disabled={saveBusy} onClick={toggleSave}><Bookmark size={16} aria-hidden fill={saved ? 'currentColor' : 'none'} /> {saved ? 'تم الحفظ' : 'حفظ الغرفة'}</button>}
            {user
              ? <button type="button" className={`btn ghost ${liked ? 'saved' : ''}`} aria-pressed={liked} disabled={likeBusy} onClick={toggleLike}><ThumbsUp size={14} aria-hidden fill={liked ? 'currentColor' : 'none'} /> <bdi>{likes}</bdi> إعجاب</button>
              : <Link className="btn ghost" to="/login" state={{ from: `/rooms/${slug}` }}><ThumbsUp size={14} aria-hidden /> <bdi>{likes}</bdi> إعجاب</Link>}
            {user && joined && (
              <div className="room-opts" ref={optsRef}>
                <button type="button" className="btn ghost" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => { setMenuOpen((o) => !o); setResetArmed(false); setInfoOpen(false); setLeaveArmed(false); }}>
                  <Settings size={16} aria-hidden /> الخيارات <ChevronDown size={16} aria-hidden />
                </button>
                {menuOpen && (
                  <div className="room-opts-menu" role="menu" aria-label="خيارات الغرفة">
                    <button type="button" role="menuitem" className="room-opts-item" aria-haspopup="dialog" onClick={() => { setMenuOpen(false); setInfoOpen(true); }}>
                    <Info size={18} aria-hidden /> معلومات الغرفة
                  </button>
                  <button type="button" role="menuitem" className="room-opts-item danger" onClick={() => (leaveArmed ? leaveRoom() : setLeaveArmed(true))}>
                    <LogOut size={18} aria-hidden /> {leaveArmed ? 'اضغط للتأكيد' : 'مغادرة الغرفة'}
                  </button>
                  <button type="button" role="menuitem" className="room-opts-item danger" onClick={() => { setMenuOpen(false); setResetArmed(true); setResetErr(''); }}>
                    <RotateCcw size={16} aria-hidden /> إعادة ضبط التقدم
                  </button>
                  </div>
                )}
              </div>
            )}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          {notice && <p className="ok rh-note" role="status">{notice}</p>}
      </div>
    </div>
    <div className="rh-progress" role="progressbar" aria-label="تقدم الغرفة" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shownPct}><i style={{ width: `${shownPct}%` }} /><span>تقدم الغرفة: <bdi>{shownPct}%</bdi></span></div>
  </header>);

  const videoCard = embed && (<section className="video-card" aria-label="فيديو الغرفة">
    <div className="vc-tabs" role="tablist"><span className="vc-tab" role="tab" aria-selected="true"><Video size={18} aria-hidden /> فيديو</span></div>
    <div className="vc-meta"><h2><bdi>{room.video_title || room.title}</bdi>{room.video_date && <><span aria-hidden> • </span><time dateTime={room.video_date}>{new Date(`${room.video_date}T00:00:00Z`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</time></>}</h2>
      <span className="vc-src">المصدر: <bdi>YouTube</bdi></span></div>
    <div className="video"><iframe src={embed} title={`فيديو: ${room.video_title || room.title}`} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
  </section>);

  return (<>
    {complete && (
      <RoomCompleteFlow
        key={complete.key}
        room={room}
        tasks={tasks}
        result={complete}
        user={user}
        profile={profile}
        onClose={() => setComplete(null)}
      />
    )}
    {resetArmed && (
      <div className="rm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) closeReset(); }}>
        <div className="rm-modal" role="dialog" aria-modal="true" aria-labelledby="rm-title">
          <div className="rst-head">
            <span className="rm-ico" aria-hidden><CircleAlert size={20} /></span>
            <h2 id="rm-title">إعادة ضبط تقدمك</h2>
            <button type="button" className="rm-x" aria-label="إغلاق" disabled={resetBusy} onClick={closeReset}><X size={22} aria-hidden /></button>
          </div>
          <p className="rm-text">ستحتفظ بنقاطك في بقية الغرف، ولكن سيتم حذف جميع إجاباتك ومحاولاتك في هذه الغرفة مع نقاطها وشاراتها المرتبطة بها.</p>
          {resetErr && <p className="rm-err" role="alert">{resetErr}</p>}
          <div className="rm-foot">
            <button type="button" className="btn ghost rm-cancel" disabled={resetBusy} onClick={closeReset}>إلغاء</button>
            <button type="button" className="btn danger solid rm-confirm" disabled={resetBusy} onClick={resetProgress}>
              {resetBusy ? 'جار إعادة الضبط…' : 'نعم، أعد ضبط تقدمي'}
            </button>
          </div>
        </div>
      </div>
    )}
    {infoOpen && (
      <dialog className="ri-modal" aria-labelledby="ri-title" ref={(d) => { if (d && !d.open) d.showModal(); }} onClose={() => setInfoOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) setInfoOpen(false); }}>
        <div className="ri-box">
          <div className="ri-head"><h2 id="ri-title">معلومات غرفة {room.title}</h2><button type="button" className="ri-x" aria-label="إغلاق" onClick={() => setInfoOpen(false)}><X size={24} aria-hidden /></button></div>
          <h3>نوع الغرفة</h3>
          <p>غرفة مجانية. يمكن لأي طالب الانضمام إليها وحل مهامها.</p>
          <h3>أنشأها:</h3>
          <div className="ri-list">{creators.map((c) => (
            <Link key={c.username} className="ri-by" to={`/u/${c.username}`} onClick={() => setInfoOpen(false)}>
              <span className="ri-av">{c.avatar_url ? <img src={c.avatar_url} alt="" /> : <Sprout size={15} aria-hidden />}</span><bdi>{c.username}</bdi>
            </Link>))}</div>
          {room.created_at && (<><h3>تاريخ الإنشاء</h3><p>منذ {Math.max(0, Math.floor((Date.now() - new Date(room.created_at).getTime()) / 86400000))} يوم</p></>)}
          <div className="ri-foot"><button type="button" className="ri-close" onClick={() => setInfoOpen(false)}>إغلاق</button></div>
        </div>
      </dialog>
    )}
    <div className={`room-layout${labOpen ? ' lab-pinned' : ''}`} style={{ '--s': `${split}%` }}>
    {hero}
    <div className={`split ${labOpen ? 'lab-on' : 'solo'}`} ref={box}>
      {labOpen && <aside className="pane-lab" ref={consoleEl} aria-label="المختبر">
        <div className="console-top">
          {labsOpen.length > 0 && <div className="lab-tabs" role="tablist" aria-label="المختبرات المفتوحة">
            {labsOpen.map((t) => {
              const on = t.id === active;
              return (<div key={t.id} className={`lab-tab-wrap${on ? ' on' : ''}`}>
                <button type="button" role="tab" aria-selected={on} className="lab-tab" onClick={() => selectTab(t.id)}>
                  {done.has(t.id) ? <Check size={12} aria-hidden /> : <FlaskConical size={12} aria-hidden />}
                  <span>{t.title}</span>
                </button>
                <button type="button" className="lab-tab-x" aria-label={`إغلاق ${t.title}`} title="إغلاق المختبر" onClick={() => closeTab(t.id)}><X size={12} aria-hidden /></button>
              </div>);
            })}
          </div>}
          <div className="console-h">
            <span className="eye" aria-hidden="true"><img src={brandLogo} alt="" width="42" height="42" /></span>
            <div className="console-title sr"><h2>{lab ? lab.title : room.title}</h2>{lab && <small>{room.title}</small>}</div>
            <div className="console-acts">
              <button type="button" className="console-ic full" onClick={toggleFull} aria-label={full ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'} title={full ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}>{full ? <Minimize2 size={17} aria-hidden /> : <Maximize2 size={17} aria-hidden />}</button>
              <button type="button" className="console-ic" onClick={closeLab} aria-label="إغلاق المختبر" title="إغلاق المختبر"><X size={18} aria-hidden /></button>
            </div>
          </div>
        </div>
        <div className="console-b">
          {!joined && <div className="banner"><Info size={18} aria-hidden /> انضم إلى الغرفة لتفتح مهامها ومختبراتها.</div>}
          {joined && lab && isPracticeTask(lab) && (
            <Suspense fallback={<PageLoader compact text="جار تحميل مختبر Windows…" />}>
              <WindowsPractice key={lab.id + ':' + user?.id} embedded storageKey={`aq-windows-practice:${user?.id}:${lab.id}`} />
            </Suspense>
          )}
          {joined && lab && isSafetyTask(lab) && (
            <Suspense fallback={<PageLoader compact text="جار تحميل المختبر…" />}>
              <DigitalSafetyLab key={lab.id + ':' + user?.id} storageKey={`aq-digital-safety:${user?.id}:${lab.id}`} />
            </Suspense>
          )}
          {joined && lab && !isPracticeTask(lab) && !isSafetyTask(lab) && (<>
            <Suspense fallback={<PageLoader compact text="جار تحميل المختبر…" />}><LabConsole task={lab} solved={done.has(lab.id)} val={labVals[lab.id]} set={(v) => setLabVals((s) => ({ ...s, [lab.id]: v }))} res={labRes[lab.id]} busy={busy === lab.id} onSend={submitLab} /></Suspense>
          </>)}
          {joined && !lab && (<>
            <div className="cbox"><span className="eyebrow">لوحة الغرفة</span><h3>{room.title}</h3>
              <dl className="kv" style={{ marginTop: 14 }}>
                <div><dt>المسار</dt><dd>{levelName(room.paths?.name_ar) || '—'}</dd></div>
                <div><dt>الصعوبة</dt><dd>{DIFFICULTY[room.difficulty]}</dd></div>
                <div><dt>التقدم</dt><dd style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Ring pct={pct} size={38} /> {doneHere}/{tasks.length} مهمة</dd></div></dl></div>
            <div className="banner"><Info size={18} aria-hidden /> هذه الغرفة أسئلة نصية فقط — أجب عنها من قائمة المهام.</div></>)}
        </div>
        <div className="console-foot"><button aria-label="تصغير" title="إغلاق المختبر" onClick={() => active && closeTab(active)}><Minus size={16} aria-hidden /></button><span className="tabpill">{lab ? lab.title : room.title}</span></div>
      </aside>}
      {labOpen && <div className="gutter" role="separator" aria-orientation="vertical" aria-label="تغيير عرض اللوحتين" aria-valuenow={split} tabIndex={0} onPointerDown={drag} onKeyDown={gkey} />}
      <section className="pane-content" aria-label="التعليمات والمهام">
        {!joined && (<div className="join-bar" role="region" aria-label="الانضمام إلى الغرفة">
          <div className="jb-text">
            <p>{user ? 'للوصول إلى المحتوى والإجابة عن الأسئلة وفتح المختبرات، يجب عليك الانضمام إلى هذه الغرفة!' : 'للوصول إلى المحتوى والإجابة عن الأسئلة وفتح المختبرات، سجل الدخول ثم انضم إلى هذه الغرفة!'}</p>
            {st?.unavailable && <p className="jb-note" role="note">هذه الغرفة غير متاحة مؤقتا.</p>}
            {st?.missing?.length > 0 && <p className="jb-note" role="note">أكمل أولا: {st.missing.map((m, i) => <span key={m.id}>{i > 0 && '، '}<Link to={`/rooms/${m.slug}`}>{m.title}</Link></span>)}</p>}
          </div>
          {user
            ? <button type="button" className="btn" onClick={join} disabled={!!st?.unavailable || st?.missing?.length > 0}>انضم إلى الغرفة</button>
            : <Link className="btn" to="/login" state={{ from: `/rooms/${slug}` }}>سجل الدخول للانضمام</Link>}
        </div>)}
        {videoCard}
        {tasks.map((t, i) => {
          const isOpen = open === t.id; const ok = done.has(t.id);
          const list = qs[t.id] || [];
          const hasMain = t.kind === 'lab' ? !!t.lab_config?.flag : t.main_answer !== false;
          // my_answers يرجع العلم فور قبوله، حتى لو باقي أسئلة المهمة
          const mainOk = ok || mine[t.id] !== undefined;
          const solved = (q) => ok || qdone[q.id] !== undefined;
          const contentAck = list.length === 1 && list[0].kind === 'ack' && ['content_done', 'finish_task'].includes(list[0].placeholder) ? list[0] : null;
          const total = list.length + (hasMain ? 1 : 0);
          const n = list.filter(solved).length + (hasMain && mainOk ? 1 : 0);
          const windowsPractice = isWindowsRoom(room) && i === 2;
          const isFlag = windowsPractice || isSafetyTask(t) || t.kind !== 'question';
          return (<article key={t.id} id={`task-${i + 1}`} className={`task ${ok ? 'done' : ''}${shareOpen === t.id ? ' share-on' : ''}`}>
            <div className="task-h-row"
              onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const fromEnd = getComputedStyle(e.currentTarget).direction === 'rtl' ? e.clientX - r.left : r.right - e.clientX; e.currentTarget.classList.toggle('near', fromEnd < 180); }}
              onMouseLeave={(e) => e.currentTarget.classList.remove('near')}>
              <button type="button" className="task-h" aria-expanded={isOpen} onClick={() => openTask(t)}>
                <span className="tn">المهمة <bdi>{i + 1}</bdi></span>
                <span className="dot" aria-label={ok ? 'مكتملة' : 'غير مكتملة'}>{ok && <Check size={12} strokeWidth={3} aria-hidden />}</span>
                <span className="tt">{t.title}</span>
              </button>
                {(t.kind === 'lab' || windowsPractice || isSafetyTask(t)) &&
                  <span className="task-lab-ic" title="مهمة بها مختبر"><AppWindow size={17} aria-hidden /><span className="sr">تحتوي على مختبر</span></span>}
              <div className="task-h-acts">
                <div className="task-share-wrap">
                  <button
                    type="button"
                    className="task-share-btn"
                    aria-label={`مشاركة المهمة ${i + 1}`}
                    data-tip="مشاركة المهمة"
                    aria-haspopup="menu"
                    aria-expanded={shareOpen === t.id}
                    onClick={() => { setShareOpen((cur) => (cur === t.id ? null : t.id)); setCopiedTask(null); }}
                  >
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 3.5 23 11.5l-9.5 8v-4.600C8 14.900 4.500 16.500 2 20.500 2 13.500 6 8.500 13.500 8z" /></svg>
                  </button>
                  {shareOpen === t.id && (
                    <div className="task-share-menu" role="menu" aria-label={`مشاركة المهمة ${i + 1}`}>
                      <a role="menuitem" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl(i))}`} target="_blank" rel="noopener noreferrer" onClick={() => setShareOpen(null)}><Linkedin size={15} aria-hidden /> مشاركة على LinkedIn</a>
                      <a role="menuitem" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${room.title} — ${t.title}`)}&url=${encodeURIComponent(shareUrl(i))}`} target="_blank" rel="noopener noreferrer" onClick={() => setShareOpen(null)}><Twitter size={15} aria-hidden /> مشاركة على X</a>
                      <a role="menuitem" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl(i))}`} target="_blank" rel="noopener noreferrer" onClick={() => setShareOpen(null)}><Facebook size={15} aria-hidden /> مشاركة على Facebook</a>
                      <button type="button" role="menuitem" onClick={() => copyTaskLink(t.id, i)}>
                        {copiedTask === t.id ? <><Check size={15} aria-hidden /> تم نسخ الرابط</> : <><Link2 size={15} aria-hidden /> نسخ الرابط</>}
                      </button>
                    </div>
                  )}
                </div>
                <button type="button" className="task-chev-btn" aria-label={isOpen ? 'إغلاق المهمة' : 'فتح المهمة'} aria-expanded={isOpen} onClick={() => openTask(t)}>
                  {isOpen ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
                </button>
              </div>
            </div>
            <div className={`task-wrap${isOpen ? ' open' : ''}`}><div><div className="task-b">
              {(t.kind === 'lab' || windowsPractice || isSafetyTask(t)) && <div className="task-top"><button type="button" className="btn task-challenge-btn" disabled={!joined} onClick={() => toLab(t)}>{joined ? <AppWindow size={18} aria-hidden /> : <Lock size={16} aria-hidden />} {joined ? 'ابدأ التحدي' : 'انضم لبدء التحدي'}</button></div>}
              {t.body && <RichText text={t.body} />}
              {t.image_url && <figure className="rt-fig task-fig"><ZoomImage src={t.image_url} alt="" loading="lazy" /></figure>}
              {parseLinks(t.links).length > 0 && <ul className="task-links">{parseLinks(t.links).map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden /> <bdi>{l.title}</bdi></a></li>)}</ul>}
              {t.kind === 'lab' && labRes[t.id]?.ok && labRes[t.id].explanation && <div className="note-ok"><strong>الشرح:</strong> {labRes[t.id].explanation}</div>}
              {contentAck && (
                <section className="task-ack" aria-label="إكمال المهمة">
                  <p>{contentAck.prompt}</p>
                  {solved(contentAck)
                    ? <span className="btn solved-btn q-btn" role="status"><Check size={18} aria-hidden /> تمت المهمة</span>
                    : <button type="button" className="btn check-btn q-btn" disabled={!joined || qbusy === contentAck.id} onClick={() => submitQuestion(t, contentAck)}>{!joined ? 'انضم إلى الغرفة لإكمال المهمة' : qbusy === contentAck.id ? 'جار الحفظ…' : contentAck.placeholder === 'finish_task' ? 'إنهاء المهمة' : 'أنهيت قراءة المهمة'}</button>}
                  {!joined && <span className="muted">اقرأ المهمة براحتك، وانضم إلى الغرفة لتأكيد إكمالها.</span>}
                  {qfb[contentAck.id] && !qfb[contentAck.id].ok && <p role="status" className="fb bad">{qfb[contentAck.id].text}</p>}
                </section>
              )}
              {total > 0 && (!contentAck || windowsPractice || isSafetyTask(t)) && (
                <section className="qs" aria-label="أسئلة المهمة">
                  <div className={`qs-h${n === total ? ' all' : ''}`}><h4>أجب عن الأسئلة التالية</h4><i className="qs-line" aria-hidden /></div>
                  {(contentAck && (windowsPractice || isSafetyTask(t)) ? [] : list).map((q, qi) => { const sv = solved(q); const f = qfb[q.id]; const isAck = q.kind === 'ack'; const hk = `q${q.id}`;
                    const lcs = Array.isArray(q.letter_counts)
                      ? q.letter_counts.filter((x) => Number.isInteger(x) && x > 0)
                      : [];
                    const maxLetters = Number.isInteger(q.letter_count) && q.letter_count > 0
                      ? q.letter_count
                      : (lcs.length ? Math.min(...lcs) : null);
                    // Placeholder mask always matches the answer letter count (8 fixed dashes was random).
                    const givenPh = String(q.placeholder || '').trim();
                    const maskOnly = /^[_\-‐‑‒–—]+$/.test(givenPh);
                    const wordMask = q.kind === 'flag' ? '' : answerWordMask(q.word_lengths, maxLetters);
                    const autoMask = q.kind === 'flag'
                      ? (maxLetters && maxLetters > 5 ? `QLX{${'_'.repeat(maxLetters - 5)}}` : 'QLX{________________}')
                      : (wordMask || (maxLetters ? '_'.repeat(maxLetters) : '________'));
                    const qPh = isAck ? (givenPh || 'لا إجابة مطلوبة') : (givenPh && !maskOnly ? givenPh : autoMask);
                    const ph = !joined ? 'انضم إلى الغرفة أولا' : qPh;
                    const ansCase = q.answer_case === 'upper' || q.answer_case === 'lower' ? q.answer_case : '';
                    const shownAnswer = sv ? formatCase(qdone[q.id] || '', ansCase) : (qans[q.id] || '');
                    // Inline remaining dashes after what the student typed (they shrink instead of vanishing).
                    const restMask = !sv && !isAck && joined && shownAnswer ? remainingAnswerMask(qPh, shownAnswer) : '';
                    const inputDir = q.kind === 'text' || isAck ? 'auto' : 'ltr';
                    const letters = maxLetters ? countLetters(shownAnswer) : 0;
                    const lenOk = !maxLetters || sv || letters === maxLetters;
                    const lenMsg = lenOk ? '' : `عدد الحروف غير مطابق — المطلوب ${maxLetters} أحرف (المكتوب ${letters})`;
                    return (<form key={q.id} className={`q-item ${sv ? 'solved' : ''}`} onSubmit={(e) => { e.preventDefault(); if (sv) return; if (!lenOk) { setQfb((s) => ({ ...s, [q.id]: { ok: false, text: lenMsg } })); return; } submitQuestion(t, q); }}>
                      <div className="q-text"><RichText text={q.prompt} /></div>
                      <div className="q-row">
                        <span className="q-input-wrap">
                          <input className={`q-input ${sv ? 'solved' : ''}${isAck ? ' ack' : ''}`} dir={inputDir} inputMode={q.kind === 'number' ? 'decimal' : undefined} autoComplete="off" aria-label={isAck ? `السؤال ${qi + 1}: لا إجابة مطلوبة` : `إجابة السؤال ${qi + 1}`}
                            disabled={!joined || sv} readOnly={isAck} placeholder={ph}
                            onKeyDown={(e) => { if (!isAck && q.kind !== 'text' && (e.key === ' ' || e.key === 'Spacebar')) e.preventDefault(); }}
                            value={isAck ? '' : shownAnswer} onChange={(e) => { const raw = isAck ? '' : formatCase(e.target.value, ansCase); const flagged = q.kind === 'flag' ? normalizeFlagInput(raw) : raw; const v = limitAnswerLetters(flagged, maxLetters, q.kind === 'text'); setQans((o) => ({ ...o, [q.id]: v })); }} required={!sv && !isAck} />
                          {restMask && (
                            <span className="q-mask-ghost" dir={inputDir} aria-hidden="true">
                              <span className="q-mask-typed">{shownAnswer}</span>
                              <span className="q-mask-rest">{restMask}</span>
                            </span>
                          )}
                        </span>
                        {sv ? <span className="btn solved-btn q-btn" role="status"><Check size={18} aria-hidden /> إجابة صحيحة</span>
                          : <button className="btn check-btn q-btn" disabled={!joined || qbusy === q.id || !lenOk} title={!lenOk ? lenMsg : undefined}>{qbusy === q.id ? 'جار الفحص…' : 'تحقق'}</button>}
                        {!sv && q.hint && <button type="button" className="btn hint-btn" aria-label="تلميح" title="تلميح" aria-expanded={!!hintOn[hk]} onClick={() => setHintOn((o) => ({ ...o, [hk]: !o[hk] }))}><Lightbulb size={18} aria-hidden /></button>}
                      </div>
                      {!sv && q.hint && hintOn[hk] && <p className="hint-text">{q.hint}</p>}
                      {f && (!f.ok || /شارة|أكملت/.test(f.text)) && <p role="status" className={`fb ${f.ok ? 'good' : 'bad'}`}>{f.text}</p>}
                    </form>); })}
                  {hasMain && (<form className={`q-item ${mainOk ? 'solved' : ''}`} onSubmit={(e) => { e.preventDefault(); if (!mainOk) submit(t); }}>
                    <div className="q-text"><p>{t.kind === 'lab' ? 'حل السؤال العملي في المختبر، ما العلم الذي ظهر لك؟' : isFlag ? 'ما العلم الذي وجدته؟' : 'ما إجابة المهمة؟'}</p></div>
                    <div className="q-row">
                      <input className={`q-input ${mainOk ? 'solved' : ''}`} dir={isFlag ? 'ltr' : 'auto'} autoComplete="off" aria-label={isFlag ? 'إجابة العلم' : 'إجابة المهمة'} disabled={!joined || mainOk} placeholder={!joined ? 'انضم إلى الغرفة أولا' : isFlag ? 'QLX{________________}' : '________'} value={mainOk ? formatCase(mine[t.id] ?? '', isFlag ? '' : t.answer_case) : formatCase(ans[t.id] || '', isFlag ? '' : t.answer_case)} onChange={(e) => setAns((o) => ({ ...o, [t.id]: isFlag ? normalizeFlagInput(e.target.value) : formatCase(e.target.value, t.answer_case) }))} required={!mainOk} />
                      {mainOk ? <span className="btn solved-btn q-btn" role="status"><Check size={18} aria-hidden /> إجابة صحيحة</span> : <button className="btn check-btn q-btn" disabled={!joined}>تحقق</button>}
                      {!mainOk && t.kind !== 'lab' && t.hint && <button type="button" className="btn hint-btn" aria-label="تلميح" title="تلميح" aria-expanded={!!hintOn[`t${t.id}`]} onClick={() => setHintOn((o) => ({ ...o, [`t${t.id}`]: !o[`t${t.id}`] }))}><Lightbulb size={18} aria-hidden /></button>}
                    </div>
                    {!mainOk && t.kind !== 'lab' && t.hint && hintOn[`t${t.id}`] && <p className="hint-text">{t.hint}</p>}
                    {fb[t.id] && (!fb[t.id].ok || /شارة|أكملت/.test(fb[t.id].text)) && <p role="status" className={`fb ${fb[t.id].ok ? 'good' : 'bad'}`}>{fb[t.id].text}</p>}
                  </form>)}
                </section>)}
            </div></div></div>
          </article>);
        })}
        {user && joined && roomDone && (
          <section className="room-rate" aria-labelledby="room-rate-q">
            <h3 id="room-rate-q">ما مدى احتمالية أن توصي بهذه الغرفة للآخرين؟</h3>
            <div className="rate-scale" role="group" aria-label="اختر درجة من 1 إلى 10" dir="ltr">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={`rate-n${ratePick === n ? ' on' : ''}`} aria-pressed={ratePick === n} aria-label={`${n} من 10`} disabled={rateBusy}
                  onClick={() => { setRatePick(n); setRateMsg(null); }}>{n}</button>
              ))}
            </div>
            <div className="rate-foot">
              <button type="button" className="btn rate-submit" disabled={!ratePick || rateBusy} onClick={submitRating}>{rateBusy ? 'جار الإرسال…' : rating ? 'تحديث التقييم' : 'أرسل الآن'}</button>
            </div>
            {rating && !rateMsg && <p className="rate-thanks">شكرا لتقييمك! تقييمك الحالي: <bdi>{rating}</bdi> من 10 — يمكنك اختيار درجة أخرى ثم تحديث التقييم.</p>}
            {rateMsg && <p className={rateMsg.ok ? 'ok rate-msg' : 'err rate-msg'} role={rateMsg.ok ? 'status' : 'alert'}>{rateMsg.text}</p>}
          </section>
        )}
        {joined && tasks.length === 0 && <p className="muted">لا توجد مهام في هذه الغرفة بعد.</p>}
      </section>
    </div>
    </div>
  </>);
}
