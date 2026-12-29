export const GROUPS = { bind: 'الربط والفك', cut: 'القطع والتشكيل', hold: 'التثبيت', measure: 'القياس' };
// [id, name, group, photo file in /public/labs/challenge/]
export const TOOLS = [['wrench','مفتاح ربط','bind'],['saw','منشار معادن','cut'],['vise','ملزمة','hold'],['tape','شريط قياس','measure'],['driver','مفك عادي','bind'],['file','مبرد','cut'],['clamp','مشبك','hold'],['caliper','قدمة ذات ورنية','measure']];
export const FIX = ['driver','wrench','pliers','hammer'];
export const NAMES = { ...Object.fromEntries(TOOLS.map((t) => [t[0], t[1]])), pliers: 'زرادية', hammer: 'شاكوش' };
export const JOBS = [['slot','مسمار بشق مستقيم في غطاء الجرار لازم يتفك','driver','بص على رأس المسمار: محتاج طرف مسطح يدخل في الشق.'],['nut','صامولة سداسية على العجلة','wrench','محتاج أداة تمسك أوجه الصامولة.'],['wire','سلك لازم تمسكه وتتنيه','pliers','محتاج أداة بفكين تمسك وتتني.']];
export const STEPS = [['fix','ثبّت القطعة'],['cut','اقطع الجزء المطلوب بمنشار المعادن'],['smooth','سوّي الحواف بالمبرد']];
export const HOLDS = [
  ['bench','برد قطعة معدنية على منضدة الورشة','vise',{ near: 'القطعة بين الفكين بإحكام، والجزء المطلوب برده قريب منهم', far: 'القطعة بارزة بعيد عن الفكين' }, 'near'],
  ['pair','تثبيت قطعتين مع بعض أثناء الشغل','clamp',{ align: 'أطابق القطعتين ثم أربط المشبك عليهما', hand: 'أربط قطعة وأمسك الثانية بإيدي' }, 'align'],
];
export const correctIds = () => [
  ...TOOLS.map((t) => `s1:${t[0]}:${t[2]}`), ...JOBS.map((j) => `s2:${j[0]}:${j[2]}`),
  ...STEPS.map((s, i) => `s3:${i}:${s[0]}`), ...HOLDS.flatMap((h) => [`s4:${h[0]}:${h[2]}`, `s4:${h[0]}:${h[4]}`]),
];
export function presetTask() {
  const all = [
    ...TOOLS.flatMap((t) => Object.keys(GROUPS).map((g) => `s1:${t[0]}:${g}`)),
    ...JOBS.flatMap((j) => FIX.map((t) => `s2:${j[0]}:${t}`)),
    ...STEPS.flatMap((_, i) => STEPS.map((s) => `s3:${i}:${s[0]}`)),
    ...HOLDS.flatMap((h) => ['vise', 'clamp', ...Object.keys(h[3])].map((a) => `s4:${h[0]}:${a}`)),
  ];
  const ok = new Set(correctIds());
  return { title: 'تحدي ورشة المهندس', body: 'وصل جرار يحتاج صيانة. جهز أدواتك، نفذ المراحل الأربع، واستلم العلم.', points: 50, position: 5, lab_type: 'multiple_choice',
    draft: { scene: 'workshop_challenge', multiple: true, flag: true, explanation: 'اخترت الأداة المناسبة لكل عملية.', options: all.map((id) => ({ id, text: id, ...(ok.has(id) ? { k_correct: true } : {}) })) } };
}
