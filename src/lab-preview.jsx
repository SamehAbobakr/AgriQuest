import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import LabConsole from './components/labs/Lab';
import { WIDGETS } from './components/labs/widgets';

const q = new URLSearchParams(location.search);
const labName = q.get('lab') || 'tractor';
const embed = q.get('embed') === '1';
const theme = q.get('theme') || 'dark';
if (theme === 'light') document.documentElement.dataset.theme = 'light';

const TRACTOR_CFG = {
  flag: true,
  word_prompt: 'الجزء الذي يحوّل الطاقة الناتجة عن احتراق الوقود إلى حركة ميكانيكية هو ...',
  word_length: 6, word_hint: 'يبدأ بحرف الألف',
  options: [
    { id: 'a', text: 'المحرك' }, { id: 'b', text: 'القابض' },
    { id: 'c', text: 'العجلات الأمامية' }, { id: 'd', text: 'خزان الوقود' },
  ],
};
const ENGINE_CFG = {
  flag: true,
  challenge_prompt: 'أي جزء داخل المحرك يحوّل الحركة الترددية للمكبس (أعلى/أسفل) إلى حركة دورانية؟',
  challenge_options: [
    { id: 'piston', text: 'المكبس (Piston)' }, { id: 'cylinder', text: 'الأسطوانة (Cylinder)' },
    { id: 'rod', text: 'ذراع التوصيل (Connecting Rod)' }, { id: 'crankshaft', text: 'عمود المرفق (Crankshaft)' },
  ],
};
const FACTORY_CFG = {
  flag: true,
  intro: 'جولة داخل مصنع العصائر: خمس محطات على خط الإنتاج، استكشف المعدات الحقيقية، تتبّع مسار المانجو، ثم شخّص الأعطال.',
  stations: [
    { id: 'washing', name: 'منطقة الغسيل والتنظيف', en: 'Washing & Cleaning', image_url: '/labs/factory-washing.jpg', short: 'غسل الثمار بالماء لإزالة الأتربة والطين والميكروبات السطحية', info: 'خط غسيل بالماء والفراشي الدوارة يزيل الأتربة والطين وبقايا المبيدات السطحية والميكروبات العالقة بالقشر. تنظيف الثمار هنا يحمي المعدات التالية من التآكل ويقلل الحمل الميكروبي قبل التقشير.' },
    { id: 'peeling', name: 'منطقة التقشير ونزع النواة', en: 'Peeling & Pitting', image_url: '/labs/factory-peeling.jpg', short: 'إزالة القشر والنواة للحصول على لُب المانجو الصافي', info: 'تُزال القشرة الخارجية وتُستخرج النواة الصلبة من قلب الثمرة، فلا يصل إلى العصير طعم مرّ أو ألياف خشنة. في المصانع الكبيرة تتم هذه الخطوة بآلات تقشير وتقطيع دوارة، وهنا تظهر الصورة يدويًا لمبدأ العمل نفسه.' },
    { id: 'extraction', name: 'منطقة استخلاص اللب', en: 'Pulp Extraction', image_url: '/labs/factory-extraction.jpg', short: 'هرس وعصر لُب المانجو لفصل العصير واللب عن الألياف الخشنة', info: 'آلة استخلاص (عصّارة) تضغط لُب المانجو وتفصله عن الألياف والبقايا الصلبة، فيخرج عصير أو لب خام ناعم جاهز للمعالجة. كفاءة الاستخلاص تحدد كمية المنتج النهائي وجودة قوامه.' },
    { id: 'thermal', name: 'منطقة المعالجة الحرارية', en: 'Thermal Processing (Pasteurization)', image_url: '/labs/factory-thermal.jpg', short: 'تسخين العصير لدرجة حرارة محددة ثم تبريده لقتل الميكروبات وتثبيط الإنزيمات', info: 'مبادل حراري/سخّان صناعي يرفع حرارة العصير لدرجة وزمن محددين (البسترة) لقتل الميكروبات الممرضة وتثبيط الإنزيمات التي تغيّر اللون والطعم، ثم يُبرَّد بسرعة. هذه الخطوة هي خط الدفاع الأهم ضد فساد العصير.' },
    { id: 'packaging', name: 'منطقة التعبئة والتغليف', en: 'Filling & Packaging', image_url: '/labs/factory-packaging.png', fit: 'contain', short: 'تعبئة العصير في عبوات نظيفة محكمة وإغلاقها دون تلامس مع الهواء', info: 'خط تعبئة آلي يملأ العبوات بالعصير المعالج ويغلقها بإحكام في بيئة نظيفة، ثم يمررها على سير للتغليف والتاريخ. التعبئة السيئة تعني تلوثًا ثانويًا أو تسربًا يفسد كل ما سبق.' },
  ],
  faults: [
    { id: 'f1', text: 'لاحظ مشغّل خط التقشير أن الأتربة والحصى الصغير وصلت مع الثمار إلى الشفرات وتسببت في تآكلها السريع. أي محطة لم تؤدِّ وظيفتها؟' },
    { id: 'f2', text: 'ظهر في العصير طعم مرّ وجزيئات قشر ونوى صغيرة بعد الاستخلاص. أي محطة يجب أن تُراجع أولًا؟' },
    { id: 'f3', text: 'بعد أسبوع من التخزين انتفخت عبوات محكمة الغلق وتغيّر طعم العصير، رغم أن العبوات لم تتسرب. أي مرحلة لم تحقق الحرارة والزمن المطلوبين؟' },
    { id: 'f4', text: 'عبوات كثيرة تخرج بأوزان ناقصة وبها هواء وغطاء غير محكم، مع أن جودة العصير قبل التعبئة كانت ممتازة. أين الخلل؟' },
  ],
};
const WATER_CFG = {
  flag: true, seconds: 20, lives: 3,
  sources: [
    { id: 'surface', name: 'المياه السطحية', en: 'Surface' }, { id: 'ground', name: 'المياه الجوفية', en: 'Ground' },
    { id: 'rain', name: 'مياه الأمطار', en: 'Rain' }, { id: 'stored', name: 'المياه المخزنة', en: 'Stored' },
  ],
  rounds: [
    { id: 'r1', tag: 'موقف ميداني', text: 'مزرعتك تقع على ضفة ترعة، والماء متوفر أمامك طوال العام. من أين ستأخذ مياه الري؟' },
    { id: 'r2', tag: 'موقف ميداني', text: 'أرضك بعيدة عن أي ترعة أو نهر، وتحتها طبقة مياه يمكن الوصول إليها بحفر بئر وتركيب طلمبة. ما المصدر الذي ستجهّزه؟' },
  ],
};
const LIVESTOCK_CFG = {
  scene: 'livestock', flag: true, multiple: false,
  options: [
    { id: 'a', text: 'زيادة كمية العلف في المعالف' },
    { id: 'b', text: 'تحسين التهوية وفتح المراوح وتوفير الظل ومياه الشرب الباردة' },
    { id: 'c', text: 'إغلاق جميع فتحات التهوية لمنع دخول الحرارة' },
    { id: 'd', text: 'زيادة عدد الحيوانات داخل نفس المساحة' },
  ],
};
const SCENE_CFG = {
  scene: 'greenhouse', flag: true, multiple: false, image_url: '/labs/greenhouse.svg',
  spots: [
    { id: 'frame', x: 14, y: 33.6, name: 'الهيكل المعدني', info: 'يدعم الصوبة ويحمل الغطاء.' },
    { id: 'cover', x: 32, y: 27, name: 'الغطاء البلاستيكي', info: 'يحمي النباتات.' },
    { id: 'plants', x: 24, y: 82, name: 'النباتات', info: 'المحصول.' },
    { id: 'service', x: 50, y: 72, name: 'ممر الخدمة', info: 'لحركة العمال.' },
  ],
  options: [{ id: 'a', text: 'الغطاء' }, { id: 'b', text: 'الهيكل' }],
};
const IMAGE_MATCH_CFG = {
  items: [
    { id: 'i1', image_url: '/labs/mango-fruits.jpg', alt: 'مانجو ناضج' },
    { id: 'i2', image_url: '/labs/mango-unripe.jpg', alt: 'مانجو أخضر' },
    { id: 'i3', image_url: '/labs/mango-rotten.jpg', alt: 'مانجو تالف' },
  ],
  options: [{ id: 'a', text: 'ناضج' }, { id: 'b', text: 'أخضر' }, { id: 'c', text: 'تالف' }],
};
const HOTSPOTS_CFG = {
  image_url: '/labs/water-pump-station.jpg',
  prompts: [{ id: 'p1', text: 'المضخة' }, { id: 'p2', text: 'الخزان' }],
};
const DIAGNOSIS_CFG = {
  image_url: '/labs/water-canal-bangladesh.jpg',
  symptoms: [{ id: 's1', text: 'اصفرار الأوراق' }],
  measurements: [{ id: 'm1', label: 'الرطوبة', value: '40%' }],
  diagnoses: [{ id: 'd1', text: 'نقص مياه' }, { id: 'd2', text: 'زيادة أسمدة' }],
  fixes: [{ id: 'f1', text: 'ضبط الري' }, { id: 'f2', text: 'تقليل السماد' }],
};
const SOLAR_CFG = {
  scene: 'solar_pump', flag: true, multiple: false,
  options: [{ id: 'a', text: 'الديزل' }, { id: 'b', text: 'ضوء الشمس' }],
};
const GRAIN_CFG = {
  scene: 'grain_silo', flag: true, multiple: false,
  spots: [
    { id: 'body', x: 25, y: 20, name: 'جسم الصومعة', info: 'وعاء معدني.' },
    { id: 'grain', x: 25, y: 57, name: 'الحبوب المخزنة', info: 'شحنة القمح.' },
    { id: 'sensor', x: 37, y: 37, name: 'حساس الرطوبة', info: 'يراقب الظروف.' },
    { id: 'fans', x: 20, y: 82, name: 'مراوح التهوية', info: 'تدفع الهواء.' },
    { id: 'storage', x: 78, y: 65, name: 'المخزن', info: 'مكان التخزين.' },
  ],
  options: [{ id: 'a', text: 'تجاهل' }, { id: 'b', text: 'فحص' }],
};

