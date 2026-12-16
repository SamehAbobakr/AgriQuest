import { useState } from 'react';

// «أنقذ شحنة القمح!» — رسم مقطعي تفاعلي لصومعة ومخزن حبوب: يضغط المتعلم على النقاط ليكتشف الأجزاء،
// ثم يتعرف على مخاطر الرطوبة والحرارة والحشرات، وبعد اكتشاف كل الأجزاء يُفتح سؤال التحدي.
const RISKS = [
  ['الرطوبة', 'تسبب العفن وتكتل الحبوب وارتفاع حرارتها.'],
  ['الحرارة', 'تسرّع تلف الحبوب وتجذب الحشرات.'],
  ['الحشرات والقوارض', 'تأكل الحبوب وتلوثها وتفقدها قيمتها.'],
];

export default function GrainSilo({ cfg, val, set }) {
  const [act, setAct] = useState(null);
  const found = val.found || [];
  const open = (p) => { setAct(p); if (!found.includes(p.id)) set({ ...val, found: [...found, p.id] }); };
  return (<div className="gs">
    <p className="muted">اضغط على النقاط المرقمة داخل الصومعة والمخزن لتكتشف أجزاءهما: <bdi>{found.length}/{cfg.spots.length}</bdi></p>
    <div className="scene gs-scene">
      <svg viewBox="0 0 480 300" role="img" aria-label="رسم مقطعي لصومعة حبوب ومخزن زراعي بجوارهما ناقل وحساسات ومراوح تهوية">
        <defs>
          <linearGradient id="gs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3f7fbf" /><stop offset="1" stopColor="#dbeaf5" /></linearGradient>
          <linearGradient id="gs-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a8815a" /><stop offset="1" stopColor="#5f4027" /></linearGradient>
          <linearGradient id="gs-metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5b6675" /><stop offset=".45" stopColor="#d3dbe4" /><stop offset="1" stopColor="#687483" /></linearGradient>
          <linearGradient id="gs-grain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2cc63" /><stop offset="1" stopColor="#c18f2b" /></linearGradient>
          <linearGradient id="gs-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9c8a4" /><stop offset="1" stopColor="#b59b6f" /></linearGradient>
          <linearGradient id="gs-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9c4a3a" /><stop offset="1" stopColor="#6f3328" /></linearGradient>
        </defs>
        {/* السماء والأرض */}
        <rect width="480" height="300" fill="url(#gs-sky)" />
        <circle cx="430" cy="44" r="22" fill="#fff6cc" opacity=".85" />
        <path d="M0 180Q90 150 190 174T370 166T480 176V240H0Z" fill="#8fa77c" opacity=".7" />
        <rect y="228" width="480" height="72" fill="url(#gs-soil)" />
        <path d="M0 228H480" stroke="#6f8f57" strokeWidth="6" />
        {[250, 272, 292].map((y) => <path key={y} d={`M0 ${y}Q240 ${y - 6} 480 ${y}`} stroke="#4f351e" strokeWidth="2" fill="none" opacity=".45" />)}

        {/* الصومعة */}
        <ellipse cx="120" cy="240" rx="82" ry="10" fill="#000" opacity=".22" />
        <rect x="70" y="226" width="9" height="24" fill="#5b6675" /><rect x="161" y="226" width="9" height="24" fill="#5b6675" />
        <path d="M62 90Q120 20 178 90Z" fill="#6b7686" />
        <rect x="62" y="90" width="116" height="138" fill="url(#gs-metal)" />
        {[112, 148, 186, 222].map((y) => <path key={y} d={`M62 ${y}H178`} stroke="#3f4a59" strokeWidth="2" opacity=".55" />)}
        {/* المقطع الداخلي: الحبوب + الرطوبة + الحرارة */}
        <rect x="82" y="104" width="76" height="116" rx="6" fill="#172033" />
        <path d="M84 146Q122 138 156 146V214Q156 218 152 218H88Q84 218 84 214Z" fill="url(#gs-grain)" />
        <path d="M84 146Q122 138 156 146" stroke="#f7df8f" strokeWidth="3" fill="none" />
        {[[98, 164], [120, 156], [142, 170], [106, 188], [134, 196], [114, 206], [92, 202], [146, 186]].map(([x, y]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="4" ry="2.4" fill="#a87823" opacity=".75" transform={`rotate(${(x * 7) % 40 - 20} ${x} ${y})`} />)}
        {[[102, 122], [122, 116], [142, 124]].map(([x, y]) => <path key={x} d={`M${x} ${y - 6}q3 5 0 8q-3 -3 0 -8Z`} fill="#6fc3ff" />)}
        {[[110, 132], [132, 130]].map(([x, y]) => <path key={x} d={`M${x - 8} ${y}q4 -5 8 0t8 0`} stroke="#ffb35c" strokeWidth="2" fill="none" opacity=".85" />)}
        {/* سقف وفتحة التعبئة والناقل العلوي */}
        <path d="M190 32H146Q132 32 124 46" stroke="#9aa7b8" strokeWidth="10" fill="none" strokeLinecap="round" />
        <rect x="188" y="32" width="11" height="206" fill="url(#gs-metal)" />
        {[50, 80, 110, 140, 170, 200, 226].map((y) => <path key={y} d={`M188 ${y}H199`} stroke="#3f4a59" strokeWidth="2" opacity=".55" />)}
        {[[122, 48], [118, 56], [127, 58]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.6" fill="#e9bd4d" />)}
        {/* الحساس */}
        <rect x="169" y="102" width="16" height="22" rx="4" fill="#e8eef5" stroke="#44546a" strokeWidth="2" />
        <circle cx="177" cy="110" r="3.2" fill="#e5484d" /><path d="M171 120H183" stroke="#44546a" strokeWidth="2" />
        <path d="M186 104q7 9 0 18M191 100q10 14 0 27" stroke="#7fd0ff" strokeWidth="2" fill="none" opacity=".9" />
        {/* قاعدة الصومعة والمراوح وفتحة التفريغ */}
        <path d="M62 228H178L134 252H106Z" fill="#596575" />
        {[92, 148].map((cx) => (<g key={cx}>
          <circle cx={cx} cy="238" r="9" fill="#12314f" stroke="#9aa7b8" strokeWidth="2" />
          <path d={`M${cx} 231v14M${cx - 6} 234l12 8M${cx - 6} 242l12 -8`} stroke="#7fd0ff" strokeWidth="2" strokeLinecap="round" />
        </g>))}
        <rect x="110" y="250" width="20" height="12" fill="#4b5563" />
        <rect x="130" y="253" width="66" height="10" rx="4" fill="url(#gs-metal)" />
        {[144, 160, 176, 190].map((x) => <path key={x} d={`M${x} 253v10`} stroke="#3f4a59" strokeWidth="2" />)}

        {/* المخزن */}
        <ellipse cx="374" cy="236" rx="92" ry="10" fill="#000" opacity=".2" />
        <polygon points="286,160 374,116 462,160" fill="url(#gs-roof)" />
        <rect x="300" y="160" width="148" height="74" fill="url(#gs-wall)" />
        <rect x="300" y="160" width="148" height="74" fill="none" stroke="#8e7752" strokeWidth="2" />
        <rect x="344" y="176" width="60" height="58" rx="3" fill="#2a2119" />
        {/* أكياس وجبة داخل المخزن */}
        {[[352, 214], [372, 214], [392, 214], [362, 196], [382, 196]].map(([x, y]) => (<g key={`${x}-${y}`}>
          <rect x={x} y={y} width="17" height="16" rx="5" fill="#e3bd6b" stroke="#b38f43" strokeWidth="1.5" />
          <path d={`M${x + 4} ${y + 5}h9`} stroke="#b38f43" strokeWidth="1.5" />
        </g>))}
        <rect x="414" y="176" width="18" height="24" rx="3" fill="#2a4a66" stroke="#8e7752" strokeWidth="2" />
        <path d="M418 176v24M428 176v24" stroke="#8e7752" strokeWidth="1.5" />
        <path d="M300 146Q330 132 374 116" stroke="#fff" strokeWidth="2" fill="none" opacity=".2" />
      </svg>
      {cfg.spots.map((p, i) => <button type="button" key={p.id} className={found.includes(p.id) ? 'seen' : ''} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={`اكتشف النقطة ${i + 1}`} onClick={() => open(p)}>{found.includes(p.id) ? '✓' : i + 1}</button>)}
    </div>
    <div className="note-ok" role="status">{act ? <><strong>{act.name}:</strong> {act.info}</> : 'ابدأ بالضغط على أي نقطة مرقمة داخل الصومعة أو المخزن.'}</div>
    <ul className="gs-risks" aria-label="مخاطر التخزين السيئ">
      {RISKS.map(([t, d]) => <li key={t}><b>{t}:</b> {d}</li>)}
    </ul>
  </div>);
}
