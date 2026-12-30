import { useEffect, useState } from 'react';
import { NavLink, useParams, Navigate } from 'react-router-dom';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { isMissingFunctionError } from '../../lib/supabaseErrors';
import { useAuth } from '../../context/AuthContext';
import Crud from './Crud';
import LabEditor from './LabEditor';
import Analytics from './Analytics';
import Admins from './Admins';
import { useAdminAccess } from '../../lib/adminAccess';
import { loadQuestions, saveQuestions, validateQuestions } from './QuestionsEditor';
import { ICON_NAMES } from '../../components/BadgeGrid';
import { ImageField } from './Crud';
import { loadCertSettings, resetCertSettingsCache } from '../../lib/certSettings';
import { certificateSvg } from '../../lib/certSvg';
import PageLoader from '../../components/PageLoader';

const slug = { key: 'slug', label: 'Slug (إنجليزي صغير وشرطات)', required: true, pattern: '[a-z0-9\\-]+', ltr: true };
const pos = { key: 'position', label: 'ترتيب العرض', type: 'number' };
const DIFF = [{ value: 'easy', label: 'سهل' }, { value: 'medium', label: 'متوسط' }, { value: 'hard', label: 'صعب' }, { value: 'insane', label: 'مجنون' }];
const ACCESS = [{ value: 'open', label: 'متاح' }, { value: 'unavailable', label: 'غير متاح مؤقتا' }];
const REC = { easy: 20, medium: 40, hard: 80, insane: 150 };

// same-named items (e.g. two «الأساسيات») are told apart by their parent
const DRAFT = (r) => (r.published === false ? ' (مسودة)' : '');
const specLabel = (r) => `${r.domains?.name_ar ? `${r.domains.name_ar} › ` : ''}${r.name_ar}${r.is_foundation ? ' (أساسيات)' : ''}${DRAFT(r)}`;
const pathFull = (r) => `${r.specializations?.domains?.name_ar ? `${r.specializations.domains.name_ar} › ` : ''}${r.specializations?.name_ar ? `${r.specializations.name_ar} › ` : ''}${r.name_ar}${DRAFT(r)}`;
const SPEC_SEL = 'id,name_ar,is_foundation,published,domains(name_ar)';
const PATH_SEL = 'id,name_ar,published,specializations(name_ar,domains(name_ar))';


function RecalcButton() {
  const [s, setS] = useState('');
  async function run() { const { error } = await supabase.rpc('recalc_levels'); setS(error ? 'تعذر التنفيذ' : 'تم تحديث مستويات الجميع'); }
  return <><button className="btn ghost" onClick={run}>إعادة حساب مستويات الجميع</button>{s && <span role="status" className="note">{s}</span>}</>;
}

function RecheckButton() {
  const [s, setS] = useState('');
  async function run() { const { data, error } = await supabase.rpc('recheck_badges'); setS(error ? 'تعذر التنفيذ' : `منحت ${data} شارة جديدة`); }
  return <><button className="btn ghost" onClick={run}>إعادة فحص الشارات للجميع</button>{s && <span role="status" className="note">{s}</span>}</>;
}

