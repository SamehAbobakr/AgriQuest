import { useState } from 'react';

// «وراء أبواب مزارع الإنتاج الحيواني» — يختار المتعلم نوع المنشأة (أبقار/دواجن/أغنام/ماعز)،
// ثم يضغط على 5 نقاط ليكتشف مكونات المبنى ووظيفة كل مكوّن. بعد إكمال مكونات نوع واحد يُفتح سؤال الإجهاد الحراري.
const TYPES = [
  {
    id: 'cows', name: 'حظيرة أبقار', emoji: '🐄',
    spots: [
      { id: 'cover', x: 25, y: 27, name: 'السقف والجدران', info: 'سقف عازل للحرارة وجوانب مفتوحة تسمح بمرور الهواء وتحمي الأبقار من الشمس والمطر.' },
      { id: 'vent', x: 71, y: 39, name: 'فتحات التهوية والمراوح', info: 'فتحة علوية ومراوح معلّقة تطرد الحرارة والرطوبة والغازات وتجدد الهواء داخل الحظيرة.' },
      { id: 'feed', x: 42, y: 81, name: 'أماكن التغذية والشرب', info: 'معلف أمامي طويل للعلائق الخضراء والجافة ومشرب مياه نظيفة متاحة دائمًا.' },
      { id: 'floor', x: 81, y: 88, name: 'الأرضيات ومناطق الحركة', info: 'أرضية خرسانية مائلة غير زلقة وممرات واسعة تسهّل حركة الأبقار وتنظيف الحظيرة.' },
      { id: 'light', x: 45, y: 38, name: 'الإضاءة', info: 'إضاءة كافية تنظم نشاط الأبقار وإنتاج اللبن وتساعد في المتابعة اليومية.' },
    ],
  },
  {
    id: 'poultry', name: 'عنبر دواجن', emoji: '🐔',
    spots: [
      { id: 'cover', x: 23, y: 34, name: 'السقف والجدران', info: 'عنبر مغلق بجدران عازلة وسقف محكم للتحكم في درجة الحرارة ومنع دخول الطيور البرية.' },
      { id: 'vent', x: 88, y: 56, name: 'فتحات التهوية والمراوح', info: 'مراوح شفط في أحد الجانبين وفتحات دخول هواء في الجانب الآخر لتجديد الهواء وطرد الرطوبة والأمونيا.' },
      { id: 'feed', x: 49, y: 70, name: 'أماكن التغذية والشرب', info: 'خطوط معالف أوتوماتيكية وحلمات شرب موزعة بانتظام حتى تصل كل الطيور إلى الغذاء والماء.' },
      { id: 'floor', x: 29, y: 87, name: 'الأرضيات ومناطق الحركة', info: 'فرشة ناعمة جافة من نشارة الخشب تمتص الرطوبة وتسمح للطيور بالحركة بحرية.' },
      { id: 'light', x: 69, y: 39, name: 'الإضاءة', info: 'برنامج إضاءة منظم يضبط فترات النشاط والراحة ونمو الطيور.' },
    ],
  },
  {
    id: 'sheep', name: 'حظيرة أغنام', emoji: '🐑',
    spots: [
      { id: 'cover', x: 58, y: 26, name: 'السقف والجدران', info: 'مظلة منحدرة بسيطة تحمي الأغنام من الأمطار والشمس، مع جوانب مفتوحة لتجديد الهواء.' },
      { id: 'vent', x: 42, y: 30, name: 'فتحات التهوية والمراوح', info: 'فتحة علوية تحت السقف تسمح بخروج الهواء الدافئ الرطب ودخول هواء نقي دون تيارات مباشرة.' },
      { id: 'feed', x: 83, y: 68, name: 'أماكن التغذية والشرب', info: 'معلف أعلاف جافة مرتفع عن الأرض ومشرب مياه نظيفة بعيد عن أماكن النوم.' },
      { id: 'floor', x: 62, y: 89, name: 'الأرضيات ومناطق الحركة', info: 'أرضية ترابية جافة غير زلقة وفناء واسع للحركة والتشميس.' },
      { id: 'light', x: 20, y: 50, name: 'الإضاءة', info: 'إضاءة طبيعية كافية عبر الجوانب المفتوحة مع إضاءة مساعدة في الأيام الغائمة.' },
    ],
  },
  {
    id: 'goats', name: 'حظيرة ماعز', emoji: '🐐',
    spots: [
      { id: 'cover', x: 77, y: 31, name: 'السقف والجدران', info: 'سقف مائل يحمي من المطر مع جوانب شبكية تسمح بالتهوية وتمنع تسلل الحيوانات المفترسة.' },
      { id: 'vent', x: 50, y: 18, name: 'فتحات التهوية والمراوح', info: 'فتحة علوية وشبك جانبي يطردان الرطوبة والروائح ويحافظان على هواء نقي وجاف.' },
      { id: 'feed', x: 86, y: 53, name: 'أماكن التغذية والشرب', info: 'معلف أعلاف مرتفع عن الأرض ومشرب مياه نظيف لأن الماعز لا تأكل إلا علفًا نظيفًا بعيدًا عن الأرض.' },
      { id: 'floor', x: 55, y: 68, name: 'الأرضيات ومناطق الحركة', info: 'أرضية شبكية مرتفعة تتسرب منها الفضلات فتبقى جافة، مع منحدر آمن للصعود والنزول.' },
      { id: 'light', x: 31, y: 38, name: 'الإضاءة', info: 'إضاءة جيدة عبر الشبك الجانبي مع إضاءة إضافية ضرورية في الأيام المظلمة.' },
    ],
  },
];

