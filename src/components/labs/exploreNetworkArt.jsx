export default function DeviceArt({ kind, label, className = '' }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true', focusable: 'false' };
  const cls = `en-art ${className}`.trim();
  if (kind === 'router') {
    return (
      <svg viewBox="0 0 120 84" className={cls} {...a11y}>
        <path d="M34 42 L24 15" fill="none" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M86 42 L96 15" fill="none" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="22" cy="11" r="4.2" fill="#10B981" stroke="#1E293B" strokeWidth="2" />
        <circle cx="98" cy="11" r="4.2" fill="#10B981" stroke="#1E293B" strokeWidth="2" />
        <rect x="14" y="38" width="92" height="32" rx="9" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
        <circle cx="31" cy="54" r="3.2" fill="#10B981" />
        <circle cx="44" cy="54" r="3.2" fill="#10B981" />
        <circle cx="57" cy="54" r="3.2" fill="#CBD5E1" />
        <path d="M72 54 h20" fill="none" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'switch') {
    return (
      <svg viewBox="0 0 120 84" className={cls} {...a11y}>
        <rect x="10" y="24" width="100" height="38" rx="8" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
        <rect x="18" y="32" width="84" height="10" rx="3" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect key={i} x={22 + i * 10} y="48" width="7" height="7" rx="1.4" fill={i < 3 ? '#10B981' : '#CBD5E1'} />
        ))}
        <circle cx="103" cy="35" r="2.6" fill="#10B981" />
      </svg>
    );
  }
  if (kind === 'printer') {
    return (
      <svg viewBox="0 0 120 84" className={cls} {...a11y}>
        <rect x="30" y="9" width="60" height="24" rx="3" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
        <rect x="38" y="16" width="44" height="2.5" rx="1.2" fill="#CBD5E1" />
        <rect x="16" y="30" width="88" height="32" rx="8" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
        <rect x="26" y="38" width="68" height="13" rx="3" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
        <circle cx="93" cy="37" r="2.7" fill="#10B981" />
        <rect x="36" y="57" width="48" height="21" rx="3" fill="#F1F5F9" stroke="#1E293B" strokeWidth="2.5" />
        <rect x="44" y="64" width="32" height="2.5" rx="1.2" fill="#CBD5E1" />
        <rect x="44" y="69" width="22" height="2.5" rx="1.2" fill="#CBD5E1" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 84" className={cls} {...a11y}>
      <rect x="8" y="10" width="78" height="50" rx="7" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
      <rect x="15" y="17" width="64" height="36" rx="3" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
      <rect x="21" y="22" width="22" height="4" rx="2" fill="#10B981" />
      <path d="M37 60 h24 l4 10 H33 z" fill="#CBD5E1" stroke="#1E293B" strokeWidth="2" strokeLinejoin="round" />
      <rect x="30" y="70" width="38" height="4" rx="2" fill="#1E293B" />
      <rect x="94" y="24" width="18" height="48" rx="4" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
      <circle cx="103" cy="33" r="2.5" fill="#10B981" />
      <rect x="98" y="41" width="10" height="2.5" rx="1.2" fill="#CBD5E1" />
      <rect x="98" y="48" width="10" height="2.5" rx="1.2" fill="#CBD5E1" />
      <rect x="98" y="55" width="10" height="2.5" rx="1.2" fill="#CBD5E1" />
    </svg>
  );
}