// Admin-only command (SQL function reset_all_progress, section 027_reset_all_progress.sql in 000_baseline_001_034.sql): wipes every learner's progress so everyone starts over.
const RESET_PARTS = [['learners', 'حساب أعيد ضبطه'], ['joins', 'انضمام لغرفة'], ['completions', 'إكمال مهمة'], ['questions', 'إجابة سؤال فرعي'], ['attempts', 'محاولة'], ['ledger', 'حركة نقاط'], ['activity_days', 'يوم نشاط'], ['badges', 'شارة ممنوحة'], ['certificates', 'شهادة'], ['saved_rooms', 'غرفة محفوظة'], ['follows', 'متابعة']];
function ResetProgress() {
  const { refreshProfile } = useAuth();
  const [armed, setArmed] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [res, setRes] = useState(null);
  async function run() {
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('reset_all_progress');
    setBusy(false); setArmed(false);
    if (error) {
      setMsg(error.message.includes('reset_all_progress') ? 'نفذ دالة reset_all_progress (قسم 027_reset_all_progress.sql في 000_baseline_001_034.sql) في Supabase SQL Editor أولا ثم أعد المحاولة.' : error.message.includes('forbidden') ? 'هذا الأمر للمشرفين فقط.' : 'تعذر تنفيذ التصفير.');
      return;
    }
    setRes(data || {}); await refreshProfile();
  }
  return (<div className="card reset-card">
    <h2><TriangleAlert size={22} aria-hidden /> تصفير تقدم جميع المتعلمين</h2>
    <p className="muted">يجعل كل الحسابات تبدأ من جديد: يمسح كل ما سبق أن أنجزه المتعلمون، ويعيد الجميع إلى XP = 0 والمستوى 1.</p>
    <div className="reset-warn">
      <TriangleAlert size={20} aria-hidden />
      <div>
        <b>لا يمكن التراجع عن هذه العملية.</b>
        <ul>
          <li>يمسح: الانضمام للغرف، إكمال المهام، المحاولات، النقاط وسجلها، أيام النشاط والسلسلة، الشارات الممنوحة، والشهادات الصادرة (وروابط التحقق الخاصة بها)، الغرف المحفوظة، والمتابعات.</li>
          <li>يبقى كما هو: الحسابات وبياناتها (الاسم والصورة وتسجيل الدخول)، والمسارات والموديولات والغرف والمهام والأسئلة.</li>
        </ul>
      </div>
    </div>
    {!armed
      ? <div className="row" style={{ justifyContent: 'flex-start', marginTop: 16 }}><button type="button" className="btn ghost danger" onClick={() => { setArmed(true); setMsg(''); setRes(null); }}><RotateCcw size={16} aria-hidden /> تصفير تقدم الجميع</button></div>
      : <div className="row" style={{ justifyContent: 'flex-start', marginTop: 16 }}>
          <button type="button" className="btn danger solid" disabled={busy} onClick={run}><TriangleAlert size={16} aria-hidden /> {busy ? 'جار التصفير…' : 'تأكيد التصفير النهائي'}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setArmed(false)}>إلغاء</button>
        </div>}
    {msg && <p className="err" role="alert">{msg}</p>}
    {res && <div role="status">
      <p className="ok" style={{ marginBottom: 6 }}>تم تصفير التقدم. كل المتعلمين الآن على XP = 0 والمستوى 1.</p>
      <div className="reset-res">{RESET_PARTS.map(([k, l]) => <span key={k} className="pill">{l}: <bdi>{res[k] ?? 0}</bdi></span>)}</div>
    </div>}
  </div>);
}
const COND = [['rooms_joined', 'عدد الغرف المنضم إليها'], ['rooms_completed', 'عدد الغرف المكتملة'], ['flags_completed', 'عدد الـ Flags'], ['tasks_completed', 'عدد المهام المكتملة'],
  ['hard_rooms_completed', 'غرف صعبة/مجنونة مكتملة'], ['paths_completed', 'مسارات مكتملة'], ['streak_days', 'أطول سلسلة أيام متتالية'], ['active_days', 'إجمالي أيام النشاط'], ['level_reached', 'الوصول إلى مستوى'], ['xp_reached', 'الوصول إلى XP'],
  ['task_completed', 'إكمال مهمة محددة (اكتب عنوانها في «عنوان المهمة المطلوبة»)']].map(([value, label]) => ({ value, label }));