function CowScene() {
  return (<svg viewBox="0 0 480 300" role="img" aria-label="حظيرة أبقار مفتوحة الجوانب بها سقف ومراوح ومعلف ومشرب وأبقار">
    <defs>
      <linearGradient id="lb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f93d1" /><stop offset="1" stopColor="#dcecf7" /></linearGradient>
      <linearGradient id="lb-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fb173" /><stop offset="1" stopColor="#5f8746" /></linearGradient>
      <linearGradient id="lb-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a96a6" /><stop offset="1" stopColor="#4c5868" /></linearGradient>
    </defs>
    <rect width="480" height="232" fill="url(#lb-sky)" />
    <rect y="226" width="480" height="74" fill="url(#lb-grass)" />
    <circle cx="432" cy="46" r="20" fill="#fff3c4" opacity=".8" />
    <rect x="30" y="228" width="420" height="54" fill="#cfc6b4" />
    <path d="M30 228H450" stroke="#a79c88" strokeWidth="3" />
    {[330, 350, 370, 390, 410, 430].map((x) => <path key={x} d={`M${x} 232V278`} stroke="#a79c88" strokeWidth="2" opacity=".7" />)}
    <path d="M118 238V276M126 238V276" stroke="#a79c88" strokeWidth="2" opacity=".6" />
    <rect x="46" y="104" width="388" height="124" fill="#17301f" opacity=".2" />
    {[132, 226, 318].map((x, i) => (<g key={x} transform={`translate(${x} ${i === 1 ? 188 : 190})`}>
      <rect x="-28" y="16" width="8" height="24" rx="3" fill="#e3ddcf" /><rect x="-10" y="18" width="8" height="22" rx="3" fill="#e3ddcf" />
      <rect x="10" y="18" width="8" height="22" rx="3" fill="#e3ddcf" /><rect x="26" y="16" width="8" height="24" rx="3" fill="#e3ddcf" />
      <ellipse rx="40" ry="22" fill="#f5f2ea" stroke="#c9c2b2" strokeWidth="1.5" />
      <ellipse cx="-10" cy="-6" rx="15" ry="11" fill="#3a3a3a" opacity=".85" />
      <ellipse cx="16" cy="8" rx="10" ry="8" fill="#3a3a3a" opacity=".75" />
      <path d="M-38 -2Q-52 6 -47 20" stroke="#e9e4d8" strokeWidth="4" fill="none" strokeLinecap="round" />
      <ellipse cx="40" cy="-6" rx="17" ry="14" fill="#f5f2ea" stroke="#c9c2b2" strokeWidth="1.5" />
      <ellipse cx="50" cy="-2" rx="8" ry="6" fill="#eeb2ac" />
      <circle cx="43" cy="-11" r="2.3" fill="#222" />
      <path d="M34 -19q-7 -8 -13 -3M48 -21q4 -9 12 -5" stroke="#d9d2c2" strokeWidth="4" fill="none" strokeLinecap="round" />
    </g>))}
    <path d="M78 238H318L306 254H90Z" fill="#b08a56" />
    <path d="M84 238q20 -12 40 -3t42 -4t40 5t46 -4t40 4V238Z" fill="#c9b458" />
    <rect x="346" y="238" width="94" height="17" rx="4" fill="#5d6673" />
    <rect x="351" y="241" width="84" height="7" rx="3" fill="#63b6e8" />
    {[[158, 85], [340, 90]].map(([cx, y0]) => (<g key={cx}>
      <path d={`M${cx} ${y0}V99`} stroke="#4c5868" strokeWidth="3" />
      <circle cx={cx} cy="114" r="16" fill="#22303f" stroke="#9aa7b8" strokeWidth="2" />
      <path d={`M${cx} 101v26M${cx - 12} 107l24 14M${cx - 12} 121l24 -14`} stroke="#bfe5ff" strokeWidth="2.5" strokeLinecap="round" />
    </g>))}
    {[[215, 66], [292, 75]].map(([x, y0]) => (<g key={x}>
      <path d={`M${x} ${y0}V105`} stroke="#3a4450" strokeWidth="2" />
      <circle cx={x} cy="111" r="13" fill="#ffe680" opacity=".25" />
      <circle cx={x} cy="111" r="5" fill="#ffe680" />
    </g>))}
    {[46, 166, 286, 434].map((x) => <rect key={x} x={x - 5} y="104" width="10" height="126" fill="#7b6a54" />)}
    <polygon points="16,106 240,36 464,106 436,120 240,58 44,120" fill="url(#lb-roof)" />
    <path d="M214 40L240 24L266 40L258 50H222Z" fill="#5d6a7a" />
    <path d="M222 44H258" stroke="#1e2833" strokeWidth="4" />
  </svg>);
}

