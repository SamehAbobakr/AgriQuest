// بلوك Animation (رسوم متحركة) داخل شرح المهمة: يخزن HTML/CSS/JS كـ JSON في سطر واحد
// بين :::animation و ::: — نفس أسلوب بلوكات :::cards، فلا يتغير جدول tasks.body.
export const ANIMATION_OPEN = /^:::animation[ \t]*$/;
export const ANIMATION_CLOSE = /^:::[ \t]*$/;

export function normalizeAnimation(value) {
  const src = value && typeof value === 'object' ? value : {};
  return {
    html: typeof src.html === 'string' ? src.html : '',
    css: typeof src.css === 'string' ? src.css : '',
    js: typeof src.js === 'string' ? src.js : '',
    loop: src.loop !== false,
  };
}

export function encodeAnimation(value) {
  return `:::animation\n${JSON.stringify(normalizeAnimation(value))}\n:::`;
}

export function decodeAnimation(raw) {
  try {
    const data = JSON.parse(String(raw ?? '').trim());
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return normalizeAnimation(data);
  } catch {
    return null;
  }
}

// يبحث عن كل بلوكات Animation في نص الشرح مع مواضعها (للتعديل والحذف من المحرر).
const BLOCK_RE = /(^|\n):::animation[ \t]*\r?\n([\s\S]*?)\r?\n:::[ \t]*(?=\r?\n|$)/g;

export function findAnimationBlocks(text) {
  const src = String(text ?? '');
  const blocks = [];
  BLOCK_RE.lastIndex = 0;
  let m;
  while ((m = BLOCK_RE.exec(src))) {
    const start = m.index + (m[1] ? m[1].length : 0);
    const end = m.index + m[0].length;
    blocks.push({
      start,
      end,
      raw: src.slice(start, end),
      data: decodeAnimation(m[2]),
    });
  }
  return blocks;
}

// استبدال البلوك رقم index أو حذفه عند تمرير null. يحافظ على بقية نص الشرح كما هو.
export function updateAnimationBlock(text, index, replacement) {
  const src = String(text ?? '');
  const b = findAnimationBlocks(src)[index];
  if (!b) return src;
  if (replacement != null) return src.slice(0, b.start) + encodeAnimation(replacement) + src.slice(b.end);
  const left = src.slice(0, b.start).replace(/(?:\r?\n)+$/, '');
  const right = src.slice(b.end).replace(/^(?:\r?\n)+/, '');
  if (left && right) return `${left}\n\n${right}`;
  return left || right;
}

// رسمة SVG بدون JavaScript تتعرض كصورة: تاخد عرض المربع كله بدون iframe،
// والمتصفح لا يشغل أي سكريبت داخل الصور، فتظل معزولة عن الموقع.
export function buildAnimationImage(value, run = 0) {
  const { html, css, js, loop } = normalizeAnimation(value);
  if (js.trim() || typeof DOMParser === 'undefined') return null;
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const svg = body.firstElementChild;
  if (body.children.length !== 1 || svg.localName !== 'svg' || !svg.getAttribute('viewBox') || svg.querySelector('foreignObject,image')) return null;
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `text{font-family:"Segoe UI",Tahoma,Arial,sans-serif}\n${css}\n*{animation-iteration-count:${loop ? 'infinite' : 1}!important}`;
  svg.prepend(style);
  const xml = new XMLSerializer().serializeToString(svg);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`${xml}<!--${run}-->`)}`;
}

// بناء مستند الـ iframe المعزول. يتم تمرير HTML/CSS/JS فقط لهذا المستند ولا يصل أي منها لصفحة الموقع.
export function buildAnimationDoc(value) {
  const { html, css, js, loop } = normalizeAnimation(value);
  const escapeEnd = (tag, s) => String(s ?? '').replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);
  const csp = "default-src 'none'; img-src data: blob: http: https:; media-src data: blob: http: https:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'";
  const loopRule = loop
    ? '*,*::before,*::after{animation-iteration-count:infinite!important}'
    : '*,*::before,*::after{animation-iteration-count:1!important}';
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>
:root{color-scheme:dark}
*,*::before,*::after{box-sizing:border-box}
html,body{width:100%;height:100%}
body{margin:0;padding:8px;overflow:auto;display:flex;flex-direction:column;justify-content:safe center;direction:rtl;color:#e8f0fa;background:#0f1726;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif}
#agri-fit{width:100%;flex:none;display:flow-root}
${escapeEnd('style', css)}
${loopRule}
</style>
</head>
<body>
<div id="agri-fit">
${html}
</div>
<script>
(function () {
  var box = document.getElementById('agri-fit'), lastWidth = 0;
  function fit() {
    var width = document.documentElement.clientWidth - 16;
    if (width <= 0 || width === lastWidth) return;
    lastWidth = width;
    box.style.zoom = 1;
    if (box.scrollWidth > width + 1) box.style.zoom = width / box.scrollWidth;
    parent.postMessage({ agriHeight: Math.ceil(box.getBoundingClientRect().height) + 16 }, '*');
  }
  addEventListener('load', fit);
  addEventListener('resize', fit);
})();
</script>
<script>window.agriAnimation=Object.freeze({loop:${loop ? 'true' : 'false'}});</script>
<script>
try {
${escapeEnd('script', js)}
} catch (err) {
  console.error(err);
}
</script>
</body>
</html>`;
}
