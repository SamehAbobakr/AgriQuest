// لعبة «الشمس تتحول إلى طاقة»: اختر وقت السطوع ← شغّل المفتاح ← تابع المياه حتى المحاصيل
const PIPE = 'M196 232H222V262H30';
export default function SolarPump({ val, set }) {
  const hour = val.hour ?? 6; const on = !!val.pump;
  const k = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI)); // 0 عند الشروق، 1 وقت الظهر
  const power = Math.round(k * 100); const ready = power >= 80;
  const sx = 30 + ((hour - 6) / 12) * 340; const sy = 120 - k * 90;
  const step = on ? 3 : ready ? 2 : 1;
  return (<div className={`solar${on ? ' on' : ''}`}>
    <ol className="solar-steps">{['حرّك الشمس', 'شغّل المفتاح', 'اروِ المزرعة'].map((t, i) => <li key={t} className={step > i + 1 || on ? 'ok' : step === i + 1 ? 'now' : ''}>{t}</li>)}</ol>
    <svg viewBox="0 0 400 300" role="img" aria-label="مزرعة بها ألواح شمسية وبئر وطلمبة وخط ري">
      <defs>
        <linearGradient id="sp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3f86c9" /><stop offset="1" stopColor="#d7ecf7" /></linearGradient>
        <linearGradient id="sp-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b08154" /><stop offset="1" stopColor="#6e4a2c" /></linearGradient>
        <linearGradient id="sp-cell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2f5c9e" /><stop offset=".5" stopColor="#0e2147" /><stop offset="1" stopColor="#1d3c74" /></linearGradient>
        <linearGradient id="sp-metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#4b545f" /><stop offset=".45" stopColor="#c3cbd4" /><stop offset="1" stopColor="#59636e" /></linearGradient>
        <radialGradient id="sp-glow"><stop offset="0" stopColor="#fffbe0" /><stop offset=".3" stopColor="#ffd34d" /><stop offset="1" stopColor="#ffd34d" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="400" height="180" fill="url(#sp-sky)" />
      <rect width="400" height="180" fill="#1a1a3d" opacity={(1 - k) * 0.55} />
      <circle cx={sx} cy={sy} r="34" fill="url(#sp-glow)" />
      <path d="M0 150Q70 120 150 145T300 138T400 148V180H0Z" fill="#8fa47c" />
      <path d="M0 165Q100 148 220 166T400 160V180H0Z" fill="#6f8a55" />
      <rect y="175" width="400" height="125" fill="url(#sp-soil)" />
      {[258, 272, 288].map((y) => <path key={y} d={`M0 ${y}Q200 ${y - 6} 400 ${y}`} stroke="#5a3b22" strokeWidth="2" fill="none" opacity=".6" />)}
      {/* الألواح */}
      <ellipse cx="322" cy="236" rx="70" ry="9" fill="#000" opacity=".25" />
      {[272, 362].map((x) => <rect key={x} x={x} y="180" width="7" height="55" fill="url(#sp-metal)" />)}
      <path d="M262 135H392L374 205H244Z" fill="#cfd6de" />
      {[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => { const x = 263 + c * 31.5 - r * 5.8; const y = 138 + r * 22; return <path key={`${c}${r}`} d={`M${x} ${y}h29l-5.3 20h-29z`} fill="url(#sp-cell)" />; }))}
      <path d="M270 138H300L268 202H252Z" fill="#fff" opacity={k * 0.22} />
      {/* الكابل */}
      <path d="M250 205Q235 245 196 222" stroke="#161a20" strokeWidth="3" fill="none" />
      <path className="power" d="M250 205Q235 245 196 222" stroke="#ffe066" strokeWidth="2" fill="none" />
      {/* البئر */}
      <ellipse cx="128" cy="238" rx="36" ry="10" fill="#000" opacity=".25" />
      <path d="M96 205V232Q128 248 160 232V205Z" fill="#9a948a" />
      <path d="M96 214Q128 230 160 214M96 224Q128 240 160 224M110 210v10M140 212v10M125 225v11" stroke="#6d675e" fill="none" />
      <ellipse cx="128" cy="205" rx="32" ry="10" fill="#b9b3a8" /><ellipse cx="128" cy="205" rx="23" ry="6" fill="#13384f" />
      <path d="M128 205V188H180V215" stroke="url(#sp-metal)" strokeWidth="7" fill="none" />
      {/* الطلمبة */}
      <g className="pump"><rect x="162" y="214" width="36" height="24" rx="10" fill="#1f6f8b" />
        <path d="M170 215v22M176 214v24M182 214v24" stroke="#12485c" strokeWidth="2" /><circle cx="191" cy="226" r="9" fill="url(#sp-metal)" /></g>
      <rect x="158" y="237" width="46" height="6" fill="#59636e" /><circle className="lamp" cx="167" cy="209" r="4" />
      <path d={PIPE} stroke="url(#sp-metal)" strokeWidth="9" fill="none" strokeLinejoin="round" />
      <path className="water" pathLength="100" d={PIPE} stroke="#46b4ff" strokeWidth="4" fill="none" />
      {/* المحاصيل */}
      {[42, 76, 110, 144, 178].map((x, i) => (<g key={x}>
        <ellipse className="soil" cx={x} cy="284" rx="16" ry="5" />
        <path className="drop" d={`M${x} 267v13`} stroke="#8fd3ff" strokeWidth="2.5" />
        <g className="plant" style={{ transformOrigin: `${x}px 284px`, transitionDelay: `${1.2 + i * 0.15}s` }}>
          <path d={`M${x} 284v-20`} stroke="#3c6e2a" strokeWidth="2.5" />
          <path d={`M${x} 277q-15 0-16-11q13-2 16 11q2-14 16-12q-2 12-16 12M${x} 268q-11-1-11-11q10 0 11 11q1-13 12-13q0 12-12 13`} fill="#4f9a34" />
          <circle cx={x + 5} cy="271" r="3" fill="#d9422f" />
        </g>
      </g>))}
    </svg>
    <label className="solar-ctl">وقت اليوم: <bdi>{hour > 12 ? hour - 12 : hour} {hour < 12 ? 'ص' : 'م'}</bdi>
      <input type="range" dir="ltr" min="6" max="18" value={hour} disabled={on} onChange={(e) => set({ ...val, hour: Number(e.target.value) })} /></label>
    <div className="solar-ctl">قدرة الألواح: <bdi>{power}%</bdi><meter min="0" max="100" low="50" high="79" optimum="100" value={power} /></div>
    <button type="button" className="btn" disabled={!ready || on} onClick={() => set({ ...val, pump: true })}>{on ? 'الطلمبة تعمل' : 'شغّل الطلمبة'}</button>
    <p className="note-ok" role="status">{on ? 'أحسنت! الكهرباء وصلت للطلمبة، والمياه في طريقها من البئر إلى المحاصيل.' : ready ? 'القدرة كافية الآن، شغّل الطلمبة.' : 'القدرة ضعيفة. حرّك الشمس إلى وقت أقوى سطوعا.'}</p>
  </div>);
}