const SECTIONS = {
  domains: { title: 'المجالات', table: 'domains', label: (r) => `${r.name_ar} (${r.slug})${DRAFT(r)}`, defaults: { position: 0, published: false },
    fields: [slug, { key: 'name_ar', label: 'الاسم', required: true }, pos, { key: 'published', label: 'منشور', type: 'checkbox', help: 'إلغاء النشر يخفي المجال ومساراته عن المتعلمين دون حذف أي شيء.' }] },
  specializations: { title: 'التخصصات', table: 'specializations', order: 'name_ar', select: '*,domains(name_ar)', label: specLabel, defaults: { is_foundation: false, published: false },
    fields: [{ key: 'domain_id', label: 'المجال', type: 'select', required: true, optionsFrom: { table: 'domains', label: (r) => `${r.name_ar} (${r.slug})${DRAFT(r)}`, order: 'position' } }, slug, { key: 'name_ar', label: 'الاسم', required: true },
      { key: 'is_foundation', label: 'مجموعة أساسيات', type: 'checkbox', help: 'فعلها ليظهر هذا التخصص تحت المجال مباشرة كـ«الأساسيات». التخصصات العادية تظهر بعدها في قائمة الاختيار.' },
      { key: 'published', label: 'منشور', type: 'checkbox', help: 'إلغاء النشر يخفي التخصص ومساراته عن المتعلمين دون حذف أي شيء.' }] },
  paths: { title: 'المسارات', table: 'paths', select: '*,specializations(name_ar,domains(name_ar))', label: pathFull, defaults: { position: 0, published: false, difficulty: 'easy', access_status: 'open' },
    fields: [{ key: 'specialization_id', label: 'التخصص', type: 'select', required: true, optionsFrom: { table: 'specializations', select: SPEC_SEL, label: specLabel, order: 'name_ar' } }, slug,
      { key: 'name_ar', label: 'الاسم', required: true }, { key: 'description', label: 'الوصف', type: 'textarea' }, { key: 'cover_url', label: 'الغلاف', type: 'image' },
      { key: 'certificate_url', label: 'صورة بطاقة الشهادة في خريطة المسارات', type: 'image', help: 'تظهر كصورة مصغرة في بطاقة «شهادة: ...» بخريطة المسارات فقط. لا تغير شكل الشهادة نفسها ولا معاينتها في صفحة المسار — تصميم الشهادة يتحكم فيه قسم «تصميم الشهادة». اتركها فارغة لأيقونة الدرع.' },
      { key: 'prerequisites', label: 'المتطلبات', type: 'textarea', keepEmpty: true, help: 'نقطة في كل سطر. اتركه فارغا لتظهر عبارة «لا تحتاج معرفة سابقة».' },
      { key: 'difficulty', label: 'الصعوبة', type: 'select', options: DIFF, required: true },
      { key: 'access_status', label: 'حالة الإتاحة', type: 'select', options: ACCESS, required: true, help: 'غير متاح مؤقتا يوقف الانضمام لكل غرف المسار دون حذف التقدم' },
      pos, { key: 'published', label: 'منشور', type: 'checkbox' }] },
  modules: { title: 'الموديولات', table: 'modules', label: (r) => `${r.position ?? 0}. ${r.title}${r.published ? '' : ' (مسودة)'}`, defaults: { position: 0, published: false },
    fields: [{ key: 'path_id', label: 'المسار', type: 'select', required: true, optionsFrom: { table: 'paths', select: PATH_SEL, label: pathFull, order: 'name_ar' } }, slug,
      { key: 'title', label: 'عنوان الموديول', required: true }, { key: 'description', label: 'الوصف', type: 'textarea', help: 'سطر أو سطران يظهران تحت العنوان في صفحة المسار' },
      { key: 'cover_url', label: 'الغلاف (اختياري)', type: 'image' }, pos, { key: 'published', label: 'منشور', type: 'checkbox' }] },
  rooms: { title: 'الغرف', table: 'rooms', select: '*,paths(name_ar),domains(name_ar)',
    label: (r) => `${r.title}${r.published ? '' : ' (مسودة)'}`,
    rowBadge: (r) => {
      const standalone = !r.path_id && !r.module_id;
      if (standalone) return <span className="crud-badge standalone">{r.domains?.name_ar ? `مستقلة · ${r.domains.name_ar}` : 'غرفة مستقلة'}</span>;
      return <span className="crud-badge">{r.paths?.name_ar ? `مسار · ${r.paths.name_ar}` : 'ضمن مسار'}</span>;
    },
    listFilters: [
      { key: 'all', label: 'الكل' },
      { key: 'path', label: 'تابعة لمسارات', match: (r) => !!(r.path_id || r.module_id) },
      { key: 'standalone', label: 'غرف مستقلة', match: (r) => !r.path_id && !r.module_id },
    ],
    browse: {
      placeholder: 'ابحث في الغرف...',
      text: (r) => `${r.title} ${r.slug} ${r.paths?.name_ar || ''} ${r.domains?.name_ar || ''}`,
      selects: [
        { key: 'diff', label: 'الصعوبة', options: () => DIFF.map((d) => [d.value, d.label]), get: (r) => r.difficulty },
        { key: 'pub', label: 'الحالة', options: () => [['yes', 'منشورة'], ['no', 'مسودة']], get: (r) => (r.published ? 'yes' : 'no') },
        { key: 'path', label: 'المسار', options: (rows) => [...new Map(rows.filter((r) => r.path_id && r.paths).map((r) => [String(r.path_id), r.paths.name_ar]))], get: (r) => String(r.path_id || '') },
      ],
    },
    defaults: { difficulty: 'easy', est_minutes: 30, completion_points: 20, position: 0, published: false, access_status: 'open', creators: 'sameh' },
    onFieldChange: (k, v, f) => (k === 'difficulty' && (f.completion_points === '' || Number(f.completion_points) === REC[f.difficulty]) ? { completion_points: REC[v] } : null),
    extraLoad: async (r) => { const { data } = await supabase.from('room_prereqs').select('requires_room_id').eq('room_id', r.id); return { prereqs: (data || []).map((x) => x.requires_room_id) }; },
    extraSave: async (r, v) => {
      await supabase.from('room_prereqs').delete().eq('room_id', r.id);
      if (v.prereqs.length) { const { error } = await supabase.from('room_prereqs').insert(v.prereqs.map((id) => ({ room_id: r.id, requires_room_id: id }))); if (error) throw error; }
    },
    fields: [{ key: 'domain_id', label: 'المجال الرئيسي (للغرف المستقلة)', type: 'select', optionsFrom: { table: 'domains', label: (r) => `${r.name_ar}${DRAFT(r)}`, order: 'position' }, help: 'اختر المجال (مثل الهندسة الزراعية) إذا كانت الغرفة مستقلة وغير مرتبطة بمسار معين.' },
      { key: 'module_id', label: 'الموديول (اختياري)', type: 'select', optionsFrom: { table: 'modules', label: 'title' }, help: 'اختر الموديول فيضبط المسار تلقائيا. اتركه فارغا للغرف المستقلة.' },
      { key: 'path_id', label: 'المسار (اختياري)', type: 'select', optionsFrom: { table: 'paths', select: PATH_SEL, label: pathFull, order: 'name_ar' }, help: 'اترك «الموديول» و«المسار» فارغين لجعل الغرفة مستقلة تحت المجال المحدد أعلاه.' }, slug, { key: 'title', label: 'العنوان', required: true },
      { key: 'description', label: 'الوصف', type: 'textarea' }, { key: 'cover_url', label: 'الغلاف', type: 'image' },
      { key: 'creators', label: 'أنشأها (أسماء المستخدمين)', ltr: true, help: 'اكتب اسم المستخدم كما في رابط صفحته، ولإضافة أكثر من شخص افصل بفاصلة: sameh, ahmed' },
      { key: 'video_url', label: 'فيديو يوتيوب (اختياري)', ltr: true, help: 'الصق رابط الفيديو (watch / youtu.be / shorts). يظهر في بطاقة «فيديو» أعلى المهام.' },
      { key: 'video_title', label: 'عنوان الفيديو (اختياري)', help: 'إن ترك فارغا يستخدم عنوان الغرفة' },
      { key: 'video_date', label: 'تاريخ الفيديو (اختياري)', ltr: true, pattern: '\\d{4}-\\d{2}-\\d{2}', help: 'بالصيغة 2026-12-11' },
      { key: 'difficulty', label: 'الصعوبة', type: 'select', options: DIFF, required: true },
      { key: 'est_minutes', label: 'المدة المقدرة (بالدقائق)', type: 'number', required: true, help: 'تقدير يحدده المشرف وليس وقتا مقاسا' },
      { key: 'completion_points', label: 'نقاط إكمال الغرفة', type: 'number', required: true, help: 'القيمة الموصى بها تتغير مع الصعوبة ويمكنك تعديلها' },
      { key: 'access_status', label: 'حالة الإتاحة', type: 'select', options: ACCESS, required: true }, pos, { key: 'published', label: 'منشورة', type: 'checkbox' },
      { key: 'prereqs', label: 'الغرف المطلوبة قبلها', type: 'multi', virtual: true, optionsFrom: { table: 'rooms', label: 'title' } }] },
  tasks: { title: 'المهام', table: 'tasks', label: (r) => `${r.position}. ${r.title} — ${r.kind === 'flag' ? 'Flag' : 'سؤال'} (${r.points} XP)`,
    defaults: { kind: 'question', points: 10, position: 0 }, filter: (q) => q.neq('kind', 'lab'), scope: { key: 'room_id', label: 'الغرفة', optionsFrom: { table: 'rooms', label: 'title' } },
    extraLoad: async (r) => {
      const { data } = await supabase.from('task_answers').select('answer,tolerance').eq('task_id', r.id).maybeSingle();
      return { answer: data?.answer ?? '', tolerance: data?.tolerance ?? '', questions: await loadQuestions(r.id) };
    },
    extraSave: async (r, v) => {
      const qs = Array.isArray(v.questions) ? v.questions : []; const hasAnswer = String(v.answer ?? '').trim() !== '';
      if (!hasAnswer && !qs.length) throw new Error('أضف إجابة رئيسية للمهمة أو سؤالا واحدا على الأقل');
      const qerr = validateQuestions(qs); if (qerr) throw new Error(qerr);
      const tol = v.tolerance === '' || v.tolerance == null ? null : Number(v.tolerance);
      if (hasAnswer && tol !== null && Number.isNaN(Number(String(v.answer).replace(',', '.')))) throw new Error('عند تحديد نطاق مقبول يجب أن تكون الإجابة رقما');
      if (hasAnswer) { const { error } = await supabase.from('task_answers').upsert({ task_id: r.id, answer: String(v.answer).trim().replace(/^(AGRI|AQ)\{/i, 'QLX{'), tolerance: tol }); if (error) throw error; }
      else { const { error } = await supabase.from('task_answers').delete().eq('task_id', r.id); if (error) throw error; }
      const { error: e2 } = await supabase.from('tasks').update({ main_answer: hasAnswer }).eq('id', r.id); if (e2) throw e2;
      await saveQuestions(r.id, qs);
    },
    fields: [pos, { key: 'title', label: 'العنوان', required: true }, { key: 'kind', label: 'النوع', type: 'select', required: true, options: [{ value: 'question', label: 'سؤال / حساب' }, { value: 'flag', label: 'Flag' }] },
      { key: 'body', label: 'شرح المهمة', type: 'rich', help: 'اكتب الشرح هنا، وأدرج الجداول والصور والملاحظات والرسوم المتحركة Animation بالأزرار. يظهر للمتعلم فوق الأسئلة.' },
      { key: 'questions', label: 'الأسئلة', type: 'questions', virtual: true },
      { key: 'points', label: 'النقاط (تمنح عند إكمال المهمة)', type: 'number', required: true }, { key: 'hint', label: 'تلميح مجاني للإجابة الرئيسية (اختياري)', type: 'textarea' },
      { key: 'image_url', label: 'صورة المهمة (اختياري)', type: 'image' },
      { key: 'links', label: 'روابط (اختياري)', type: 'textarea', help: 'رابط في كل سطر بصيغة: العنوان | https://example.com' },
      { key: 'answer', label: 'الإجابة الرئيسية (اختياري إن وجدت أسئلة)', virtual: true, help: 'خانة واحدة تظهر بعد الشرح. اتركها فارغة إن كانت المهمة كلها أسئلة فرعية. تحفظ في جدول سري ولا تظهر للمتعلمين. صيغة العلم الموحدة: QLX{...}.' },
      { key: 'tolerance', label: 'النطاق المقبول ± للإجابة الرئيسية', type: 'number', virtual: true, help: 'للحسابات الرقمية فقط، اتركه فارغا للنص والـ Flags' }] },
  badges: { title: 'الشارات', table: 'badges', toolbar: <RecheckButton />, defaults: { position: 0, active: true, icon: 'Award', rarity: 'common', category: 'general', threshold: 1 },
    label: (r) => `${r.name_ar}${r.active ? '' : ' (متوقفة)'} — ${COND.find((c) => c.value === r.condition_type)?.label} ≥ ${r.threshold}`,
    fields: [slug, { key: 'name_ar', label: 'الاسم', required: true }, { key: 'description', label: 'الوصف', type: 'textarea' },
      { key: 'icon', label: 'الأيقونة', type: 'select', required: true, options: ICON_NAMES.map((n) => ({ value: n, label: n })) }, { key: 'category', label: 'التصنيف' },
      { key: 'rarity', label: 'الندرة', type: 'select', required: true, options: [{ value: 'common', label: 'عادية' }, { value: 'rare', label: 'نادرة' }, { value: 'epic', label: 'ملحمية' }, { value: 'legendary', label: 'أسطورية' }] },
      { key: 'condition_type', label: 'شرط المنح', type: 'select', required: true, options: COND }, { key: 'threshold', label: 'الحد المطلوب', type: 'number', required: true, help: 'تمنح تلقائيا مرة واحدة فقط لكل متعلم' },
      { key: 'condition_key', label: 'عنوان المهمة المطلوبة (لشرط: إكمال مهمة محددة)', help: 'اكتب عنوان المهمة بالضبط كما هو في غرفتها. يستخدم فقط عندما يكون شرط المنح «إكمال مهمة محددة».' },
      pos, { key: 'active', label: 'مفعلة', type: 'checkbox' }] },
  levels: { title: 'المستويات', table: 'levels', pk: 'level', order: 'level', noDelete: true, toolbar: <RecalcButton />, label: (r) => `${r.level}. ${r.name_ar} — من ${r.min_xp} XP`,
    fields: [{ key: 'level', label: 'رقم المستوى', type: 'number', required: true, lockOnEdit: true }, { key: 'name_ar', label: 'الاسم', required: true }, { key: 'min_xp', label: 'الحد الأدنى من XP', type: 'number', required: true }] },
};

const CERT_FIELDS = [
  ['logo_url', 'الشعار (دائرة أعلى اليسار)', 'مربع بخلفية شفافة أو داكنة أفضل. يقص داخل دائرة.'],
  ['seal_url', 'ختم «موثقة»', 'يستبدل الختم الذهبي الافتراضي. PNG شفاف مقاس مربع مناسب.'],
  ['sig1_url', 'توقيع 1 (يمين)', 'صورة التوقيع بخلفية شفافة. اتركها فارغة للتوقيع الافتراضي.'],
  ['sig2_url', 'توقيع 2 (يسار)', 'اتركها فارغة للتوقيع الافتراضي.'],
];
function CertDesign() {
  const [f, setF] = useState(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { loadCertSettings(true).then((d) => setF({ logo_url: '', seal_url: '', sig1_url: '', sig1_label: '', sig2_url: '', sig2_label: '', ...Object.fromEntries(Object.entries(d || {}).map(([k, v]) => [k, v ?? ''])) })); }, []);
  if (!f) return <PageLoader compact text="جار التحميل…" />;
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    const row = { id: 1, updated_at: new Date().toISOString() };
    for (const k of ['logo_url', 'seal_url', 'sig1_url', 'sig1_label', 'sig2_url', 'sig2_label']) row[k] = String(f[k] ?? '').trim() || null;
    const { error } = await supabase.from('certificate_settings').upsert(row);
    setBusy(false);
    if (error) setMsg(error.message.includes('certificate_settings') ? 'نفذ جدول certificate_settings (قسم 021_certificate_settings.sql في 000_baseline_001_034.sql) في Supabase أولا' : error.message);
    else { resetCertSettingsCache(); setMsg('تم الحفظ. ستظهر الصور على كل الشهادات.'); }
  }
  const preview = certificateSvg({ preview: true, name: 'اسم المتعلم', path: 'اسم المسار', settings: f });
  return (<form className="card form" onSubmit={save}>
    <h3>تصميم الشهادة</h3>
    <p className="muted">هذه الإعدادات تتحكم في شكل الشهادة نفسها: المعاينة في صفحة المسار، والشهادة عند عرضها والتحقق منها والطباعة. أما صورة بطاقة «شهادة: ...» في خريطة المسارات فتضبط لكل مسار على حدة من حقل «صورة بطاقة الشهادة في خريطة المسارات» في قسم المسارات.</p>
    {CERT_FIELDS.map(([k, label, help]) => (<div key={k} className="field"><label>{label}</label><ImageField value={f[k]} onChange={set(k)} /><small className="muted">{help}</small>
      {k === 'sig1_url' && <><label htmlFor="sig1_label">اسم صاحب التوقيع 1</label><input id="sig1_label" value={f.sig1_label} onChange={(e) => set('sig1_label')(e.target.value)} placeholder="مؤسس المنصة" /></>}
      {k === 'sig2_url' && <><label htmlFor="sig2_label">اسم صاحب التوقيع 2</label><input id="sig2_label" value={f.sig2_label} onChange={(e) => set('sig2_label')(e.target.value)} placeholder="الإدارة الأكاديمية" /></>}
    </div>))}
    <div className="field"><label>المعاينة</label><div className="cert-art" dangerouslySetInnerHTML={{ __html: preview }} /></div>
    {msg && <p className="note" role="status">{msg}</p>}
    <div className="row"><button className="btn" disabled={busy}>حفظ</button></div>
  </form>);
}

