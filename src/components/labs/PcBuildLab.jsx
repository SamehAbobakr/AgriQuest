import { useState } from 'react';
import { Check, ChevronLeft, Cpu, HardDrive, Plug } from 'lucide-react';
import './pc-build.css';

const IMG = '/labs/pc';
// x/y: موضع العلامة كنسبة من صورة طاولة العمل
const ITEMS = [
  { id: 'mb', name: 'اللوحة الأم', en: 'Motherboard', tag: 'توصيل مكونات النظام', x: 48.8, y: 46.9,
    info: 'اللوحة الرئيسية التي تربط مكونات الكمبيوتر ببعضها وتسمح بتبادل البيانات بينها، وفيها أماكن المعالج والذاكرة ووحدات التخزين.' },
  { id: 'gpu', name: 'كارت الشاشة', en: 'GPU', tag: 'معالجة الرسوميات', x: 76.8, y: 19.8,
    info: 'تعالج البيانات الرسومية وتنتج الصور التي تظهر على الشاشة، وتزداد أهميتها في التصميم الهندسي والألعاب.' },
  { id: 'ram', name: 'الذاكرة العشوائية', en: 'RAM', tag: 'ذاكرة العمل', x: 22.8, y: 75.8,
    info: 'ذاكرة مؤقتة سريعة تحتفظ بالبيانات والبرامج أثناء التشغيل، وتفقد محتوياتها عند انقطاع الكهرباء.' },
  { id: 'fan', name: 'مروحة التبريد', en: 'Cooling fan', tag: 'التبريد', x: 32, y: 31,
    info: 'تسحب الحرارة بعيدًا عن المكونات حتى لا ترتفع حرارتها.' },
];
// محتوى المستكشف من نص المهمة 2 وصورها
const COVERS = 'https://pub-4ead5803365e44228283828a6e5b31a8.r2.dev/covers/';
const PARTS = [
  { id: 'mb', name: 'اللوحة الأم', en: 'Motherboard', tag: 'توصيل المكونات', img: '%D9%85%D8%A7%D8%B2%D8%B1%D8%A8%D9%88%D8%B1%D8%AF%20.jpeg',
    info: 'اللوحة الرئيسية التي تربط مكونات الكمبيوتر ببعضها وتسمح بتبادل البيانات بينها، وفيها أماكن المعالج والذاكرة ووحدات التخزين.' },
  { id: 'cpu', name: 'وحدة المعالجة المركزية', en: 'CPU', tag: 'عقل الكمبيوتر', img: 'cpu.jpeg',
    info: 'تنفذ التعليمات وتجري العمليات الحسابية والمنطقية اللازمة لتشغيل البرامج ومعالجة البيانات.' },
  { id: 'ram', name: 'ذاكرة الوصول العشوائي', en: 'RAM', tag: 'ذاكرة مؤقتة', img: 'RAM.jpeg',
    info: 'ذاكرة مؤقتة سريعة تحتفظ بالبيانات والبرامج أثناء التشغيل، وتفقد محتوياتها عند انقطاع الكهرباء.' },
  { id: 'storage', name: 'وحدات التخزين', en: 'HDD / SSD', tag: 'حفظ دائم', img: 'ssd-hdd.jpeg',
    info: 'تحفظ نظام التشغيل والبرامج والملفات بصورة دائمة. الـHDD أقراص مغناطيسية وأجزاء ميكانيكية، والـSSD شرائح إلكترونية وأسرع عادةً.' },
  { id: 'psu', name: 'مزود الطاقة', en: 'PSU', tag: 'تغذية الكهرباء', img: 'PSU.jpeg',
    info: 'يحوّل كهرباء المصدر إلى جهود مناسبة لمكونات الكمبيوتر، ويوفر الطاقة اللازمة لتشغيلها.' },
  { id: 'gpu', name: 'بطاقة الرسوميات', en: 'GPU', tag: 'معالجة الرسوميات', img: 'GPU.jpeg',
    info: 'تعالج البيانات الرسومية وتنتج الصور التي تظهر على الشاشة، وتزداد أهميتها في التصميم الهندسي والألعاب.' },
  { id: 'io', name: 'وحدات الإدخال والإخراج', en: 'Input / Output', tag: 'التواصل مع المستخدم', img: '%D8%A7%D8%AF%D8%AE%D8%A7%D9%84%20%D9%88%D8%A7%D8%AE%D8%B1%D8%A7%D8%AC.jpeg',
    info: 'الإدخال: لوحة المفاتيح والفأرة والماسح الضوئي والميكروفون. الإخراج: الشاشة والطابعة والسماعات.' },
];
const TABS = [['explore', 'مستكشف المكونات'], ['bench', 'طاولة العمل'], ['build', 'ركّب الكمبيوتر']];