const PC_CFG = {"flag": true, "questions": [{"id": "q1", "text": "تربط المكونات ببعضها وتسمح بتبادل البيانات"}, {"id": "q2", "text": "ينفذ التعليمات والعمليات الحسابية والمنطقية"}, {"id": "q3", "text": "ذاكرة مؤقتة تفقد محتوياتها عند انقطاع الكهرباء"}, {"id": "q4", "text": "يدير موارد الكمبيوتر وينظم التواصل بين المستخدم والمكونات"}, {"id": "q5", "text": "تحفظ نظام التشغيل والملفات بصورة دائمة"}, {"id": "q6", "text": "برامج ينفذ بها المستخدم مهامًا محددة مثل الكتابة والتصفح"}, {"id": "c1", "text": "لوحة المفاتيح", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c2", "text": "Microsoft Word", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c3", "text": "بطاقة الرسوميات", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c4", "text": "Linux", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c5", "text": "قرص SSD", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}, {"id": "c6", "text": "Google Chrome", "options": [{"id": "hw", "name": "Hardware"}, {"id": "sw", "name": "Software"}]}], "options": [{"id": "app", "name": "برمجيات تطبيقية"}, {"id": "ram", "name": "ذاكرة RAM"}, {"id": "os", "name": "نظام التشغيل"}, {"id": "mb", "name": "اللوحة الأم"}, {"id": "storage", "name": "وحدات التخزين"}, {"id": "cpu", "name": "المعالج"}]};

