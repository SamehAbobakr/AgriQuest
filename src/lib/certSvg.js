// One generator for the certificate artwork: used by the app (inline SVG) and by scripts/preview-cert.mjs.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function fmtHoursAr(min) {
  const h = Math.round((min / 60) * 10) / 10;
  if (!Number.isInteger(h)) return `${h.toLocaleString('ar-EG')} ساعة`;
  const n = h.toLocaleString('ar-EG');
  return h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتان' : h <= 10 ? `${n} ساعات` : `${n} ساعة`;
}
const AR = "'Amiri','Noto Naskh Arabic',serif"; const SANS = "'IBM Plex Sans Arabic','Inter',sans-serif"; const LAT = "'Inter','IBM Plex Sans Arabic',sans-serif";
function qrRects(qr, x, y, size) {
  const c = size / qr.size; let d = '';
  for (let r = 0; r < qr.size; r++) { let run = 0;
    for (let k = 0; k <= qr.size; k++) {
      if (k < qr.size && qr.get(r, k)) run++;
      else if (run) { d += `M${(x + (k - run) * c).toFixed(2)} ${(y + r * c).toFixed(2)}h${(run * c).toFixed(2)}v${c.toFixed(2)}h${(-run * c).toFixed(2)}z`; run = 0; }
    } }
  return `<path d="${d}" fill="#0b1f18"/>`;
}
export function certificateSvg({ name, path, issuedAt, minutes, code, url, qr }) {
  const date = new Date(issuedAt).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
  const nameSize = name.length <= 14 ? 112 : name.length <= 22 ? 92 : name.length <= 30 ? 72 : 56;
  const pathSize = path.length <= 24 ? 64 : path.length <= 36 ? 52 : 42;
  let guil = ''; for (let i = 0; i < 36; i++) guil += `<ellipse rx="520" ry="170" transform="rotate(${i * 5})"/>`;
  let star = ''; for (let i = 0; i < 48; i++) { const r = i % 2 ? 60 : 74; const a = (i * Math.PI) / 24; star += `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)} `; }
  const col = (x, label, value, ltr) => `<text x="${x}" y="866" font-size="21" fill="#a1aab8" font-family="${SANS}">${label}</text>
    <text x="${x}" y="910" font-size="30" font-weight="700" fill="#f8fafc" font-family="${ltr ? LAT : SANS}" ${ltr ? 'direction="ltr" letter-spacing="2"' : ''}>${esc(value)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1600 1130" width="1600" height="1130" text-anchor="middle">
<defs>
 <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a1c16"/><stop offset=".5" stop-color="#0f1117"/><stop offset="1" stop-color="#0a1c16"/></linearGradient>
 <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e3a1"/><stop offset=".35" stop-color="#d4a84a"/><stop offset=".65" stop-color="#8a6a24"/><stop offset="1" stop-color="#f0d27a"/></linearGradient>
 <linearGradient id="em" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6ee7b7"/><stop offset="1" stop-color="#10b981"/></linearGradient>
 <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d4a84a" stop-opacity="0"/><stop offset=".5" stop-color="#f0d27a"/><stop offset="1" stop-color="#d4a84a" stop-opacity="0"/></linearGradient>
 <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#10b981" stop-opacity=".22"/><stop offset="1" stop-color="#10b981" stop-opacity="0"/></radialGradient>
 <g id="corner"><path d="M72 170V72H170" fill="none" stroke="url(#gold)" stroke-width="5"/><path d="M96 170V96H170" fill="none" stroke="#10b981" stroke-opacity=".7" stroke-width="2"/>
  <circle cx="72" cy="72" r="9" fill="url(#gold)"/><circle cx="72" cy="72" r="4" fill="#0a1c16"/><path d="M118 118c18 0 30-12 30-30" fill="none" stroke="url(#gold)" stroke-width="2"/></g>
 <g id="leaf"><path d="M0 24V-2" stroke="#34d399" stroke-width="4" stroke-linecap="round"/><path d="M0 0C-20-2-30-14-30-28C-14-28-2-18 0 0Z" fill="url(#em)"/><path d="M0 8C18 6 28-6 28-20C12-20 2-10 0 8Z" fill="#34d399"/></g>
</defs>
<rect width="1600" height="1130" fill="url(#bg)"/>
<ellipse cx="800" cy="565" rx="760" ry="520" fill="url(#glow)"/>
<g transform="translate(800 565)" fill="none" stroke="#34d399" stroke-opacity=".07" stroke-width="1.2">${guil}<circle r="400"/><circle r="440"/></g>
<rect x="28" y="28" width="1544" height="1074" rx="18" fill="none" stroke="url(#gold)" stroke-width="6"/>
<rect x="46" y="46" width="1508" height="1038" rx="12" fill="none" stroke="#10b981" stroke-opacity=".55" stroke-width="1.6"/>
<rect x="58" y="58" width="1484" height="1014" rx="8" fill="none" stroke="url(#gold)" stroke-opacity=".6" stroke-width="1"/>
<use xlink:href="#corner"/><use xlink:href="#corner" transform="translate(1600 0) scale(-1 1)"/><use xlink:href="#corner" transform="translate(0 1130) scale(1 -1)"/><use xlink:href="#corner" transform="translate(1600 1130) scale(-1 -1)"/>
<circle cx="800" cy="138" r="46" fill="#0a1c16" stroke="url(#gold)" stroke-width="3"/><use xlink:href="#leaf" transform="translate(800 140) scale(1.15)"/>
<text x="800" y="228" font-size="36" font-weight="700" fill="url(#em)" letter-spacing="7" font-family="${LAT}" direction="ltr">AgriQuest</text>
<text x="800" y="262" font-size="20" fill="#a1aab8" font-family="${SANS}" direction="rtl">منصة التعلّم التفاعلي للزراعة والهندسة الزراعية</text>
<g direction="rtl">
<text x="800" y="352" font-size="84" font-weight="700" fill="url(#gold)" font-family="${AR}">شهادة إتمام مسار تعليمي</text>
<text x="800" y="414" font-size="20" fill="#a1aab8" letter-spacing="10" font-family="${LAT}" direction="ltr">CERTIFICATE OF COMPLETION</text>
<rect x="520" y="440" width="220" height="2" fill="url(#fade)"/><rect x="860" y="440" width="220" height="2" fill="url(#fade)"/><path d="M800 430l10 11-10 11-10-11z" fill="url(#gold)"/>
<text x="800" y="500" font-size="30" fill="#a1aab8" font-family="${SANS}">تشهد منصة <tspan font-family="${LAT}" font-weight="600" fill="#34d399">AgriQuest</tspan> بأن</text>
<text x="800" y="602" font-size="${nameSize}" font-weight="700" fill="#f8fafc" font-family="${AR}">${esc(name)}</text>
<rect x="380" y="650" width="840" height="2.5" fill="url(#fade)"/>
<text x="800" y="706" font-size="30" fill="#a1aab8" font-family="${SANS}">قد أتمّ بنجاح جميع غرف المسار التعليمي</text>
<rect x="290" y="730" width="1020" height="84" rx="42" fill="#10b981" fill-opacity=".09" stroke="#34d399" stroke-opacity=".45" stroke-width="1.5"/>
<text x="800" y="${pathSize > 50 ? 788 : 782}" font-size="${pathSize}" font-weight="700" fill="url(#em)" font-family="${AR}">${esc(path)}</text>
<path d="M590 836v104M1010 836v104" stroke="#d4a84a" stroke-opacity=".35"/>
${col(1210, 'تاريخ الإتمام', date)}${col(800, 'مدة التعلّم المقدّرة', fmtHoursAr(minutes))}${col(400, 'رقم الشهادة', code, true)}
<text x="800" y="938" font-size="16" fill="#7f8896" font-family="${SANS}">تقدير وضعه المشرفون وليس وقتًا مقاسًا</text>
</g>
<rect x="104" y="934" width="132" height="132" rx="14" fill="#f8fafc"/>${qrRects(qr, 115, 945, 110)}
<g direction="rtl"><text x="800" y="1022" font-size="20" fill="#a1aab8" font-family="${SANS}">للتحقق من صحة الشهادة امسح الرمز أو افتح الرابط</text></g>
<text x="800" y="1056" font-size="20" fill="#34d399" font-family="${LAT}" direction="ltr">${esc(url)}</text>
<g transform="translate(1388 985)"><polygon points="${star}" fill="url(#gold)"/><circle r="52" fill="#0a1c16" stroke="#0a1c16" stroke-opacity=".4" stroke-width="2"/><circle r="47" fill="none" stroke="url(#gold)" stroke-width="2"/>
 <use xlink:href="#leaf" transform="translate(0 -8) scale(.62)"/><text y="28" font-size="22" font-weight="700" fill="#f0d27a" font-family="${AR}" direction="rtl">موثّقة</text></g>
<g direction="rtl"><rect x="1060" y="1022" width="180" height="1.5" fill="#d4a84a" fill-opacity=".7"/><text x="1150" y="1050" font-size="19" fill="#a1aab8" font-family="${SANS}">إدارة المنصة</text></g>
</svg>`;
}
