import { useEffect, useState } from 'react';
import { Check, FileText, Image, HardDrive, Cloud, Trash2, Lock, Mail, ShieldCheck, Copy, Trophy, FileSpreadsheet, Gamepad2, Usb, Star, BookOpen, Bug } from 'lucide-react';
import brandLogo from '../../assets/logo.png';
import './digital-safety.css';

const STEPS = [['المفهوم', BookOpen], ['الحساب', Lock], ['الفيروسات', Bug], ['التصيد', Mail], ['الملفات', HardDrive], ['الخصوصية', ShieldCheck]];
const FLAG = 'QLX{DIGITAL_SAFE}';

function FlagCard() {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(FLAG); setCopied(true); } catch { setCopied(false); } };
  return (<>
    <p>انسخ العلم وضعه في سؤال المهمة</p>
    <div className="dsl-flag">
      <code dir="ltr">{FLAG}</code>
      <button type="button" onClick={copy}>{copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? 'تم النسخ' : 'نسخ'}</button>
    </div>
  </>);
}

// اختيار كل العناصر الصحيحة
function Pick({ title, items, hint, onRight, miss }) {
  const [sel, setSel] = useState([]); const [msg, setMsg] = useState('');
  const toggle = (id) => { setSel((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id])); setMsg(''); };
  const check = () => {
    if (items.every((i) => i.ok === sel.includes(i.id))) return onRight();
    miss(); setMsg(hint);
  };
  return (<>
    <h3>{title}</h3>
    <div className="dsl-list">
      {items.map((i) => <button type="button" key={i.id} className="dsl-opt" aria-pressed={sel.includes(i.id)} onClick={() => toggle(i.id)}>{i.text}</button>)}
    </div>
    <Foot msg={msg} disabled={!sel.length} onCheck={check} />
  </>);
}

const CONCEPT = [
  { id: 'data', text: 'حماية ملفات أبحاثك', ok: true },
  { id: 'screen', text: 'تغيير خلفية سطح المكتب', ok: false },
  { id: 'acc', text: 'حماية حساباتك من السرقة', ok: true },
  { id: 'dev', text: 'حماية جهازك من البرامج الضارة', ok: true },
  { id: 'print', text: 'طباعة التقرير بالألوان', ok: false },
];

function Concept({ done, miss }) {
  return <Pick title="ماذا يشمل الأمن الرقمي؟" items={CONCEPT} miss={miss} hint="الأمن الرقمي هدفه الحماية. اختر 3."
    onRight={() => done('الأمن الرقمي هو حماية أجهزتك وحساباتك وبياناتك.')} />;
}

const SIGNS = [
  { id: 'slow', text: 'بطء مفاجئ وغير معتاد', ok: true },
  { id: 'update', text: 'تحديث من إعدادات النظام', ok: false },
  { id: 'ads', text: 'إعلانات منبثقة كثيرة', ok: true },
  { id: 'apps', text: 'برامج ظهرت دون أن تثبتها', ok: true },
  { id: 'save', text: 'رسالة حفظ عند إغلاق المستند', ok: false },
];

function Malware({ done, miss }) {
  const [found, setFound] = useState(false); const [msg, setMsg] = useState('');
  if (!found) return <Pick title="ما علامات إصابة الجهاز؟" items={SIGNS} miss={miss} hint="ابحث عن 3 تصرفات غير طبيعية." onRight={() => setFound(true)} />;
  const answer = (ok) => { if (ok) return done('افصل الإنترنت ثم افحص الجهاز ببرنامج حماية موثوق.'); miss(); setMsg('هذا قد يزيد الضرر.'); };
  return (<>
    <h3>جهازك مصاب، ماذا تفعل؟</h3>
    <div className="dsl-list">
      <button type="button" className="dsl-opt" onClick={() => answer(false)}>أضغط على الإعلان لإغلاقه</button>
      <button type="button" className="dsl-opt" onClick={() => answer(true)}>أفصل الإنترنت وأفحص الجهاز</button>
      <button type="button" className="dsl-opt" onClick={() => answer(false)}>أرسل الملف لزميلي ليجربه</button>
    </div>
    <p className="dsl-msg" role="status">{msg}</p>
  </>);
}

