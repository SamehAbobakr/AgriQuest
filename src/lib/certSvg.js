import reference from '../assets/certificate-reference.webp?inline';
import watermark from '../assets/logo-watermark.webp?inline';

export function fmtHoursAr(min) {
  const h = Math.round((min / 60) * 10) / 10;
  if (!Number.isInteger(h)) return `${h.toLocaleString('ar-EG')} ساعة`;
  const n = h.toLocaleString('ar-EG');
  return h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتان' : h <= 10 ? `${n} ساعات` : `${n} ساعة`;
}

const escapeXml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[c]));
const safeImage = (value) => /^https?:\/\//i.test(String(value || '').trim())
  ? escapeXml(String(value).trim()) : '';

export function trainingLevel(path) {
  const text = String(path || '').trim();
  const match = text.match(/(?:^|[\s—–-])(?:level\s*|المستوى\s*)?([0-9٠-٩۰-۹]+)\s*$/i);
  if (!match) return text;
  const number = match[1].replace(/[٠-٩۰-۹]/g, (digit) => {
    const n = digit.charCodeAt(0);
    return String(n >= 0x6f0 ? n - 0x6f0 : n - 0x660);
  });
  return `Level ${number}`;
}

// All views use the same reference artwork and the same positions.
export function certificateSvg({ name = '', path = '', specialty = '', preview = false, done = true, settings = {} } = {}) {
  const st = settings || {};
  const lockedPreview = preview && !done;
  const title = lockedPreview ? 'اسمك هنا' : String(name || (preview ? 'اسم المتعلم' : '')).trim();
  const level = trainingLevel(path);
  const text = (value, y, maxSize, minSize = 32) => {
    const clean = String(value || '').trim().slice(0, 64);
    if (!clean) return '';
    const latin = !/[\u0600-\u06ff]/.test(clean);
    const size = Math.round(Math.max(minSize, Math.min(maxSize, 820 / (Math.max(clean.length, 1) * (latin ? 0.6 : 0.48)))));
    return `<text x="1455" y="${y}" text-anchor="${latin ? 'end' : 'start'}" direction="${latin ? 'ltr' : 'rtl'}" font-family="'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif" font-weight="700" font-size="${size}" fill="#073b20">${escapeXml(clean)}</text>`;
  };
  const artwork = `<image href="${reference}" x="0" y="0" width="1536" height="1024"/>`;
  // Faint brand mark centered on the certificate body, drawn before the text so it always stays behind it.
  const watermarkLayer = `<image href="${watermark}" x="850" y="315" width="440" height="440" opacity=".075"/>`;
  // Reuse a blank area of the reference paper when a signature is customized.
  const paper = (x, y, w, h) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="700 330 200 120" preserveAspectRatio="none" overflow="hidden">${artwork}</svg>`;
  const signature = (index, x, width) => {
    const image = safeImage(st[`sig${index}_url`]);
    const label = String(st[`sig${index}_label`] || '').trim();
    let result = '';
    if (image) {
      result += paper(x, 811, width, 96);
      result += `<image href="${image}" x="${x + 20}" y="815" width="${width - 40}" height="90" preserveAspectRatio="xMidYMid meet"/>`;
    }
    if (label) {
      result += paper(x, 919, width, 48);
      result += `<text x="${x + width / 2}" y="951" text-anchor="middle" font-family="'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif" font-size="26" fill="#173b2c">${escapeXml(label.slice(0, 40))}</text>`;
    }
    return result;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1536 1024" width="1536" height="1024" role="img">
    ${artwork}
    ${watermarkLayer}
    ${text(title, 425, 106, 40)}
    ${lockedPreview
      ? '<g fill="#b8c1bd"><rect x="1135" y="565" width="320" height="20" rx="10"/><rect x="1295" y="605" width="160" height="16" rx="8"/></g>'
      : text(specialty, 610, 64, 30) + text(level, 765, 60, 30)}
    ${signature(2, 663, 314)}${signature(1, 1123, 335)}
  </svg>`;
}
