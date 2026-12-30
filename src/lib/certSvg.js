// One generator for the certificate artwork. Used by: the verify page (full certificate), the path page (preview card),
// scripts/preview-cert.mjs and the Open Graph image. Light paper + dark diagonal band (same look as the reference path page).
import brandLogo from '../assets/logo.png?inline';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export function fmtHoursAr(min) {
  const h = Math.round((min / 60) * 10) / 10;
  if (!Number.isInteger(h)) return `${h.toLocaleString('ar-EG')} ساعة`;
  const n = h.toLocaleString('ar-EG');
  return h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتان' : h <= 10 ? `${n} ساعات` : `${n} ساعة`;
}
const AR = "'Amiri','Noto Naskh Arabic',serif"; const SANS = "'IBM Plex Sans Arabic','Ubuntu',sans-serif"; const LAT = "'Ubuntu','Inter','IBM Plex Sans Arabic',sans-serif";
const AR_ = 'direction="rtl" text-anchor="start"'; // right-aligned Arabic: in rtl, "start" is the right edge (explicit so it never depends on the page direction)
const INK = '#10200a'; const MUTED = '#5b6573'; const GREEN = '#14532d';

function qrRects(qr, x, y, size) {
  const c = size / qr.size; let d = '';
  for (let r = 0; r < qr.size; r++) { let run = 0;
    for (let k = 0; k <= qr.size; k++) {
      if (k < qr.size && qr.get(r, k)) run++;
      else if (run) { d += `M${(x + (k - run) * c).toFixed(2)} ${(y + r * c).toFixed(2)}h${(run * c).toFixed(2)}v${c.toFixed(2)}h${(-run * c).toFixed(2)}z`; run = 0; }
    } }
  return `<path d="${d}" fill="#0b1f18"/>`;
}
// grey stand-in for the QR code in the preview card
function qrPlaceholder(x, y, size) {
  const u = size / 9; const f = (cx, cy) => `<rect x="${x + cx * u}" y="${y + cy * u}" width="${3 * u}" height="${3 * u}" fill="none" stroke="#9aa39a" stroke-width="${u * 0.5}"/><rect x="${x + (cx + 1) * u}" y="${y + (cy + 1) * u}" width="${u}" height="${u}" fill="#9aa39a"/>`;
  let dots = ''; [[4, 1], [5, 3], [4, 4], [6, 5], [3, 6], [5, 7], [7, 7], [4, 8], [8, 4]].forEach(([a, b]) => { dots += `<rect x="${x + a * u}" y="${y + b * u}" width="${u * 0.8}" height="${u * 0.8}" fill="#9aa39a"/>`; });
  return f(0, 0) + f(6, 0) + f(0, 6) + dots;
}
const SIG1 = 'M0 34c12-30 22-36 28-18s10 14 20-8c4 16 18 16 30-6m-6 18c24-2 44-6 70-14';
const SIG2 = 'M0 30c8-24 14-30 20-14 6-20 14-20 20 0s14 6 22-8c6 14 18 10 28-10m-8 24c22 2 40-2 62-10';
// kind: 'full' = the real certificate; 'preview' = card on the path page (placeholders instead of data)
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? esc(String(u).trim()) : '');
export function certificateSvg({ name = '', path = '', issuedAt, minutes = 0, code = '', url = '', qr, specialty = '', sample = false, preview = false, done = true, ids = preview ? 'p' : 'f', settings = {} } = {}) {
  const st = settings || {}; const logo = safeUrl(st.logo_url); const seal = safeUrl(st.seal_url); const sig1 = safeUrl(st.sig1_url); const sig2 = safeUrl(st.sig2_url);
  const who = clip(name, 56); const pth = clip(path, 64); const hasName = !!who; const id = (s) => `${ids}-${s}`;
  const date = issuedAt ? new Date(issuedAt).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  // Amiri has no Latin glyphs, so Latin-only text uses the UI font; size is picked from the text width (~800px available)
  const isLat = (t) => !/[\u0600-\u06FF]/.test(t); const fit = (t, max, min) => Math.round(Math.max(min, Math.min(max, 800 / (Math.max(t.length, 1) * (isLat(t) ? 0.6 : 0.34)))));
  const nameFont = isLat(who) ? LAT : AR; const pathFont = isLat(pth) ? LAT : AR;
  const nameSize = fit(who, isLat(who) ? 92 : 104, 40); const pathSize = fit(pth, 70, 34);
  let guil = ''; for (let i = 0; i < 30; i++) guil += `<ellipse rx="470" ry="150" transform="rotate(${i * 6})"/>`;
  let star = ''; for (let i = 0; i < 48; i++) { const r = i % 2 ? 60 : 74; const a = (i * Math.PI) / 24; star += `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)} `; }
  const col = (x, label, value, ltr) => `<text x="${x}" y="824" font-size="22" fill="${MUTED}" font-family="${SANS}" ${AR_}>${label}</text>
    <text x="${x}" y="866" font-size="${ltr ? 28 : 33}" font-weight="700" fill="${INK}" font-family="${ltr ? LAT : SANS}" ${ltr ? 'direction="ltr" text-anchor="end" letter-spacing="1.5"' : AR_}>${esc(value)}</text>`;
  const bars = (x, y, w1, w2) => `<g fill="#cfd6c8"><rect x="${x - w1}" y="${y}" width="${w1}" height="16" rx="8"/><rect x="${x - w2}" y="${y + 30}" width="${w2}" height="16" rx="8"/></g>`;

  const light = [];
  // title tag + english subtitle
  light.push(`<rect x="1170" y="92" width="330" height="68" rx="10" fill="#a3ea2a"/><text x="1335" y="140" font-size="38" font-weight="700" fill="${INK}" font-family="${SANS}" text-anchor="middle">شهادة إتمام</text>`);
  light.push(`<text x="1500" y="208" font-size="21" fill="${MUTED}" letter-spacing="6" font-family="${LAT}" direction="ltr" text-anchor="end">CERTIFICATE OF COMPLETION</text>`);
  if (!preview) light.push(`<text x="1500" y="318" font-size="34" fill="${MUTED}" font-family="${SANS}" ${AR_}>تشهد منصة <tspan font-family="${LAT}" font-weight="700" fill="${GREEN}">QestoLabX</tspan> بأن</text>`);
  // learner
  light.push(`<text x="1500" y="${preview ? 400 : 452}" font-size="${preview ? Math.min(nameSize, 96) : nameSize}" font-weight="700" fill="${hasName ? INK : '#2b3340'}" font-family="${hasName ? nameFont : AR}" ${AR_}>${hasName ? esc(who) : 'اسمك هنا'}</text>`);
  light.push(`<line x1="${preview ? 640 : 700}" y1="${preview ? 436 : 520}" x2="1500" y2="${preview ? 436 : 520}" stroke="#91c92d" stroke-width="3" stroke-linecap="round"/>`);
  // path
  if (!preview) {
    light.push(`<rect x="1170" y="570" width="330" height="58" rx="18" fill="#d6edb6"/><text x="1470" y="610" font-size="29" font-weight="700" fill="${GREEN}" font-family="${SANS}" ${AR_}>اسم المسار</text>`);
    light.push(`<text x="1500" y="687" font-size="${pathSize}" font-weight="700" fill="${GREEN}" font-family="${pathFont}" ${AR_}>${esc(pth)}</text>`);
    if (specialty) {
      light.push(`<rect x="1170" y="704" width="330" height="48" rx="16" fill="#d6edb6"/><text x="1470" y="738" font-size="26" font-weight="700" fill="${GREEN}" font-family="${SANS}" ${AR_}>اسم التخصص</text>`);
      light.push(`<text x="1500" y="803" font-size="${fit(specialty, 48, 28)}" font-weight="700" fill="${GREEN}" font-family="${AR}" ${AR_}>${esc(clip(specialty, 64))}</text>`);
    }
  } else {
    light.push(hasName && pth ? `<text x="1500" y="500" font-size="${Math.min(pathSize, 48)}" font-weight="700" fill="${GREEN}" font-family="${AR}" ${AR_}>${esc(pth)}</text>` : bars(1500, 470, 640, 380));
    if (specialty) light.push(`<text x="1500" y="565" font-size="32" fill="${GREEN}" font-family="${AR}" ${AR_}>${esc(clip(specialty, 64))}</text>`);
  }
  // facts
  if (!preview && !sample) {
    light.push(col(1500, 'تاريخ الإتمام', date), col(1215, 'مدة التعلم المقدرة', fmtHoursAr(minutes)), col(960, 'رقم الشهادة', code, true));
    light.push(`<path d="M1240 815v60M985 815v60" stroke="#c7cfbe" stroke-width="2"/>`);
    light.push(`<text x="1500" y="905" font-size="17" fill="#7b8491" font-family="${SANS}" ${AR_}>* مدة التعلم تقدير وضعه المشرفون وليس وقتا مقاسا.</text>`);
  }
  // signatures
  const sy = preview ? 884 : 972; const sg = (cx, d, label, img) => `${img ? `<image href="${img}" xlink:href="${img}" x="${cx - 110}" y="${sy - 96}" width="220" height="90" preserveAspectRatio="xMidYMid meet" opacity="${done ? 1 : 0.55}"/>` : `<g transform="translate(${cx - 78} ${sy - 62})" fill="none" stroke="#374151" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="${done ? 1 : 0.55}"><path d="${d}"/></g>`}
    <line x1="${cx - 150}" y1="${sy}" x2="${cx + 150}" y2="${sy}" stroke="#9aa391" stroke-width="2"/><text x="${cx}" y="${sy + 36}" font-size="23" fill="${MUTED}" font-family="${SANS}" text-anchor="middle">${label}</text>`;
  light.push(sg(1350, SIG1, esc(clip(st.sig1_label, 40) || 'مؤسس المنصة'), sig1), sg(1010, SIG2, esc(clip(st.sig2_label, 40) || 'الإدارة الأكاديمية'), sig2));
  if (!preview && !sample) {
    light.push(`<text x="1500" y="1046" font-size="19" fill="${MUTED}" font-family="${SANS}" ${AR_}>للتحقق من صحة الشهادة امسح الرمز أو افتح الرابط:</text>`);
    light.push(`<text x="1500" y="1076" font-size="20" font-weight="700" fill="${GREEN}" font-family="${LAT}" direction="ltr" text-anchor="end">${esc(url)}</text>`);
  }

  const qrBox = `<rect x="150" y="${preview ? 836 : 826}" width="200" height="200" rx="16" fill="#f8fafc"/>${qr && !preview ? qrRects(qr, 168, 844, 164) : qrPlaceholder(172, preview ? 858 : 848, 156)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1600 1130" width="1600" height="1130" text-anchor="middle">
<defs>
 <linearGradient id="${id('dk')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14532d"/><stop offset="1" stop-color="#0a1f13"/></linearGradient>
 <linearGradient id="${id('gold')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e3a1"/><stop offset=".4" stop-color="#d4a84a"/><stop offset=".7" stop-color="#8a6a24"/><stop offset="1" stop-color="#f0d27a"/></linearGradient>
 <linearGradient id="${id('em')}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a3ea2a"/><stop offset="1" stop-color="#34d399"/></linearGradient>
 <clipPath id="${id('clip')}"><polygon points="0,0 640,0 420,1130 0,1130"/></clipPath>
 <g id="${id('leaf')}"><path d="M0 24V-2" stroke="#a3ea2a" stroke-width="4" stroke-linecap="round"/><path d="M0 0C-20-2-30-14-30-28C-14-28-2-18 0 0Z" fill="#34d399"/><path d="M0 8C18 6 28-6 28-20C12-20 2-10 0 8Z" fill="#a3ea2a"/></g>
</defs>
<rect width="1600" height="1130" fill="#f4f7ee"/>
<g clip-path="url(#${id('clip')})"><rect width="1600" height="1130" fill="url(#${id('dk')})"/>
 <g transform="translate(250 600)" fill="none" stroke="#a3ea2a" stroke-opacity=".09" stroke-width="1.4">${guil}<circle r="330"/><circle r="380"/></g></g>
<polygon points="640,0 660,0 440,1130 420,1130" fill="#a3ea2a"/>
<polygon points="684,0 688,0 468,1130 464,1130" fill="url(#${id('gold')})" opacity=".75"/>
<rect x="22" y="22" width="1556" height="1086" rx="16" fill="none" stroke="url(#${id('gold')})" stroke-width="5"/>
<rect x="38" y="38" width="1524" height="1054" rx="10" fill="none" stroke="#14532d" stroke-opacity=".35" stroke-width="1.5"/>
<circle cx="250" cy="222" r="78" fill="#ffffff" stroke="url(#${id('gold')})" stroke-width="4"/>${logo ? `<clipPath id="${id('lg')}"><circle cx="250" cy="222" r="72"/></clipPath><image href="${logo}" xlink:href="${logo}" x="178" y="150" width="144" height="144" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id('lg')})"/>` : `<image href="${brandLogo}" xlink:href="${brandLogo}" x="190" y="162" width="120" height="120"/>`}
<text x="250" y="378" font-size="46" font-weight="700" fill="url(#${id('em')})" letter-spacing="6" font-family="${LAT}" direction="ltr">QestoLabX</text>
<text x="250" y="428" font-size="23" fill="#d6e2cd" font-family="${SANS}">منصة التعلم التفاعلي</text><text x="250" y="462" font-size="23" fill="#d6e2cd" font-family="${SANS}">للزراعة والهندسة الزراعية</text>
${seal ? `<image href="${seal}" xlink:href="${seal}" x="130" y="520" width="240" height="240" preserveAspectRatio="xMidYMid meet" opacity="${preview && !done ? 0.5 : 1}"/>` : `<g transform="translate(250 640)" opacity="${preview && !done ? 0.5 : 1}"><polygon points="${star}" fill="url(#${id('gold')})" transform="scale(1.35)"/><circle r="86" fill="#0a1f13"/><circle r="78" fill="none" stroke="url(#${id('gold')})" stroke-width="3"/>
 <use xlink:href="#${id('leaf')}" transform="translate(0 -12) scale(1)"/><text y="48" font-size="34" font-weight="700" fill="#f0d27a" font-family="${AR}" direction="rtl">موثقة</text></g>`}
${qrBox}
${sample ? `<text x="250" y="1074" font-size="20" fill="#d6e2cd" font-family="${SANS}">نموذج تجريبي</text>` : preview ? '' : `<text x="250" y="1074" font-size="20" fill="#d6e2cd" font-family="${SANS}">امسح للتحقق</text>`}
${light.join('\n')}
</svg>`;
}