function PoultryScene() {
  return (<svg viewBox="0 0 480 300" role="img" aria-label="عنبر دواجن مغلق به مراوح شفط ومعالف وحلمات شرب وفرشة ناعمة وطيور">
    <defs>
      <linearGradient id="lb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f93d1" /><stop offset="1" stopColor="#dcecf7" /></linearGradient>
      <linearGradient id="lb-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fb173" /><stop offset="1" stopColor="#5f8746" /></linearGradient>
      <linearGradient id="lb-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a96a6" /><stop offset="1" stopColor="#4c5868" /></linearGradient>
      <linearGradient id="lb-in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbf1dc" /><stop offset="1" stopColor="#ead6ae" /></linearGradient>
    </defs>
    <rect width="480" height="232" fill="url(#lb-sky)" />
    <rect y="226" width="480" height="74" fill="url(#lb-grass)" />
    <rect x="66" y="122" width="348" height="144" fill="url(#lb-in)" />
    <path d="M84 172H392" stroke="#6d879c" strokeWidth="3" />
    {[110, 180, 250, 320, 380].map((x) => (<g key={x}>
      <path d={`M${x} 172v9`} stroke="#6d879c" strokeWidth="2" />
      <circle cx={x} cy="184" r="3" fill="#63b6e8" />
      <path d={`M${x} 188q-2 4 0 6q2 -2 0 -6Z`} fill="#63b6e8" opacity=".8" />
    </g>))}
    <path d="M84 198H392" stroke="#8a7a63" strokeWidth="3" />
    {[135, 235, 335].map((x) => (<g key={x}>
      <path d={`M${x} 198v6`} stroke="#8a7a63" strokeWidth="2" />
      <path d={`M${x - 16} 206H${x + 16}L${x + 9} 220H${x - 9}Z`} fill="#d9b45c" stroke="#a07c30" strokeWidth="1.5" />
      <ellipse cx={x} cy="206" rx="15" ry="3.5" fill="#f0d27f" />
    </g>))}
    {[[150, 98], [330, 98]].map(([x, y0]) => (<g key={x}>
      <path d={`M${x} ${y0}V112`} stroke="#3a4450" strokeWidth="2" />
      <circle cx={x} cy="118" r="14" fill="#ffe680" opacity=".28" />
      <circle cx={x} cy="118" r="5.5" fill="#ffe680" />
    </g>))}
    <rect x="66" y="248" width="348" height="18" fill="#e5d4a4" />
    {[[90, 252], [150, 256], [215, 251], [270, 257], [330, 252], [385, 256], [120, 260], [300, 261]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="#c9b277" />)}
    {[[100, 244, 1], [165, 245, -.9], [225, 243, 1], [285, 245, -.9], [345, 244, 1], [390, 243, -.9]].map(([x, y, s]) => (<g key={x} transform={`translate(${x} ${y}) scale(${s} 1)`}>
      <ellipse rx="10" ry="6.5" fill="#ffe07a" />
      <circle cx="7" cy="-5" r="4.6" fill="#ffe07a" />
      <path d="M11 -5l5 1.5l-5 1.5Z" fill="#e08a2b" />
      <circle cx="8" cy="-6" r="1" fill="#333" />
      <path d="M-3 6v4M3 6v4" stroke="#d98a2a" strokeWidth="1.6" />
      <path d="M-9 -1q-5 -3 -8 0" stroke="#f2c94c" strokeWidth="2" fill="none" />
    </g>))}
    <rect x="48" y="122" width="18" height="148" fill="#cfd6dd" stroke="#8f9cab" strokeWidth="2" />
    <rect x="414" y="122" width="18" height="148" fill="#cfd6dd" stroke="#8f9cab" strokeWidth="2" />
    <rect x="66" y="266" width="348" height="10" fill="#9aa3ae" />
    {[160, 190].map((y) => (<g key={y}>
      <rect x="48" y={y} width="18" height="12" fill="#3d566d" />
      <path d={`M44 ${y + 6}h-12M36 ${y + 6}l5 -4M36 ${y + 6}l5 4`} stroke="#2f7fb8" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>))}
    {[[424, 168, 19], [424, 214, 13]].map(([cx, cy, r]) => (<g key={cy}>
      <circle cx={cx} cy={cy} r={r} fill="#22303f" stroke="#9aa7b8" strokeWidth="2.5" />
      <circle cx={cx} cy={cy} r={r * .45} fill="#8fa3b6" />
      <path d={`M${cx - r * .8} ${cy}a${r * .8} ${r * .8} 0 0 1 ${r * 1.6} 0M${cx + r * .8} ${cy}a${r * .8} ${r * .8} 0 0 1 ${-r * 1.6} 0`} stroke="#bfe5ff" strokeWidth="2.5" fill="none" />
    </g>))}
    <polygon points="28,124 240,52 452,124 452,138 240,68 28,138" fill="url(#lb-roof)" />
    <path d="M40 127L240 58L440 127" stroke="#c9d3de" strokeWidth="3" strokeDasharray="7 5" fill="none" opacity=".7" />
  </svg>);
}

