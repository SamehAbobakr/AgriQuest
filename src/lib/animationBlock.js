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

// HTML/CSS بدون JavaScript يتعرض داخل Shadow DOM بدل iframe: ياخد عرض وارتفاع المحتوى الحقيقي
// على الموبايل، وتنسيقه يفضل معزول عن الموقع. بنشيل أي حاجة ممكن تشغّل كود.
export function buildAnimationShadow(value) {
  const { html, css, js, loop } = normalizeAnimation(value);
  if (js.trim() || typeof DOMParser === 'undefined') return null;
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  body.querySelectorAll('script,iframe,frame,object,embed,link,meta,base,form,template,noscript,animate,set').forEach((el) => {
    // <animate> و <set> مسموحين إلا لو بيغيّروا رابط
    if (/^(animate|set)$/i.test(el.localName) && !/href/i.test(el.getAttribute('attributeName') || '')) return;
    el.remove();
  });
  body.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach(({ name, value: v }) => {
      // eslint-disable-next-line no-control-regex
      if (/^on/i.test(name) || /^(javascript|vbscript):/i.test(v.replace(/[\u0000-\u0020]/g, ''))) el.removeAttribute(name);
    });
  });
  const style = document.createElement('style');
  style.textContent = `:host{display:block;contain:content;direction:rtl;text-align:start;padding:10px;color:#e8f0fa;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif}
*,*::before,*::after{box-sizing:border-box}
svg,img{max-width:100%}
${css}
*,*::before,*::after{animation-iteration-count:${loop ? 'infinite' : 1}!important}`;
  return [style, ...body.childNodes];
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
html,body{width:100%;height:auto;min-height:0;margin:0;padding:0;overflow:hidden;background:#0f1726;color:#e8f0fa;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif;direction:rtl}
body{padding:10px}
#agri-scale{position:relative;width:100%;margin:0 auto;overflow:hidden}
#agri-fit{width:100%;display:block;transform-origin:top center}
#agri-fit svg{max-width:100%;height:auto;display:block;margin:0 auto}
#agri-fit img{max-width:100%;height:auto}
${escapeEnd('style', css)}
${loopRule}
</style>
</head>
<body>
<div id="agri-scale">
  <div id="agri-fit">
${html}
  </div>
</div>
<script>
(function () {
  var wrap = document.getElementById('agri-scale');
  var box = document.getElementById('agri-fit');
  var busy = false;
  // على الشاشات الضيقة: افتح الصناديق المقصوصة ولفّ الأعمدة المعصورة بدل ما المحتوى يتقص
  function reflow() {
    var vh = window.innerHeight;
    var all = box.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!(el instanceof HTMLElement) || /^(IMG|CANVAS|VIDEO)$/.test(el.tagName)) continue;
      var cs = getComputedStyle(el);
      var scrolls = /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4;
      if (scrolls || (el.children.length && el.offsetHeight >= vh - 20)) {
        var prev = el.style.cssText;
        el.style.setProperty('height', 'auto', 'important');
        el.style.setProperty('min-height', '0', 'important');
        el.style.setProperty('max-height', 'none', 'important');
        el.style.setProperty('overflow', 'visible', 'important');
        // عناصر كل محتواها absolute تنهار مع height:auto، فنرجّعها
        if (el.offsetHeight < 80) el.style.cssText = prev;
      }
      var flex = /flex/.test(cs.display) && /^row/.test(cs.flexDirection) && cs.flexWrap === 'nowrap';
      var grid = /grid/.test(cs.display) && cs.gridTemplateColumns.split(' ').length > 1;
      if (!flex && !grid) continue;
      var kids = Array.prototype.filter.call(el.children, function (k) {
        return k instanceof HTMLElement && getComputedStyle(k).position !== 'absolute';
      });
      var squeezed = kids.some(function (k) {
        return k.textContent.trim().length > 12 && (k.offsetWidth < 110 || k.scrollWidth > k.clientWidth + 4);
      });
      if (!squeezed) continue;
      if (grid) {
        el.style.setProperty('grid-template-columns', 'repeat(auto-fit,minmax(130px,1fr))', 'important');
      } else {
        el.style.setProperty('flex-wrap', 'wrap', 'important');
        kids.forEach(function (k) {
          if (k.textContent.trim()) k.style.setProperty('flex', '1 1 130px', 'important');
        });
      }
    }
  }
  function fit() {
    if (busy || !wrap || !box) return;
    busy = true;
    try {
      var avail = document.documentElement.clientWidth - 20;
      if (avail <= 0) return;
      box.style.transform = '';
      box.style.width = '100%';
      box.style.marginLeft = '';
      box.style.marginRight = '';
      wrap.style.height = 'auto';
      if (avail < 460) reflow();
      // المحتوى اللي لسه أعرض من الشاشة بيتصغّر
      var natW = Math.max(box.scrollWidth, wrap.clientWidth);
      var natH = Math.ceil(box.scrollHeight);
      var scale = natW > avail + 1 ? (avail / natW) : 1;
      if (scale < 1) {
        box.style.width = natW + 'px';
        box.style.transform = 'scale(' + scale.toFixed(4) + ')';
        box.style.transformOrigin = 'top right';
        // Center horizontally inside #agri-scale (RTL-safe)
        var scaledW = natW * scale;
        var offset = Math.max(0, (avail - scaledW) / 2);
        box.style.marginRight = offset.toFixed(1) + 'px';
        wrap.style.height = Math.ceil(natH * scale) + 'px';
      } else {
        wrap.style.height = Math.max(natH, 100) + 'px';
      }
      var finalH = Math.ceil(wrap.getBoundingClientRect().height) + 20;
      parent.postMessage({ agriHeight: finalH }, '*');
    } finally {
      busy = false;
    }
  }
  addEventListener('load', function () { fit(); setTimeout(fit, 120); setTimeout(fit, 400); });
  addEventListener('resize', fit);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(fit).observe(box);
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
