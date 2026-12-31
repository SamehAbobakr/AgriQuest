// Simple line-art icons for engineering drawing tools (currentColor).
export default function ToolIcon({ id, size = 28, className = '' }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 48 48',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2.2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: `ed-toolart${className ? ` ${className}` : ''}`,
    'aria-hidden': 'true',
    focusable: 'false',
  };
  if (id === 'ruler') {
    return (
      <svg {...common}>
        <rect x="5" y="16" width="38" height="16" rx="2.5" />
        <path d="M11 16v6M17 16v4M23 16v6M29 16v4M35 16v6M41 16v4" />
      </svg>
    );
  }
  if (id === 'set_square') {
    return (
      <svg {...common}>
        <path d="M8 40V9l31 31H8Z" />
        <path d="M15 34V22l11 12H15Z" />
      </svg>
    );
  }
  if (id === 'compass') {
    return (
      <svg {...common}>
        <circle cx="24" cy="8" r="3.2" />
        <path d="M22.2 11 12.5 42M25.8 11l6.5 21" />
        <path d="M16.5 26h12" />
        <path d="m32.3 31 3.2 11-5-3.4z" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === 'protractor') {
    return (
      <svg {...common}>
        <path d="M5 34a19 19 0 0 1 38 0H5Z" />
        <path d="M11 34a13 13 0 0 1 26 0" />
        <path d="M24 15v5M17 17.5l2.5 4.3M31 17.5l-2.5 4.3M10.5 26.5l4.5 2M37.5 26.5l-4.5 2" />
        <path d="M5 40h38" />
        <circle cx="24" cy="34" r="1.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  // drawing_board
  return (
    <svg {...common}>
      <rect x="6" y="6" width="36" height="37" rx="3" />
      <rect x="18" y="2.8" width="12" height="6" rx="1.6" fill="currentColor" stroke="none" />
      <path d="M12 20h24M12 26h24M12 32h16" />
    </svg>
  );
}