const WORKSHOP_SAFETY_CFG = {
  flag: true,
  hero_url: '/labs/workshop-safety/hero.webp',
  ppe_banner_url: '/labs/workshop-safety/scene-ppe.webp',
  emergency_banner_url: '/labs/workshop-safety/scene-emergency.webp',
  scenes: [
    { id: 'mechanical', title: 'منطقة الصيانة الميكانيكية', short: 'الصيانة الميكانيكية', zone: 'الجرار والمحرك', image_url: '/labs/workshop-safety/scene-mechanical.webp' },
    { id: 'electrical', title: 'منطقة الكهرباء والقياس', short: 'الكهرباء والقياس', zone: 'طاولة التوصيلات', image_url: '/labs/workshop-safety/scene-electrical.webp' },
    { id: 'sparks', title: 'منطقة اللحام والجلخ', short: 'الجلخ والشرر', zone: 'حجر الجلخ', image_url: '/labs/workshop-safety/scene-sparks.webp' },
    { id: 'ppe', title: 'طاولة معدات الوقاية الشخصية', short: 'معدات الوقاية', zone: 'تجهيز PPE', image_url: '/labs/workshop-safety/scene-ppe.webp' },
  ],
  prompts: [
    { id: 'moving', text: 'حدد البكرة والسير المكشوفين (الأجزاء الدوارة) في محرك الجرار' },
    { id: 'wires', text: 'حدد الأسلاك الكهربائية التالفة والمكشوفة على طاولة العمل' },
    { id: 'sparks', text: 'حدد منطقة الشرر المتطاير المتجه نحو عبوة الوقود' },
    { id: 'eyes', text: 'من طاولة معدات الوقاية، اختر نظارات حماية العين المناسبة للرايش والشظايا' },
  ],
  ppe: [
    { id: 'eye_metal', tag: 'حماية العين', prompt: 'ما معدة الوقاية المناسبة لحماية العين من الشظايا والرايش المعدني؟', options: [{ id: 'safety_glasses', text: 'نظارات السلامة المخصصة للعمل' }, { id: 'reading_glasses', text: 'النظارة الطبية العادية' }, { id: 'ear_muffs', text: 'واقيات السمع' }, { id: 'gloves', text: 'القفازات الجلدية فقط' }] },
    { id: 'rotating_gloves', tag: 'الأجزاء الدوارة', prompt: 'لماذا يُحذر من ارتداء القفازات الفضفاضة بالقرب من الأجزاء الدوارة؟', options: [{ id: 'pull_in', text: 'لأنها تزيد خطر الانجذاب والانسحاب داخل الماكينة' }, { id: 'color', text: 'لأن لونها يشتت انتباه المشرف' }, { id: 'noise', text: 'لأنها ترفع مستوى الضوضاء داخل الورشة' }, { id: 'rust', text: 'لأنها تسبب صدأ البكرات المعدنية' }] },
    { id: 'noise_ppe', tag: 'مخاطر الضوضاء', prompt: 'ما وسيلة الحماية المناسبة عند العمل في منطقة مرتفعة الضوضاء؟', options: [{ id: 'boots', text: 'حذاء الأمان' }, { id: 'ear_prot', text: 'واقيات السمع' }, { id: 'helmet', text: 'الخوذة فقط' }, { id: 'glasses', text: 'نظارات الحماية' }] },
    { id: 'head_ppe', tag: 'حماية الرأس', prompt: 'ما المعدة الأساسية لحماية الرأس من خطر سقوط الأجسام أو العوائق العلوية؟', options: [{ id: 'helmet', text: 'خوذة الرأس (Hard Hat)' }, { id: 'gloves', text: 'القفازات الواقية' }, { id: 'ear_prot', text: 'واقيات السمع' }, { id: 'apron', text: 'مئزر قماشي عادي' }] },
    { id: 'hot_surfaces', tag: 'المخاطر الحرارية', prompt: 'ما الخطر الأساسي من لمس أجزاء المحرك أو العادم أو المعادن الساخنة حتى بعد التوقف؟', options: [{ id: 'burns', text: 'خطر الحروق الحرارية' }, { id: 'shock', text: 'الصعق الكهربائي المباشر' }, { id: 'slip', text: 'الانزلاق على الأرضية' }, { id: 'none', text: 'لا يوجد خطر بعد توقف المحرك' }] },
  ],
  emergency: [
    { id: 'shock', tag: 'صعق كهربائي', prompt: 'تعرض أحد الموجودين لصعق كهربائي قرب معدة موصلة بالتيار. ما التصرف الصحيح أولًا؟', options: [{ id: 'touch_pull', text: 'اسحبه بيدك فورًا لإبعاده عن السلك' }, { id: 'cut_power', text: 'لا تلمس المصاب، وافصل الكهرباء من مكان آمن ثم اطلب المساعدة' }, { id: 'pour_water', text: 'رش ماءً باردًا لتبريد المنطقة' }, { id: 'ignore', text: 'أكمل العمل حتى تنتهي المهمة' }] },
    { id: 'spark_flammable', tag: 'شرر ومواد قابلة للاشتعال', prompt: 'لاحظت تطاير شرر من حجر جلخ بالقرب من عبوة وقود وخرق ملوثة بالزيت. ماذا تفعل؟', options: [{ id: 'stop_report', text: 'أوقف العمل وفق إجراءات الورشة وحذّر الموجودين وأبلغ المشرف' }, { id: 'remove_while_on', text: 'حاول إزالة العبوة بيدك أثناء استمرار تشغيل الحجر' }, { id: 'speed_up', text: 'أسرع في إنهاء الجلخ قبل حدوث أي مشكلة' }, { id: 'cover_rag', text: 'غطِّ الشرر بقطعة القماش الملوثة بالزيت' }] },
    { id: 'elec_fire', tag: 'حريق كهربائي', prompt: 'نشب حريق كهربائي قرب لوحة التوزيع بالورشة. أي تصرف ممنوع تمامًا؟', options: [{ id: 'use_water', text: 'استخدام الماء لإطفاء الحريق الكهربائي' }, { id: 'warn_others', text: 'تحذير الموجودين في الورشة' }, { id: 'evacuate', text: 'اتباع مسار الإخلاء المعتمد' }, { id: 'call_help', text: 'إبلاغ المشرف وطلب الدفاع المدني' }] },
    { id: 'resume_work', tag: 'بعد معالجة الخطر', prompt: 'متى يُسمح باستئناف العمل داخل الورشة بعد الإبلاغ عن خطر أو عطل؟', options: [{ id: 'verify_safe', text: 'بعد تحقق المسؤول المختص من معالجة الخطر وعودة وسائل الحماية وتسجيل الملاحظة' }, { id: 'immediately', text: 'فورًا بمجرد ابتعاد المتدرب عن المكان' }, { id: 'no_report', text: 'دون إبلاغ المشرف ما دامت الماكينة تعمل' }, { id: 'remove_guard', text: 'بعد إزالة حواجز الحماية لتسهيل العمل' }] },
  ],
};