function Account({ done, miss }) {
  const [pw, setPw] = useState(''); const [extra, setExtra] = useState(''); const [msg, setMsg] = useState('');
  const check = () => {
    if (pw !== 'c' || extra !== '2fa') miss();
    if (pw !== 'c') return setMsg('الأقوى: طويلة ومتنوعة وغير متوقعة.');
    if (extra !== '2fa') return setMsg('اختر حماية تطلب شيئا معك غير كلمة المرور.');
    done('التحقق بخطوتين يحمي حسابك حتى لو سرقت كلمة المرور.');
  };
  const opt = (value, current, set, label) => (
    <button type="button" key={value} className="dsl-opt" aria-pressed={current === value} onClick={() => { set(value); setMsg(''); }}>{label}</button>);
  return (<>
    <h3>اختر أقوى كلمة مرور</h3>
    <div className="dsl-list">
      {opt('a', pw, setPw, <bdi dir="ltr">12345678</bdi>)}
      {opt('b', pw, setPw, <bdi dir="ltr">Ahmed2005</bdi>)}
      {opt('c', pw, setPw, <bdi dir="ltr">Nile#Wheat!82-Sun</bdi>)}
    </div>
    <h3>وحماية إضافية</h3>
    <div className="dsl-list">
      {opt('same', extra, setExtra, 'نفس كلمة المرور لكل المواقع')}
      {opt('2fa', extra, setExtra, 'التحقق بخطوتين')}
      {opt('share', extra, setExtra, 'إرسال كلمة المرور لزميل')}
    </div>
    <Foot msg={msg} disabled={!pw || !extra} onCheck={check} />
  </>);
}

const MAIL = [
  { id: 'from', text: 'من: support@un1versity-mail.xyz', bad: true },
  { id: 'title', text: 'الموضوع: نتائج التجربة', bad: false },
  { id: 'urgent', text: 'سيتم حذف حسابك خلال ساعة!', bad: true },
  { id: 'hello', text: 'مرحبا بك،', bad: false },
  { id: 'link', text: 'اضغط هنا وأدخل كلمة مرورك', bad: true },
];

function Phishing({ done, miss }) {
  const [sel, setSel] = useState([]); const [msg, setMsg] = useState('');
  const toggle = (id) => { setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); setMsg(''); };
  const check = () => {
    if (MAIL.every((m) => m.bad === sel.includes(m.id))) return done('مرسل غريب واستعجال وطلب كلمة المرور: علامات تصيد.');
    miss(); setMsg('هناك 3 علامات خطر. راجع المرسل والأسلوب والطلب.');
  };
  return (<>
    <h3>اضغط على علامات الخطر</h3>
    <div className="dsl-mail">
      {MAIL.map((m) => <button type="button" key={m.id} dir="auto" aria-pressed={sel.includes(m.id)} onClick={() => toggle(m.id)}>{m.text}</button>)}
    </div>
    <Foot msg={msg} disabled={!sel.length} onCheck={check} />
  </>);
}

const FILES = [
  { id: 'research', name: 'البحث.docx', Icon: FileText, ok: true },
  { id: 'photo', name: 'صور التجربة', Icon: Image, ok: true },
  { id: 'results', name: 'النتائج.xlsx', Icon: FileSpreadsheet, ok: true },
  { id: 'game', name: 'free_game.exe', Icon: Gamepad2, ok: false },
];
const PLACES = [
  { id: 'drive', name: 'قرص خارجي', Icon: HardDrive },
  { id: 'cloud', name: 'تخزين سحابي', Icon: Cloud },
  { id: 'usb', name: 'فلاشة مجهولة', Icon: Usb, why: 'الفلاشة المجهولة قد تحمل برامج ضارة.' },
  { id: 'trash', name: 'سلة المحذوفات', Icon: Trash2, why: 'سلة المحذوفات ليست نسخة احتياطية.' },
];
const SAFE = ['drive', 'cloud'];

function Backup({ done, miss }) {
  const [sel, setSel] = useState(null); const [copies, setCopies] = useState({}); const [msg, setMsg] = useState(''); const [over, setOver] = useState(null);
  const has = (file, place) => (copies[file] || []).includes(place);
  const count = FILES.filter((f) => f.ok).reduce((n, f) => n + (copies[f.id] || []).length, 0);
  const total = FILES.filter((f) => f.ok).length * SAFE.length;
  const move = (id, place) => {
    const file = FILES.find((f) => f.id === id);
    setOver(null);
    if (!file) return;
    setSel(null);
    const error = !file.ok ? 'ملف مشبوه! لا تنسخه.' : place.why;
    if (error) { miss(); return setMsg(error); }
    if (has(id, place.id)) return setMsg('هذه النسخة موجودة بالفعل.');
    setMsg('تم النسخ ✓');
    setCopies((c) => ({ ...c, [id]: [...(c[id] || []), place.id] }));
    if (count + 1 === total) done('ممتاز! نسختان في مكانين مختلفين تحميان ملفاتك.');
  };
  return (<>
    <h3>انسخ كل ملف مهم في مكانين آمنين</h3>
    <div className="dsl-row">
      {FILES.map(({ id, name, Icon }) => {
        const n = (copies[id] || []).length;
        return (
          <button type="button" key={id} className={'dsl-tile' + (n === SAFE.length ? ' full' : '')} draggable={n < SAFE.length} disabled={n === SAFE.length} aria-pressed={sel === id}
            onDragStart={(e) => e.dataTransfer.setData('text', id)} onClick={() => { setSel(id); setMsg('اختر المكان.'); }}>
            <Icon size={28} aria-hidden />{name}
            <small>{n ? `${n} / ${SAFE.length}` : ' '}</small>
          </button>);
      })}
    </div>
    <div className="dsl-row">
      {PLACES.map((p) => {
        const n = FILES.filter((f) => has(f.id, p.id)).length;
        return (
          <button type="button" key={p.id} className={'dsl-tile drop' + (over === p.id ? ' over' : '')} onClick={() => sel && move(sel, p)}
            onDragOver={(e) => { e.preventDefault(); setOver(p.id); }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); move(e.dataTransfer.getData('text'), p); }}>
            <p.Icon size={28} aria-hidden />{p.name}
            <small>{n ? `${n} ملفات` : ' '}</small>
          </button>);
      })}
    </div>
    <p className="dsl-msg" role="status">{msg || 'اسحب الملف، أو اضغطه ثم اضغط المكان.'}</p>
    <p className="dsl-count">النسخ: <bdi>{count} / {total}</bdi></p>
  </>);
}

