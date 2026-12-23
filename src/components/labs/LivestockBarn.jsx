import { useState } from 'react';
import ResponsiveImage from '../ResponsiveImage';

// «وراء أبواب مزارع الإنتاج الحيواني»: صور حقيقية من مزارع + لعبة «وصّل بالمناسب».
// المتعلم يسحب اسم المنشأة ويضعه على الصورة الحقيقية المناسبة (أو يضغط الاسم ثم الصورة).
// عند المطابقة الصحيحة تُعرض مكونات المنشأة ووظيفة كل مكوّن، وبعد إكمال الأربع يُفتح سؤال الإجهاد الحراري.
const PHOTOS = [
  {
    id: 'cows', place: 'حظيرة أبقار', emoji: '🐄', img: '/labs/livestock-cows.jpg',
    alt: 'صورة حقيقية لداخل حظيرة أبقار بها مراوح معلقة ومعلف وأرضية خرسانية وأبقار',
    parts: [
      ['السقف والجدران', 'سقف مرتفع وجوانب مفتوحة تحمي الأبقار من الشمس والمطر وتسمح بمرور الهواء.'],
      ['فتحات التهوية والمراوح', 'مراوح كبيرة معلّقة وفتحات علوية تطرد الحرارة والرطوبة وتجدد الهواء.'],
      ['أماكن التغذية والشرب', 'معلف أمامي طويل للعلائق ومشرب مياه نظيف متاح دائمًا.'],
      ['الأرضيات ومناطق الحركة', 'أرضية خرسانية غير زلقة وممرات واسعة لحركة الأبقار والعاملين.'],
      ['الإضاءة', 'إضاءة موزعة بانتظام تنظم نشاط الأبقار وإنتاج اللبن.'],
    ],
  },
  {
    id: 'sheep', place: 'حظيرة أغنام', emoji: '🐑', img: '/labs/livestock-sheep.jpg',
    alt: 'صورة حقيقية لأحواش أغنام داخل مبنى واسع مفروشة بالتبن مع إضاءة وإطارات معدنية',
    parts: [
      ['السقف والجدران', 'مبنى واسع بسقف يحمي القطيع من المطر والشمس مع جوانب تسمح بمرور الهواء.'],
      ['فتحات التهوية والمراوح', 'فتحات تهوية علوية تطرد الهواء الدافئ الرطب وتجدد الهواء دون تيارات مباشرة.'],
      ['أماكن التغذية والشرب', 'معالف ومشارب موزعة بين الأحواش تتيح لكل الأغنام الوصول إلى الغذاء والماء.'],
      ['الأرضيات ومناطق الحركة', 'أرضية مفروشة بالتبن النظيف الجاف وأحواش واسعة للحركة والراحة.'],
      ['الإضاءة', 'إضاءة كافية عبر المبنى تساعد في المتابعة اليومية وتنظيم فترات الراحة.'],
    ],
  },
  {
    id: 'poultry', place: 'عنبر دواجن', emoji: '🐔', img: '/labs/livestock-poultry.jpg',
    alt: 'صورة حقيقية لداخل عنبر دواجن به آلاف الطيور وخطوط معالف وحلمات شرب ومراوح وإضاءة',
    parts: [
      ['السقف والجدران', 'عنبر مغلق بسقف وجدران عازلة للتحكم في درجة الحرارة ومنع دخول الطيور البرية.'],
      ['فتحات التهوية والمراوح', 'مراوح شفط وفتحات هواء لتجديد الهواء وطرد الرطوبة والأمونيا.'],
      ['أماكن التغذية والشرب', 'خطوط معالف وحلمات شرب موزعة بانتظام تصل إليها كل الطيور.'],
      ['الأرضيات ومناطق الحركة', 'فرشة ناعمة جافة تمتص الرطوبة وتتيح للطيور الحركة بحرية.'],
      ['الإضاءة', 'برنامج إضاءة منظم يضبط فترات النشاط والراحة ونمو الطيور.'],
    ],
  },
  {
    id: 'goats', place: 'حظيرة ماعز', emoji: '🐐', img: '/labs/livestock-goats.jpg',
    alt: 'صورة حقيقية لمبنى حظيرة ماعز مقوّس السقف وبجواره وبداخله عدد من الماعز',
    parts: [
      ['السقف والجدران', 'مبنى مقوّس بسقف يحمي الماعز من المطر وجوانب تسمح بالتهوية.'],
      ['فتحات التهوية والمراوح', 'فتحات علوية وجوانب مفتوحة تطرد الرطوبة والروائح وتحافظ على هواء نقي.'],
      ['أماكن التغذية والشرب', 'معالف مرتفعة عن الأرض ومشارب مياه نظيفة بعيدة عن الفضلات.'],
      ['الأرضيات ومناطق الحركة', 'أرضية جافة وأحواش واسعة ومنحدرات آمنة للصعود والنزول.'],
      ['الإضاءة', 'إضاءة طبيعية عبر الفتحات مع إضاءة مساعدة في الأيام المظلمة.'],
    ],
  },
];