function SheepScene() {
  return (<svg viewBox="0 0 480 300" role="img" aria-label="حظيرة أغنام بسقف مائل مفتوح الجوانب ومعلف أعلاف جافة ومشرب وأغنام">
    <defs>
      <linearGradient id="lb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f93d1" /><stop offset="1" stopColor="#dcecf7" /></linearGradient>
      <linearGradient id="lb-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fb173" /><stop offset="1" stopColor="#5f8746" /></linearGradient>
      <linearGradient id="lb-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b0745a" /><stop offset="1" stopColor="#7a4634" /></linearGradient>
    </defs>
    <rect width="480" height="220" fill="url(#lb-sky)" />
    <rect y="210" width="480" height="90" fill="url(#lb-grass)" />
    <circle cx="424" cy="50" r="22" fill="#fff3c4" opacity=".85" />
    <ellipse cx="232" cy="238" rx="216" ry="27" fill="#c9b089" />
    <rect x="76" y="150" width="224" height="84" fill="#8f7a58" opacity=".35" />
    {[130, 190, 250, 310].map((x, i) => (<g key={x} transform={`translate(${x} ${i === 2 ? 222 : 228})`}>
      <rect x="-13" y="-2" width="5" height="16" rx="2" fill="#4a3b33" /><rect x="-3" y="0" width="5" height="15" rx="2" fill="#4a3b33" />
      <rect x="7" y="0" width="5" height="15" rx="2" fill="#4a3b33" /><rect x="15" y="-2" width="5" height="16" rx="2" fill="#4a3b33" />
      <g fill="#f7f4ec" stroke="#d8d2c4" strokeWidth="1.2">
        <circle cx="-16" cy="-13" r="12" /><circle cx="0" cy="-18" r="14" /><circle cx="16" cy="-13" r="12" />
        <circle cx="-7" cy="-7" r="11" /><circle cx="8" cy="-7" r="11" />
      </g>
      <ellipse cx="-27" cy="-14" rx="8" ry="9.5" fill="#4a3b33" />
      <ellipse cx="-35" cy="-16" rx="4" ry="2.5" fill="#3b2e28" />
      <circle cx="-29" cy="-17" r="1.5" fill="#f4efe2" />
    </g>))}
    <g>
      <path d="M362 232L392 176H398L378 232Z" fill="#7b6a54" />
      <path d="M436 232L406 176H400L420 232Z" fill="#7b6a54" />
      <path d="M378 186H418L430 212H368Z" fill="#e2c15c" />
      <path d="M368 212q10 8 20 2t20 3t22 -4l-4 16H372Z" fill="#d4ae45" />
      <path d="M382 192v30M396 188v34M410 192v32" stroke="#c49a35" strokeWidth="1.5" opacity=".6" />
      <rect x="358" y="230" width="86" height="7" rx="3" fill="#6c5b47" />
    </g>
    <rect x="120" y="250" width="92" height="17" rx="4" fill="#5d6673" />
    <rect x="125" y="253" width="82" height="7" rx="3" fill="#63b6e8" />
    <g>
      <path d="M96 130V144" stroke="#3a4450" strokeWidth="2" />
      <circle cx="96" cy="150" r="13" fill="#ffe680" opacity=".25" />
      <circle cx="96" cy="150" r="5.5" fill="#ffe680" />
    </g>
    {[[76, 132], [180, 111], [292, 86]].map(([x, y]) => <rect key={x} x={x - 4} y={y} width="8" height={234 - y} fill="#7b6a54" />)}
    <polygon points="40,120 185,88 193,107 60,138" fill="url(#lb-roof)" />
    <polygon points="212,82 310,60 330,78 220,102" fill="url(#lb-roof)" />
    <polygon points="180,74 232,62 236,70 184,82" fill="#6a3d2d" />
    <path d="M190 82v7M220 70v8" stroke="#6a3d2d" strokeWidth="3" />
    {[[198, 92], [204, 82], [210, 72]].map(([x, y]) => <path key={x} d={`M${x} ${y}v-9M${x} ${y - 9}l-4 5M${x} ${y - 9}l4 5`} stroke="#e8f6ff" strokeWidth="2.5" fill="none" strokeLinecap="round" />)}
  </svg>);
}