const LABS = {
  workshop_safety: { type: 'workshop_safety', title: 'اكتشف مخاطر الورشة', points: 50, cfg: WORKSHOP_SAFETY_CFG },
  pcbuild: { type: 'pcbuild', title: 'تجميع الكمبيوتر', points: 50, cfg: PC_CFG },
  tractor: { type: 'tractor', title: 'رحلة القوة داخل الجرار', points: 20, cfg: TRACTOR_CFG },
  engine: { type: 'engine', title: 'داخل محرك الجرار', points: 20, cfg: ENGINE_CFG },
  factory: { type: 'factory', title: 'جولة داخل مصنع العصائر', points: 25, cfg: FACTORY_CFG },
  watercards: { type: 'watercards', title: 'مدير مياه المزرعة', points: 20, cfg: WATER_CFG },
  livestock: { type: 'multiple_choice', title: 'وراء أبواب مزارع الإنتاج الحيواني', points: 20, cfg: LIVESTOCK_CFG },
  scene: { type: 'multiple_choice', title: 'اكتشف الصوبة', points: 20, cfg: SCENE_CFG },
  imagematch: { type: 'image_match', title: 'طابق الصور', points: 20, cfg: IMAGE_MATCH_CFG },
  hotspots: { type: 'hotspots', title: 'نقاط على الصورة', points: 20, cfg: HOTSPOTS_CFG },
  diagnosis: { type: 'diagnosis', title: 'تشخيص الأعطال', points: 20, cfg: DIAGNOSIS_CFG },
  solar: { type: 'multiple_choice', title: 'الشمس تتحول إلى طاقة', points: 20, cfg: SOLAR_CFG },
  grain: { type: 'multiple_choice', title: 'أنقذ شحنة القمح', points: 20, cfg: GRAIN_CFG },
};

