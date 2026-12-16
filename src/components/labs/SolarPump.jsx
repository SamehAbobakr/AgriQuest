// مشهد «الشمس تتحول إلى طاقة»: الضغط على الألواح يشغل الطلمبة فتصل المياه للمزرعة
export default function SolarPump({ on, onStart }) {
  const key = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onStart(); } };
  return (<div className={`solar${on ? ' on' : ''}`}>
    <svg viewBox="0 0 360 220" role="group" aria-label="مزرعة بها ألواح شمسية وطلمبة مياه">
      <rect width="360" height="150" fill="#bfe3f5" /><rect y="150" width="360" height="70" fill="#b98a58" />
      <circle className="sun" cx="318" cy="36" r="20" fill="#ffc83d" />
      <g className="panels" role="button" tabIndex={0} aria-pressed={on} aria-label="الألواح الشمسية: اضغط لتشغيل الطلمبة" onClick={onStart} onKeyDown={key}>
        <rect className="hit" x="218" y="62" width="128" height="92" rx="8" fill="transparent" />
        <path d="M246 120v34M318 120v34" stroke="#56616f" strokeWidth="5" />
        <path d="M238 72h100l-14 54H224z" fill="#1d3f7a" stroke="#dfe8f5" strokeWidth="3" />
        <path d="M271 72l-14 54M304 72l-13 54M231 99h100" stroke="#dfe8f5" strokeWidth="1.5" />
      </g>
      <path d="M228 140H190" stroke="#2b3240" strokeWidth="3" fill="none" />
      <path className="power" d="M228 140H190" stroke="#ffd84d" strokeWidth="3" fill="none" />
      <rect x="160" y="150" width="28" height="52" fill="#3d7fb5" />
      <rect x="156" y="124" width="36" height="30" rx="7" fill="#56616f" /><circle className="lamp" cx="174" cy="139" r="6" />
      <path d="M156 136H128V166H14" stroke="#77808d" strokeWidth="9" fill="none" />
      <path className="water" d="M156 136H128V166H14" stroke="#2f9be8" strokeWidth="5" fill="none" />
      {[22, 52, 82, 112].map((x) => (<g key={x}>
        <ellipse className="soil" cx={x} cy="194" rx="13" ry="5" />
        <path className="drop" d={`M${x} 171v14`} stroke="#2f9be8" strokeWidth="3" />
        <path className="plant" d={`M${x} 193v-12q-11 1-11-9q11 0 11 9q0-11 11-11q0 11-11 11`} />
      </g>))}
    </svg>
    <p className="note-ok" role="status">{on ? 'الطلمبة اشتغلت، والمياه وصلت إلى المزرعة.' : 'اضغط على الألواح الشمسية لتشغيل الطلمبة.'}</p>
  </div>);
}
