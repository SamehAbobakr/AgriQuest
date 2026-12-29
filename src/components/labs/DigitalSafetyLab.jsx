import { useEffect, useState } from 'react';
import { Check, FileText, Image, HardDrive, Cloud, Trash2, FlaskConical, Lock, Mail, ShieldCheck, Copy, Trophy } from 'lucide-react';
import './digital-safety.css';

const STEPS = [['الحساب', Lock], ['التهديدات', Mail], ['الملفات', HardDrive], ['الخصوصية', ShieldCheck]];
const FLAG = 'AQ{DIGITAL_SAFE}';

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

function Account({ done }) {
  const [pw, setPw] = useState(''); const [extra, setExtra] = useState(''); const [msg, setMsg] = useState('');
  const check = () => {
    if (pw !== 'c') return setMsg('الأقوى: طويلة ومتنوعة وغير متوقعة.');
    if (extra !== '2fa') return setMsg('اختر حماية تطلب شيئًا معك غير كلمة المرور.');
    done('التحقق بخطوتين يحمي حسابك حتى لو سُرقت كلمة المرور.');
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
  { id: 'hello', text: 'مرحبًا بك،', bad: false },
  { id: 'link', text: 'اضغط هنا وأدخل كلمة مرورك', bad: true },
];

function Phishing({ done }) {
  const [sel, setSel] = useState([]); const [msg, setMsg] = useState('');
  const toggle = (id) => { setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); setMsg(''); };
  const check = () => {
    if (MAIL.every((m) => m.bad === sel.includes(m.id))) return done('مرسل غريب واستعجال وطلب كلمة المرور: علامات تصيد.');
    setMsg('هناك 3 علامات خطر. راجع المرسل والأسلوب والطلب.');
  };
  return (<>
    <h3>اضغط على علامات الخطر</h3>
    <div className="dsl-mail">
      {MAIL.map((m) => <button type="button" key={m.id} dir="auto" aria-pressed={sel.includes(m.id)} onClick={() => toggle(m.id)}>{m.text}</button>)}
    </div>
    <Foot msg={msg} disabled={!sel.length} onCheck={check} />
  </>);
}

const FILES = [{ id: 'research', name: 'البحث.docx', Icon: FileText }, { id: 'photo', name: 'صور التجربة', Icon: Image }];
const PLACES = [
  { id: 'drive', name: 'قرص خارجي', Icon: HardDrive, ok: true },
  { id: 'cloud', name: 'تخزين سحابي', Icon: Cloud, ok: true },
  { id: 'trash', name: 'سلة المحذوفات', Icon: Trash2, ok: false },
];

function Backup({ done }) {
  const [sel, setSel] = useState(null); const [saved, setSaved] = useState([]); const [msg, setMsg] = useState('');
  const move = (file, place) => {
    if (!file) return;
    setSel(null);
    if (!place.ok) return setMsg('سلة المحذوفات ليست نسخة احتياطية.');
    setMsg('');
    const next = saved.includes(file) ? saved : [...saved, file];
    setSaved(next);
    if (next.length === FILES.length) done('احتفظ بنسخة في مكان منفصل عن جهازك.');
  };
  return (<>
    <h3>اسحب الملفات إلى مكان آمن</h3>
    <div className="dsl-row">
      {FILES.filter((f) => !saved.includes(f.id)).map(({ id, name, Icon }) => (
        <button type="button" key={id} className="dsl-tile" draggable aria-pressed={sel === id}
          onDragStart={(e) => e.dataTransfer.setData('text', id)} onClick={() => setSel(id)}>
          <Icon size={28} aria-hidden />{name}
        </button>))}
    </div>
    <div className="dsl-row">
      {PLACES.map((p) => (
        <button type="button" key={p.id} className="dsl-tile drop" onClick={() => move(sel, p)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text'); if (FILES.some((f) => f.id === id)) move(id, p); }}>
          <p.Icon size={28} aria-hidden />{p.name}
        </button>))}
    </div>
    <p className="dsl-msg" role="status">{msg || 'أو اضغط الملف ثم المكان.'}</p>
  </>);
}

const INFO = [
  { id: 'pass', text: 'كلمة المرور', secret: true },
  { id: 'event', text: 'موعد ندوة الكلية', secret: false },
  { id: 'nid', text: 'الرقم القومي', secret: true },
  { id: 'article', text: 'مقال منشور عن الري', secret: false },
];

function Privacy({ done }) {
  const [pick, setPick] = useState({}); const [msg, setMsg] = useState('');
  const check = () => {
    if (INFO.every((i) => pick[i.id] === i.secret)) return done('بياناتك السرية والشخصية لا تُنشر.');
    setMsg('فكّر: هل يضرك أن يعرفها غريب؟');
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

const SCREENS = [Account, Phishing, Backup, Privacy];

function read(key) {
  try { const n = Number(localStorage.getItem(key)); return Number.isInteger(n) && n >= 0 && n <= STEPS.length ? n : 0; } catch { return 0; }
}

export default function DigitalSafetyLab({ storageKey }) {
  const [step, setStep] = useState(() => read(storageKey)); const [win, setWin] = useState('');
  useEffect(() => { try { localStorage.setItem(storageKey, String(step)); } catch { /* التخزين غير متاح */ } }, [step, storageKey]);
  const Screen = SCREENS[step];
  return (
    <section className="dsl" dir="rtl" aria-label="أمّن عالمك الرقمي">
      <header><h2><FlaskConical size={20} aria-hidden /> أمّن عالمك الرقمي</h2><bdi>{step} / {STEPS.length}</bdi></header>
      <div className="dsl-bar" aria-hidden="true"><i style={{ width: `${(step / STEPS.length) * 100}%` }} /></div>
      <ol className="dsl-steps">
        {STEPS.map(([name, Icon], i) => <li key={name} className={i < step ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}><i>{i < step ? <Check size={18} aria-hidden /> : <Icon size={18} aria-hidden />}</i>{name}</li>)}
      </ol>
      <div className="dsl-card" key={`${step}-${!!win}`}>
        {!Screen ? (<div className="dsl-end">
          <Trophy size={52} aria-hidden /><h3>أحسنت! عالمك الرقمي آمن</h3>
          <FlagCard />
          <button type="button" className="dsl-link" onClick={() => setStep(0)}>إعادة</button>
        </div>) : win ? (<div className="dsl-end">
          <Check size={44} aria-hidden /><p role="status">{win}</p>
          <button type="button" className="dsl-btn" onClick={() => { setWin(''); setStep(step + 1); }}>التالي</button>
        </div>) : <Screen done={setWin} />}
      </div>
    </section>
  );
}