const INFO = [
  { id: 'pass', text: 'كلمة المرور', secret: true },
  { id: 'event', text: 'موعد ندوة الكلية', secret: false },
  { id: 'nid', text: 'الرقم القومي', secret: true },
  { id: 'article', text: 'مقال منشور عن الري', secret: false },
];

function Privacy({ done, miss }) {
  const [pick, setPick] = useState({}); const [msg, setMsg] = useState('');
  const check = () => {
    if (INFO.every((i) => pick[i.id] === i.secret)) return done('بياناتك السرية والشخصية لا تنشر.');
    miss(); setMsg('فكر: هل يضرك أن يعرفها غريب؟');
  };
  return (<>
    <h3>خاص أم عام؟</h3>
    <div className="dsl-list">
      {INFO.map((i) => (
        <div key={i.id} className="dsl-pair" role="group" aria-label={i.text}>
          <span>{i.text}</span>
          {[[true, 'خاص'], [false, 'عام']].map(([v, label]) => (
            <button type="button" key={label} aria-pressed={pick[i.id] === v} onClick={() => { setPick((p) => ({ ...p, [i.id]: v })); setMsg(''); }}>{label}</button>))}
        </div>))}
    </div>
    <Foot msg={msg} disabled={Object.keys(pick).length < INFO.length} onCheck={check} />
  </>);
}

function Foot({ msg, disabled, onCheck }) {
  return (<>
    <p className="dsl-msg" role="status">{msg}</p>
    <button type="button" className="dsl-btn" disabled={disabled} onClick={onCheck}>تحقق</button>
  </>);
}

const SCREENS = [Concept, Account, Malware, Phishing, Backup, Privacy];

function read(key) {
  try { const n = Number(localStorage.getItem(key)); return Number.isInteger(n) && n >= 0 && n <= STEPS.length ? n : 0; } catch { return 0; }
}

export default function DigitalSafetyLab({ storageKey: base }) {
  const storageKey = base + ':v2';
  const [step, setStep] = useState(() => read(storageKey)); const [win, setWin] = useState('');
  const [misses, setMisses] = useState(() => { try { return Number(localStorage.getItem(storageKey + ':miss')) || 0; } catch { return 0; } });
  const stars = misses === 0 ? 3 : misses <= 3 ? 2 : 1;
  const miss = () => setMisses((n) => n + 1);
  useEffect(() => { try { localStorage.setItem(storageKey, String(step)); localStorage.setItem(storageKey + ':miss', String(misses)); } catch { /* التخزين غير متاح */ } }, [step, misses, storageKey]);
  const Screen = SCREENS[step];
  return (
    <section className="dsl" dir="rtl" aria-label="أمن عالمك الرقمي">
      <header><h2><img className="dsl-logo" src={brandLogo} alt="" width="24" height="24" /> أمن عالمك الرقمي</h2><bdi>{step} / {STEPS.length}</bdi></header>
      <div className="dsl-bar" aria-hidden="true"><i style={{ width: `${(step / STEPS.length) * 100}%` }} /></div>
      <ol className="dsl-steps">
        {STEPS.map(([name, Icon], i) => <li key={name} className={i < step ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}><i>{i < step ? <Check size={18} aria-hidden /> : <Icon size={18} aria-hidden />}</i>{name}</li>)}
      </ol>
      <div className="dsl-card" key={`${step}-${!!win}`}>
        {!Screen ? (<div className="dsl-end">
          <Trophy size={52} aria-hidden /><h3>أحسنت! عالمك الرقمي آمن</h3>
          <div className="dsl-stars" role="img" aria-label={`${stars} من 3 نجوم`}>
            {[1, 2, 3].map((n) => <Star key={n} size={30} className={n <= stars ? 'on' : ''} aria-hidden />)}
          </div>
          <p>عدد الأخطاء: {misses}</p>
          <FlagCard />
          <button type="button" className="dsl-link" onClick={() => { setStep(0); setMisses(0); }}>إعادة</button>
        </div>) : win ? (<div className="dsl-end">
          <Check size={44} aria-hidden /><p role="status">{win}</p>
          <button type="button" className="dsl-btn" onClick={() => { setWin(''); setStep(step + 1); }}>التالي</button>
        </div>) : <Screen done={setWin} miss={miss} />}
      </div>
    </section>
  );
}