function GoatShape({ x, y, s = 1 }) {
  return (<g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-14" y="-20" width="5" height="20" rx="2" fill="#cdb892" /><rect x="-6" y="-20" width="5" height="20" rx="2" fill="#d8c5a1" />
    <rect x="8" y="-20" width="5" height="20" rx="2" fill="#cdb892" /><rect x="14" y="-20" width="5" height="20" rx="2" fill="#d8c5a1" />
    <ellipse cx="0" cy="-32" rx="23" ry="14" fill="#e7d9c0" stroke="#c4b08c" strokeWidth="1.4" />
    <path d="M-22 -36q-8 -6 -10 -14" stroke="#e7d9c0" strokeWidth="4" fill="none" strokeLinecap="round" />
    <ellipse cx="20" cy="-42" rx="11" ry="10" fill="#e7d9c0" stroke="#c4b08c" strokeWidth="1.4" />
    <path d="M16 -50q-4 -12 -14 -14M24 -51q3 -12 13 -14" stroke="#8f7a5c" strokeWidth="3.5" fill="none" strokeLinecap="round" />
    <circle cx="23" cy="-44" r="1.8" fill="#222" />
    <path d="M18 -34q2 7 0 10q-4 -3 0 -10Z" fill="#b7a283" />
    <ellipse cx="30" cy="-40" rx="4" ry="3" fill="#c9b596" />
  </g>);
}