function Certs() {
  const [rows, setRows] = useState(null);
  const load = () => supabase.from('certificates').select('id,code,learner_name,path_name,issued_at,revoked').order('issued_at', { ascending: false }).limit(200).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);
  async function toggle(r) { await supabase.from('certificates').update({ revoked: !r.revoked }).eq('id', r.id); load(); }
  if (!rows) return <PageLoader compact text="جار التحميل…" />;
  if (!rows.length) return <p className="muted">لم تصدر شهادات بعد.</p>;
  return (<div className="scroll"><table className="tbl"><thead><tr><th>الرقم</th><th>المتعلم</th><th>المسار</th><th>التاريخ</th><th>الحالة</th><th /></tr></thead>
    <tbody>{rows.map((r) => (<tr key={r.id}><td dir="ltr">{r.code}</td><td>{r.learner_name}</td><td>{r.path_name}</td><td>{new Date(r.issued_at).toLocaleDateString('ar-EG')}</td>
      <td>{r.revoked ? 'ملغاة' : 'سارية'}</td><td><button className="btn ghost" onClick={() => toggle(r)}>{r.revoked ? 'إعادة تفعيل' : 'إلغاء'}</button></td></tr>))}</tbody></table></div>);
}
function Ledger() {
  const [rows, setRows] = useState(null);
  useEffect(() => { supabase.from('score_ledger').select('id,points,reason,created_at,profiles(username),rooms(title)').order('created_at', { ascending: false }).limit(200).then(({ data }) => setRows(data || [])); }, []);
  if (!rows) return <PageLoader compact text="جار التحميل…" />;
  if (!rows.length) return <p className="muted">لا توجد حركات نقاط بعد.</p>;
  return (<div className="scroll"><table className="tbl"><thead><tr><th>التاريخ</th><th>المستخدم</th><th>الغرفة</th><th>السبب</th><th>XP</th></tr></thead>
    <tbody>{rows.map((r) => (<tr key={r.id}><td>{new Date(r.created_at).toLocaleString('ar-EG')}</td><td dir="ltr">{r.profiles?.username}</td><td>{r.rooms?.title ?? '—'}</td><td>{r.reason === 'task' ? 'مهمة' : 'إكمال غرفة'}</td><td>{r.points}</td></tr>))}</tbody></table></div>);
}