export default function PcBuildLab({ cfg, val, set }) {
  const [tab, setTab] = useState('explore');
  const [cur, setCur] = useState('mb');
  const [seen, setSeen] = useState(['mb']);
  const [sel, setSel] = useState(null);
  const item = ITEMS.find((i) => i.id === cur);
  const [open, setOpen] = useState('mb');
  const shown = PARTS.find((p) => p.id === open);
  const look = (id) => { setCur(id); setSeen((s) => (s.includes(id) ? s : [...s, id])); };

  const placed = val.placed || {};
  const used = new Set(Object.values(placed));
  const part = (id) => cfg.parts.find((p) => p.id === id);
  const icon = { cpu: Cpu, ssd: HardDrive, psu: Plug };
  const art = (p) => {
    const I = icon[p.id] || Cpu;
    return p.image ? <img src={p.image} alt="" /> : <I size={24} aria-hidden />;
  };
  const press = (z) => {
    const next = { ...placed };
    if (sel) { next[z] = sel; setSel(null); } else delete next[z];
    const order = (val.order || []).filter((x) => x !== z);
    if (next[z]) order.push(z);
    set({ ...val, placed: next, order });
  };
  const count = Object.keys(placed).length;

  return (
    <div className="pcb">
      <nav className="pcb-tabs" aria-label="أقسام المختبر">
        {TABS.map(([id, label]) => (
          <span key={id} role="button" tabIndex={0} aria-current={tab === id} onClick={() => setTab(id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setTab(id); } }}>{label}</span>
        ))}
      </nav>

      {tab === 'explore' && <>
        <div className="pcb-hero">
          <img src={`${IMG}/hero.webp`} alt="مكونات كمبيوتر مكتبي" />
          <div><h3>داخل الكمبيوتر</h3><p>اختر مكوّنًا لتعرف وظيفته</p></div>
        </div>
        <p className="pcb-info" role="status"><b>{shown.name} ({shown.en}):</b> {shown.info}</p>
        <div className="pcb-cards">
          {PARTS.map((p) => (
            <button type="button" key={p.id} aria-pressed={open === p.id} onClick={() => setOpen(p.id)}>
              <img src={COVERS + p.img} alt="" loading="lazy" />
              <span><b>{p.name}</b><small>{p.tag}</small></span>
              <i aria-hidden><ChevronLeft size={18} /></i>
            </button>
          ))}
        </div>
        <p className="pcb-info"><b>كيف تعمل معًا؟</b> تُحمَّل بيانات البرنامج من وحدة التخزين إلى RAM، ثم ينفذ المعالج التعليمات، وتُرسل النتائج إلى وحدات الإخراج. اللوحة الأم تنظم الاتصال بينها، ومزود الطاقة يغذيها بالكهرباء.</p>
      </>}

      {tab === 'bench' && <div className="pcb-grid">
        <div className="pcb-panel pcb-stage">
          <span className="pcb-live">● عرض مباشر</span>
          <div className="pcb-photo" dir="ltr">
            <img src={`${IMG}/workbench.webp`} alt="اللوحة الأم وحولها كارت الشاشة والذاكرة والمروحة" />
            {ITEMS.map((i, n) => (
              <button type="button" key={i.id} className="pcb-pin" style={{ left: `${i.x}%`, top: `${i.y}%` }}
                aria-label={i.name} aria-pressed={cur === i.id} onClick={() => look(i.id)}>{n + 1}</button>
            ))}
          </div>
        </div>
        <div className="pcb-panel">
          <h3>فاحص المكونات</h3>
          <div className="pcb-selected" role="status">
            <small>المكوّن المحدد</small><strong>{item.name}</strong><span>{item.info}</span>
          </div>
          <div className="pcb-list">
            {ITEMS.map((i, n) => i.id !== cur && (
              <button type="button" key={i.id} onClick={() => look(i.id)}>
                <span className="pcb-art">{n + 1}</span><span><b>{i.name}</b><small>{i.en}</small></span>
              </button>
            ))}
          </div>
          <progress max={ITEMS.length} value={seen.length} />
          <small>تعرّفت على {seen.length} من {ITEMS.length}</small>
        </div>
      </div>}

      {tab === 'build' && <div className="pcb-grid">
        <div className="pcb-panel pcb-stage">
          <span className="pcb-live">● منصة التجميع</span>
          <div className="pcb-board" dir="ltr">
            <img src={cfg.board} alt="لوحة أم فارغة" />
            {cfg.zones.map((z, i) => (
              <button type="button" key={z.id} style={{ left: `${z.x}%`, top: `${z.y}%` }}
                className={'pcb-pin' + (placed[z.id] ? ' full' : sel ? ' ready' : '')} onClick={() => press(z.id)}
                aria-label={`${z.label}: ${placed[z.id] ? part(placed[z.id]).name : 'فارغ'}`}>
                {placed[z.id] ? art(part(placed[z.id])) : i + 1}
              </button>
            ))}
          </div>
        </div>
        <div className="pcb-panel">
          <h3>صندوق القطع</h3>
          <p>{sel ? `اضغط على مكان تركيب ${part(sel).name}` : 'اختر قطعة ثم اضغط على مكانها. لفك قطعة اضغط عليها.'}</p>
          <div className="pcb-list">
            {cfg.parts.map((p) => (
              <button type="button" key={p.id} disabled={used.has(p.id)} aria-pressed={sel === p.id}
                onClick={() => setSel(sel === p.id ? null : p.id)}>
                <span className="pcb-art">{used.has(p.id) ? <Check size={22} aria-hidden /> : art(p)}</span>
                <span><b>{p.name}</b><small>{p.en}</small></span>
              </button>
            ))}
          </div>
          <ol className="pcb-slots">
            {cfg.zones.map((z) => <li key={z.id}>{z.label}: <b>{placed[z.id] ? part(placed[z.id]).name : 'فارغ'}</b></li>)}
          </ol>
          <progress max={cfg.zones.length} value={count} />
          <small>ركّبت {count} من {cfg.zones.length}</small>
        </div>
      </div>}
    </div>
  );
}