function GoatsScene() {
  return (<svg viewBox="0 0 480 300" role="img" aria-label="حظيرة ماعز مرتفعة بأرضية شبكية ومنحدر ومعلف ومشرب">
    <defs>
      <linearGradient id="lb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f93d1" /><stop offset="1" stopColor="#dcecf7" /></linearGradient>
      <linearGradient id="lb-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fb173" /><stop offset="1" stopColor="#5f8746" /></linearGradient>
      <linearGradient id="lb-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a96a6" /><stop offset="1" stopColor="#4c5868" /></linearGradient>
    </defs>
    <rect width="480" height="220" fill="url(#lb-sky)" />
    <rect y="210" width="480" height="90" fill="url(#lb-grass)" />
    <ellipse cx="255" cy="264" rx="152" ry="14" fill="#000" opacity=".18" />
    <rect x="108" y="214" width="296" height="38" fill="#2a2119" opacity=".5" />
    {[[118, 110], [388, 111]].map(([x, y]) => <rect key={x} x={x - 4} y={y} width="8" height="104" fill="#7b6a54" />)}
    {[142, 168, 186].map((y) => <path key={y} d={`M126 ${y}H380`} stroke="#9aa7b8" strokeWidth="1.5" opacity=".55" />)}
    <rect x="290" y="250" width="66" height="16" rx="4" fill="#5d6673" />
    <rect x="295" y="253" width="56" height="7" rx="3" fill="#63b6e8" />
    <rect x="105" y="198" width="300" height="14" fill="#a98a5f" stroke="#7d6543" strokeWidth="2" />
    {Array.from({ length: 29 }, (_, i) => 110 + i * 10).map((x) => <path key={x} d={`M${x} 200V210`} stroke="#7d6543" strokeWidth="2.5" />)}
    {[114, 396].map((x) => <rect key={x} x={x - 5} y="212" width="10" height="49" fill="#7b6a54" />)}
    <polygon points="105,200 10,250 18,262 105,214" fill="#b09064" stroke="#7d6543" strokeWidth="2" />
    {[92, 76, 60, 44, 28].map((x) => { const y = 206 + ((105 - x) / 95) * 44; return <path key={x} d={`M${x} ${y + 2}l-4 -7`} stroke="#7d6543" strokeWidth="2.5" />; })}
    <GoatShape x={175} y={198} /><GoatShape x={245} y={198} /><GoatShape x={315} y={198} />
    <GoatShape x={60} y={224} s={0.85} />
    <g>
      <path d="M396 188V124" stroke="#6c7784" strokeWidth="4" />
      <path d="M440 188V144" stroke="#6c7784" strokeWidth="4" />
      {[[132, 420], [146, 440], [160, 440], [174, 440]].map(([y, x2]) => <path key={y} d={`M396 ${y}H${x2}`} stroke="#8b97a5" strokeWidth="2.5" />)}
      <path d="M402 140q10 -10 20 0t18 -4v34h-38Z" fill="#e2c15c" />
      <path d="M406 150v24M416 146v28M428 148v26" stroke="#c49a35" strokeWidth="1.5" />
    </g>
    <g>
      <path d="M150 102V108" stroke="#3a4450" strokeWidth="2" />
      <circle cx="150" cy="114" r="13" fill="#ffe680" opacity=".25" />
      <circle cx="150" cy="114" r="5" fill="#ffe680" />
    </g>
    <polygon points="75,112 240,48 445,112 425,124 240,66 95,124" fill="url(#lb-roof)" />
    <path d="M216 49L240 40L264 49" stroke="#16202b" strokeWidth="6" fill="none" strokeLinecap="round" />
    <path d="M202 43L240 26L278 43L270 51L240 37L210 51Z" fill="#56647a" />
    <path d="M220 44v6M260 44v6" stroke="#56647a" strokeWidth="4" />
    {[[228, 32], [252, 32]].map(([x, y]) => <path key={x} d={`M${x} ${y}v-11M${x} ${y - 11}l-4 5M${x} ${y - 11}l4 5`} stroke="#e8f6ff" strokeWidth="2.5" fill="none" strokeLinecap="round" />)}
  </svg>);
}