function Ratings() {
  const [rep, setRep] = useState(null); const [msg, setMsg] = useState('');
  function load() {
    setMsg('');
    supabase.rpc('room_ratings_report').then(({ data, error }) => {
      if (error) {
        setMsg(isMissingFunctionError(error.message)
          ? 'قسم التقييمات غير مفعل بعد. نفذ ملف supabase/migrations/066_room_ratings_reset_progress.sql في Supabase SQL Editor أولا.'
          : error.message.includes('forbidden') ? 'هذا القسم للمشرفين فقط.' : 'تعذر تحميل تقييمات الغرف.');
        return;
      }
      setRep(data || { summary: [], ratings: [] });
    });
  }
  useEffect(() => { load(); }, []);
  if (!rep && !msg) return <PageLoader compact text="جار التحميل…" />;
  if (msg && !rep) return <p className="err" role="alert">{msg}</p>;
  const summary = rep.summary || []; const ratings = rep.ratings || [];
  return (<section className="rate-admin">
    <div className="rate-admin-head">
      <div><h2>تقييمات الغرف</h2><p className="muted">تقييم المتعلمين للغرف من 1 إلى 10 بعد إكمال الغرفة (مدى احتمالية توصيتهم بها للآخرين).</p></div>
      <button type="button" className="btn ghost sm" onClick={load}>تحديث</button>
    </div>
    {msg && <p className="err" role="alert">{msg}</p>}
    {!summary.length ? <p className="muted">لم يرسل المتعلمون تقييمات للغرف بعد.</p> : (<>
      <div className="rate-admin-grid">
        {summary.map((s) => {
          const dist = s.distribution || {};
          const counts = Array.from({ length: 10 }, (_, i) => Number(dist[String(i + 1)] ?? 0));
          const max = Math.max(1, ...counts);
          const avg = Number(s.average);
          return (<article key={s.room_id} className="card rate-admin-card">
            <div className="rate-admin-top">
              <h3>{s.title}{s.published === false ? ' (مسودة)' : ''}</h3>
              <div className="rate-admin-avg" title={`متوسط التقييم من 10 (${s.count} تقييم)`}><b>{Number.isFinite(avg) ? avg.toFixed(1) : '—'}</b><span>من 10</span></div>
            </div>
            <p className="rate-admin-meta"><bdi>{s.count}</bdi> تقييم · موصون (9–10): <bdi>{s.promoters}</bdi> · غير موصين (1–6): <bdi>{s.detractors}</bdi>{s.last_at ? ` · آخر تقييم: ${new Date(s.last_at).toLocaleDateString('ar-EG')}` : ''}</p>
            <div className="rate-dist" role="img" aria-label={`توزيع التقييمات: ${counts.map((c, i) => `${i + 1}: ${c}`).join('، ')}`}>
              {counts.map((c, i) => (<span key={i} className={`rate-bar${c ? '' : ' zero'}`} title={`الدرجة ${i + 1}: ${c} تقييم`}>
                <i style={{ height: c ? `${Math.max(10, Math.round((c / max) * 100))}%` : '2px' }} />
                <em>{i + 1}</em>
              </span>))}
            </div>
          </article>);
        })}
      </div>
      <h3>أحدث التقييمات</h3>
      <div className="scroll"><table className="tbl">
        <thead><tr><th>المتعلم</th><th>الغرفة</th><th>التقييم</th><th>آخر تحديث</th></tr></thead>
        <tbody>{ratings.map((r) => (<tr key={`${r.user_id}:${r.room_id}`}>
          <td>{r.full_name || r.username || '—'}{r.username && r.full_name ? <small className="muted" dir="ltr"> @{r.username}</small> : null}</td>
          <td>{r.room_title}</td>
          <td><b>{r.score}</b> / 10</td>
          <td>{new Date(r.updated_at || r.created_at).toLocaleString('ar-EG')}</td>
        </tr>))}</tbody>
      </table></div>
    </>)}
  </section>);
}