function LabHost({ name }) {
  const def = LABS[name] || LABS.tractor;
  const W = WIDGETS[def.type];
  const [val, setVal] = useState(() => W.init(def.cfg));
  const task = { id: 't1', title: def.title, points: def.points, lab_type: def.type, lab_config: def.cfg };
  return (
    <div className="pane-lab" style={{ minHeight: '100vh' }}>
      <div className="console-b">
        <LabConsole task={task} solved={false} val={val} set={setVal} res={null} busy={false} onSend={() => {}} />
      </div>
    </div>
  );
}

function Frame() {
  if (embed) return <LabHost name={labName} />;
  const widths = [390, 590, 768, 1280];
  return (
    <div style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start', background: '#0b1220', minHeight: '100vh' }}>
      {widths.map((w) => (
        <div key={w} data-frame={w} style={{ width: w, maxWidth: '100%' }}>
          <div style={{ color: '#fff', fontFamily: 'monospace', marginBottom: 6 }}>{w}px</div>
          <iframe title={`lab-${w}`} src={`?lab=${labName}&embed=1&theme=${theme}`} style={{ width: w, height: w === 390 ? 900 : w === 590 ? 900 : 900, border: '1px solid #334', borderRadius: 8, background: '#172030' }} />
        </div>
      ))}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Frame />);
