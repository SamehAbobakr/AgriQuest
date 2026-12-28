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

// هل يحتوي البلوك على حركة فعلية؟ الرسم الثابت (SVG/CSS بدون حركة وبدون JavaScript)
// يظل ظاهرًا على الأجهزة الصغيرة، أما بلوكات الحركة فتختفي هناك.
export function hasAnimationMotion(value) {
  const { html, css, js } = normalizeAnimation(value);
  if (String(js ?? '').trim()) return true;
  const cssSrc = String(css ?? '');
  if (/@(?:-webkit-)?keyframes\b/i.test(cssSrc)) return true;
  if (/(?:^|[;{\s])(?:-webkit-)?animation(?:-name)?\s*:/i.test(cssSrc)) return true;
  const htmlSrc = String(html ?? '');
  if (/<(?:animate|animateTransform|animateMotion|set)\b/i.test(htmlSrc)) return true;
  if (/<script\b/i.test(htmlSrc)) return true;
  if (/\bstyle\s*=\s*["'][^"']*(?:animation|@keyframes)/i.test(htmlSrc)) return true;
  if (/<style\b[^>]*>[\s\S]*?(?:@(?:-webkit-)?keyframes\b|animation\s*:)[\s\S]*?<\/style>/i.test(htmlSrc)) return true;
  return false;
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
html,body{
  width:100%!important;
  height:auto!important;
  min-height:0!important;
  max-height:none!important;
  margin:0!important;
  padding:0!important;
  display:block!important;
  overflow:hidden!important;
  background:#0f1726;
  color:#e8f0fa;
  font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif;
}
#agri-vp{
  position:relative!important;
  width:100%!important;
  margin:0!important;
  padding:10px!important;
  overflow:hidden!important;
  direction:ltr!important;
  display:block!important;
}
#agri-fit{
  position:relative;
  display:block;
  width:100%;
  margin:0 auto;
  direction:rtl;
  transform-origin:top center!important;
}
#agri-fit svg{max-width:100%;height:auto;display:block;margin:0 auto}
#agri-fit img{max-width:100%;height:auto}
${escapeEnd('style', css)}
${loopRule}
</style>
</head>
<body>
<div id="agri-vp">
  <div id="agri-fit">
${html}
  </div>
</div>
<script>
(function () {
  var vp = document.getElementById('agri-vp');
  var box = document.getElementById('agri-fit');
  var busy = false;
  var lastKey = '';

  // افتح أي حاوية مقصوصة رأسيًا (مثل height:100vh أو overflow:hidden) على كل الأجهزة
  // حتى لا ينقطع الأنميشن في المنتصف داخل الـ iframe.
  function openClipped() {
    var vh = window.innerHeight || 200;
    var all = box.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!(el instanceof HTMLElement) || /^(IMG|CANVAS|VIDEO|INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) continue;
      var cs = getComputedStyle(el);
      var verticallyClipped = /auto|scroll|hidden/.test(cs.overflowY) && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 6;
      var stuckToVh = el.children.length > 0 && Math.abs(el.offsetHeight - vh) <= 24 && vh >= 120;
      if (verticallyClipped || stuckToVh) {
        var prev = el.style.cssText;
        el.style.setProperty('height', 'auto', 'important');
        el.style.setProperty('min-height', '0', 'important');
        el.style.setProperty('max-height', 'none', 'important');
        el.style.setProperty('overflow-y', 'visible', 'important');
        el.style.setProperty('overflow-x', 'visible', 'important');
        // عناصر كل محتواها position:absolute تنهار مع height:auto فنُرجعها فورًا
        if (el.offsetHeight < 60 && el.scrollHeight < 60) el.style.cssText = prev;
      }
    }
  }

  // على الشاشات الضيقة فقط: لفّ صفوف flex/grid المعصورة حتى تظل النصوص مقروءة.
  function reflowNarrow() {
    var all = box.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!(el instanceof HTMLElement) || /^(IMG|CANVAS|VIDEO)$/.test(el.tagName)) continue;
      var cs = getComputedStyle(el);
      var isFlex = /flex/.test(cs.display) && /^row/.test(cs.flexDirection) && cs.flexWrap === 'nowrap';
      var isGrid = /grid/.test(cs.display) && cs.gridTemplateColumns.split(' ').length > 1;
      if (!isFlex && !isGrid) continue;
      var kids = Array.prototype.filter.call(el.children, function (k) {
        return k instanceof HTMLElement && getComputedStyle(k).position !== 'absolute';
      });
      var squeezed = kids.some(function (k) {
        return k.textContent.trim().length > 12 && (k.offsetWidth < 80 || k.scrollWidth > k.clientWidth + 4);
      });
      if (!squeezed) continue;
      if (isGrid) {
        el.style.setProperty('grid-template-columns', 'repeat(auto-fit,minmax(130px,1fr))', 'important');
      } else {
        el.style.setProperty('flex-wrap', 'wrap', 'important');
        kids.forEach(function (k) {
          if (k.textContent.trim()) k.style.setProperty('flex', '1 1 130px', 'important');
        });
      }
    }
  }

  // إن كان الأنميشن عبارة عن بطاقة واحدة، وسّطها أفقيًا في جميع الأحجام.
  function centerRoot() {
    if (box.children.length !== 1) return;
    var root = box.firstElementChild;
    if (!(root instanceof HTMLElement)) return;
    root.style.marginLeft = 'auto';
    root.style.marginRight = 'auto';
  }

  function measureContent() {
    var boxRect = box.getBoundingClientRect();
    var maxW = Math.max(box.scrollWidth, box.offsetWidth);
    var maxH = Math.max(box.scrollHeight, box.offsetHeight);
    var kids = box.children;
    for (var i = 0; i < kids.length; i++) {
      var r = kids[i].getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) continue;
      var bottomEdge = r.bottom - boxRect.top;
      if (bottomEdge > maxH) maxH = bottomEdge;
      var sw = Math.max(kids[i].scrollWidth, Math.ceil(r.width));
      var sh = kids[i].scrollHeight;
      if (sw > maxW) maxW = sw;
      if (sh > maxH) maxH = sh;
    }
    return { w: Math.ceil(maxW), h: Math.ceil(maxH) };
  }

  function fit() {
    if (busy || !vp || !box) return;
    var avail = Math.floor(vp.clientWidth - 20);
    if (avail <= 20) return;
    busy = true;
    try {
      // إعادة الضبط للحالة الطبيعية قبل القياس
      box.style.setProperty('position', 'relative', 'important');
      box.style.setProperty('left', 'auto', 'important');
      box.style.setProperty('top', 'auto', 'important');
      box.style.setProperty('right', 'auto', 'important');
      box.style.setProperty('margin', '0 auto', 'important');
      box.style.setProperty('width', '100%', 'important');
      box.style.setProperty('max-width', 'none', 'important');
      box.style.setProperty('transform', 'none', 'important');
      vp.style.setProperty('height', 'auto', 'important');

      centerRoot();
      openClipped();
      if (avail < 480) reflowNarrow();

      var m = measureContent();
      var natW = m.w;
      var natH = m.h;

      // لو ظل المحتوى أعرض من الشاشة (مثل لوحة ثابتة العرض) نصغّره بنسبته ونوسّطه تمامًا
      var scale = natW > avail + 2 ? (avail / natW) : 1;
      if (scale < 0.999) {
        box.style.setProperty('width', natW + 'px', 'important');
        box.style.setProperty('margin', '0', 'important');
        box.style.setProperty('position', 'absolute', 'important');
        box.style.setProperty('left', '50%', 'important');
        box.style.setProperty('right', 'auto', 'important');
        box.style.setProperty('top', '10px', 'important');
        box.style.setProperty('transform', 'translateX(-50%) scale(' + scale.toFixed(4) + ')', 'important');
        vp.style.setProperty('height', (Math.ceil(natH * scale) + 20) + 'px', 'important');
      } else {
        vp.style.setProperty('height', (Math.max(natH, 80) + 20) + 'px', 'important');
      }

      var finalH = Math.ceil(vp.getBoundingClientRect().height);
      var key = avail + ':' + finalH;
      if (key !== lastKey) {
        lastKey = key;
        parent.postMessage({ agriHeight: finalH }, '*');
      }
    } finally {
      busy = false;
    }
  }

  addEventListener('load', function () {
    fit();
    setTimeout(fit, 80);
    setTimeout(fit, 280);
    setTimeout(fit, 600);
  });
  addEventListener('resize', fit);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fit);
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(function () { fit(); }).observe(document.documentElement);
  }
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