export default function Admin() {
  const { profile } = useAuth(); const { section = 'rooms' } = useParams();
  const me = useAdminAccess(profile?.id);
  if (!profile || !me) return <PageLoader compact text="جار التحميل…" />;
  if (!me.is_admin) return <p className="err">هذه الصفحة للمشرفين فقط.</p>;
  const extra = [['labs', 'المعامل'], ['analytics', 'التحليلات والتسويق'], ['certs', 'الشهادات'], ['certdesign', 'تصميم الشهادة'], ['ratings', 'تقييمات الغرف'], ['ledger', 'سجل النقاط'], ['reset', 'تصفير التقدم'], ['admins', 'المسؤولون والصلاحيات']];
  const NEED = { analytics: 'analytics.', ratings: 'analytics.', certs: 'achievements.', certdesign: 'achievements.certificates.', badges: 'achievements.', ledger: 'achievements.', reset: 'settings.reset_progress', admins: 'admins.' };
  const can = (k) => me.is_owner || me.permissions.some((c) => c.startsWith(NEED[k] || 'content.'));
  const tabs = [...Object.entries(SECTIONS).map(([k, s]) => [k, s.title]), ...extra].filter(([k]) => can(k));
  if (!can(section)) return tabs.length ? <Navigate to={`/admin/${tabs[0][0]}`} replace /> : <p className="err">لا توجد أقسام مسموحة لك.</p>;
  const cfg = SECTIONS[section];
  return (<>
    <h1>لوحة الإدارة</h1>
    <nav className="tabs" aria-label="أقسام الإدارة">{tabs.map(([k, title]) => <NavLink key={k} to={`/admin/${k}`}>{title}</NavLink>)}</nav>
    {section === 'admins' ? <Admins me={me} /> : section === 'analytics' ? <Analytics me={me} /> : section === 'ledger' ? <Ledger /> : section === 'labs' ? <LabEditor /> : section === 'certs' ? <Certs /> : section === 'certdesign' ? <CertDesign /> : section === 'ratings' ? <Ratings /> : section === 'reset' ? <ResetProgress /> : cfg ? <Crud key={section} {...cfg} /> : <p className="err">القسم غير موجود.</p>}
  </>);
}