const SCENES = { cows: CowScene, poultry: PoultryScene, sheep: SheepScene, goats: GoatsScene };

export default function LivestockBarn({ val, set }) {
  const [act, setAct] = useState(null);
  const typeId = TYPES.some((t) => t.id === val.type) ? val.type : 'cows';
  const type = TYPES.find((t) => t.id === typeId);
  const found = val.found || [];
  const keysOf = (t) => t.spots.map((s) => `${t.id}:${s.id}`);
  const seen = (s) => found.includes(`${typeId}:${s.id}`);
  const doneCount = type.spots.filter(seen).length;
  const complete = doneCount === type.spots.length;
  const Scene = SCENES[typeId];
  const pick = (id) => { setAct(null); set({ ...val, type: id }); };
  const open = (p) => {
    setAct(p);
    const k = `${typeId}:${p.id}`;
    if (!found.includes(k)) set({ ...val, type: typeId, found: [...found, k] });
  };
  return (<div className="lb">
    <div className="lb-tabs" role="group" aria-label="اختر نوع المنشأة">
      {TYPES.map((t) => {
        const all = keysOf(t).every((k) => found.includes(k));
        return (<button type="button" key={t.id} className={t.id === typeId ? 'on' : ''} aria-pressed={t.id === typeId} onClick={() => pick(t.id)}>
          <b aria-hidden>{t.emoji}</b>{t.name}{all && <small>✓ مكتملة</small>}
        </button>);
      })}
    </div>
    <p className="muted">اختر نوع المنشأة ثم اضغط على النقاط المرقمة لتكتشف مكوناتها: <bdi>{doneCount}/{type.spots.length}</bdi></p>
    <div className="scene lb-scene">
      <Scene />
      {type.spots.map((p, i) => <button type="button" key={p.id} className={seen(p) ? 'seen' : ''} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={`اكتشف النقطة ${i + 1}: ${p.name}`} onClick={() => open(p)}>{seen(p) ? '✓' : i + 1}</button>)}
    </div>
    <div className="note-ok" role="status">{act ? <><strong>{act.name}:</strong> {act.info}</> : complete ? `أحسنت! اكتشفت مكونات ${type.name}. أجب الآن عن سؤال التحدي.` : 'اضغط على أي نقطة مرقمة داخل المنشأة.'}</div>
  </div>);
}