// ترتيب مختلف عن الصور حتى تكون المطابقة حقيقية
const LABELS = [
  { id: 'sheep', text: 'أغنام', emoji: '🐑' },
  { id: 'poultry', text: 'دواجن', emoji: '🐔' },
  { id: 'goats', text: 'ماعز', emoji: '🐐' },
  { id: 'cows', text: 'أبقار', emoji: '🐄' },
];

export default function LivestockBarn({ val, set }) {
  const [sel, setSel] = useState(null);
  const [wrong, setWrong] = useState(null);
  const [msg, setMsg] = useState('');
  const [active, setActive] = useState(null);
  const matched = val.matched || [];
  const allDone = matched.length === PHOTOS.length;

  function place(photoId, labelId) {
    const p = PHOTOS.find((x) => x.id === photoId);
    if (!p || !labelId || matched.includes(photoId)) return;
    if (photoId === labelId) {
      set({ ...val, matched: [...matched, photoId] });
      setSel(null); setWrong(null); setMsg(''); setActive(photoId);
    } else {
      setWrong(photoId); setSel(null);
      setMsg('المنشأة دي مش مناسبة للصورة — جرّب اسم تاني.');
    }
  }

  return (<div className="lb">
    <p className="muted" style={{ margin: 0 }}>1) اسحب اسم المنشأة المناسب إلى الصورة الحقيقية، أو اضغط الاسم ثم اضغط الصورة.</p>
    <div className="lb-pool" role="group" aria-label="أسماء المنشآت">
      {LABELS.filter((l) => !matched.includes(l.id)).map((l) => (
        <button type="button" key={l.id} draggable className={`drag lb-pill${sel === l.id ? ' sel' : ''}`} aria-pressed={sel === l.id}
          onDragStart={(e) => { e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.setData('text', l.id); setSel(l.id); }}
          onClick={() => { setSel(sel === l.id ? null : l.id); setWrong(null); setMsg(''); }}>
          <span aria-hidden>{l.emoji}</span> {l.text}
        </button>
      ))}
      {allDone && <span className="note-ok" style={{ margin: 0 }}>✓ عرفت المنشآت الأربع</span>}
    </div>
    <div className="lb-grid">
      {PHOTOS.map((p) => {
        const ok = matched.includes(p.id);
        const bad = wrong === p.id;
        return (<button type="button" key={p.id}
          className={`lb-card${ok ? ' ok' : ''}${bad ? ' bad' : ''}${sel && !ok ? ' armed' : ''}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); place(p.id, e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text')); }}
          onClick={() => {
            if (ok) { setActive(p.id); setWrong(null); setMsg(''); }
            else if (sel) place(p.id, sel);
            else { setWrong(null); setMsg('اختر اسم منشأة من الأعلى أولًا ثم اضغط على الصورة.'); }
          }}
          aria-label={ok ? `${p.place} — إجابة صحيحة، اضغط لعرض مكونات المنشأة` : p.alt}>
          <ResponsiveImage src={p.img} alt={p.alt} loading="lazy" draggable={false} sizes="(max-width: 900px) 100vw, 420px" />
          <span className="lb-tag">{ok ? <><span aria-hidden>{p.emoji}</span> {p.place} ✓</> : bad ? '✗ مش المنشأة المناسبة' : sel ? 'ضع هنا' : '—'}</span>
        </button>);
      })}
    </div>
    {msg && <p className="fb bad lb-fb" role="status">{msg}</p>}
    {active && (() => {
      const a = PHOTOS.find((p) => p.id === active);
      if (!a) return null;
      return (<div className="note-ok lb-info" role="status">
        <strong><span aria-hidden>{a.emoji}</span> {a.place}:</strong> مكونات المنشأة ووظيفة كل مكوّن
        <ul className="lb-parts">
          {a.parts.map(([n, d]) => <li key={n}><b>{n}:</b> {d}</li>)}
        </ul>
      </div>);
    })()}
    {allDone && <p className="muted" style={{ margin: 0 }}>2) أحسنت! أكملت المطابقة. أجب الآن عن سؤال التحدي بالأسفل.</p>}
  </div>);
}
