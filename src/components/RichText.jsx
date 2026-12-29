import { Fragment } from 'react';
import { youtubeEmbed } from '../lib/youtube';
import ZoomImage from './ZoomImage';
import { stripCredit } from '../lib/imageCredit';
import AnimationBlock from './AnimationBlock';
import { ANIMATION_CLOSE, ANIMATION_OPEN, decodeAnimation } from '../lib/animationBlock';

// عارض نصوص غنية مبسّط للمهام (بدون HTML خام). الصيغ المدعومة:
// ## عنوان قسم   ### عنوان فرعي   **عريض**   `كود قصير`   [نص](رابط)
// ![وصف](رابط "تعليق")  صورة (عدة صور متتالية تظهر كمعرض بجانب بعضها)
// :::cards ... :::  شبكة بطاقات: كل سطر بداخلها  - أيقونة | العنوان | الوصف
//                   أو  - أيقونة | العنوان | وسم | الوصف   (بدون صور)
// | عمود | عمود |  جداول    - قائمة نقطية    1. قائمة مرقمة    > صندوق ملاحظة    ---  فاصل
// ``` كتلة كود ```    @[video](رابط يوتيوب)  فيديو
// أي نص عادي لا يحتوي هذه العلامات يظهر كما هو تمامًا بسطر جديد لكل سطر.
const safeSrc = (s) => /^(\/(?!\/)|https:\/\/)/i.test(s);
const safeHref = (s) => /^https?:\/\//i.test(s);

function inline(text, base) {
  const out = []; let last = 0; let i = 0; let m;
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)/g;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${base}-${i++}`;
    if (m[1] != null) out.push(<strong key={key}>{m[1]}</strong>);
    else if (m[2] != null) out.push(<code key={key} className="rt-code-i" dir="ltr">{m[2]}</code>);
    else if (m[3] != null) { if (safeSrc(m[4])) out.push(<ZoomImage key={key} className="rt-inline-img" src={m[4]} alt={m[3]} loading="lazy" />); }
    else {
      out.push(safeHref(m[6])
        ? <a key={key} href={m[6]} target="_blank" rel="noopener noreferrer">{m[5]}</a>
        : <Fragment key={key}>{m[5]}</Fragment>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.includes('-');
const isTableStart = (lines, i) => lines[i].trim().startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1]);
const IMG = /^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)\s*$/;
const VID = /^@\[video\]\(([^)\s]+)\)\s*$/;
const CARDS_OPEN = /^:::cards\s*$/;
const CARDS_CLOSE = /^:::\s*$/;
const SIDE_OPEN = /^:::side\s*$/;
const isSpecial = (lines, i) => /^#{2,3}\s+/.test(lines[i]) || IMG.test(lines[i]) || CARDS_OPEN.test(lines[i]) || SIDE_OPEN.test(lines[i]) || ANIMATION_OPEN.test(lines[i]) || VID.test(lines[i]) || /^```/.test(lines[i])
  || /^>\s?/.test(lines[i]) || /^-\s+/.test(lines[i]) || /^\d+[.)]\s+/.test(lines[i]) || /^-{3,}\s*$/.test(lines[i]) || isTableStart(lines, i);

function ImageBlock({ alt, src, caption }) {
  if (!safeSrc(src)) return null;
  const label = stripCredit(caption) || stripCredit(alt);
  return (<figure className="rt-fig">
    <ZoomImage src={src} alt={label} caption={label} loading="lazy" />
    {label && <figcaption>{label}</figcaption>}
  </figure>);
}

function TableBlock({ rows }) {
  const head = splitRow(rows[0]);
  const body = rows.slice(2).map(splitRow);
  return (<div className="rt-tbl-wrap">
    <table className="rt-tbl">
      <thead><tr>{head.map((c, i) => <th key={i} scope="col">{inline(c, `th${i}`)}</th>)}</tr></thead>
      <tbody>{body.map((r, ri) => <tr key={ri}>{r.map((c, ci) => (ci === 0 ? <th key={ci} scope="row">{inline(c, `r${ri}c${ci}`)}</th> : <td key={ci}>{inline(c, `r${ri}c${ci}`)}</td>))}</tr>)}</tbody>
    </table>
  </div>);
}

// الشرح هادئ بلا أيقونات: نحذف رموز الإيموجي من النص (خارج الأكواد) ولا نعرض أيقونة البطاقات.
// يبقى الحقل الأول في سطر البطاقة (الأيقونة) كما هو لأن المحلل يتوقعه، لكنه لا يُرسم.
// نطاقات الإيموجي والرموز التصويرية، ثم محدِّدات الشكل/الوصل (FE0F وغيرها) كبدائل منفصلة لتفادي تحذير الـ lint.
const ICON_RANGES = '[\\u{1F000}-\\u{1FAFF}\\u{2300}-\\u{23FF}\\u{2600}-\\u{2712}\\u{2715}-\\u{2716}\\u{2719}-\\u{27BF}\\u{2B00}-\\u{2BFF}]';
const ICON_RUN = new RegExp(`[ \\t]*(?:${ICON_RANGES}|\\u{FE0F}|\\u{200D}|\\u{20E3})+[ \\t]*`, 'gu');
const CARD_LINE = /^\s*-\s+[^|]+\|/;
const clean = (t) => t.replace(ICON_RUN, ' ').replace(/[ \t]+$/, '');
// الأكواد وبلوكات Animation لا تُمسح منها الرموز/الإيموجي لأنها محتوى المستخدم الحرفي.
const PROTECTED = /(```[\s\S]*?```|(?:^|\r?\n):::animation[ \t]*\r?\n[\s\S]*?\r?\n:::[ \t]*(?=\r?\n|$))/g;
function stripIcons(text) {
  return String(text).split(PROTECTED).map((part, i) => {
    if (i % 2) return part;
    return part.split('\n').map((line) => {
      if (CARD_LINE.test(line)) { const k = line.indexOf('|'); return line.slice(0, k) + clean(line.slice(k)); }
      return clean(line).replace(/^ +(?=\S)/, (m) => (/^\s/.test(line) ? m : ''));
    }).join('\n');
  }).join('');
}

function parse(text) {
  const lines = stripIcons(String(text)).replace(/\r\n?/g, '\n').split('\n');
  const blocks = []; let i = 0; let k = 0; let rich = false;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    let m;
    if (/^```/.test(line)) {
      rich = true; const code = []; i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) { code.push(lines[i]); i += 1; }
      i += 1; blocks.push(<pre key={k++} className="rt-code" dir="ltr"><code>{code.join('\n')}</code></pre>); continue;
    }
    if (/^-{3,}\s*$/.test(line)) { rich = true; blocks.push(<hr key={k++} className="rt-hr" />); i += 1; continue; }
    if ((m = line.match(/^###\s+(.+?)\s*$/))) {
      rich = true; blocks.push(<h5 key={k++} className="rt-h2">{inline(m[1], `h2-${k}`)}</h5>); i += 1; continue;
    }
    if ((m = line.match(/^##\s+(.+?)\s*$/))) {
      rich = true; blocks.push(<h4 key={k++} className="rt-h">{inline(m[1], `h-${k}`)}</h4>); i += 1; continue;
    }
    if ((m = line.match(VID))) {
      rich = true; const src = youtubeEmbed(m[1]);
      if (src) blocks.push(<div key={k++} className="rt-video"><iframe src={src} title="فيديو" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>);
      i += 1; continue;
    }
    if (IMG.test(line)) {
      rich = true; const imgs = [];
      while (i < lines.length && IMG.test(lines[i])) { imgs.push(lines[i].match(IMG)); i += 1; }
      blocks.push(imgs.length === 1
        ? <ImageBlock key={k++} alt={imgs[0][1]} src={imgs[0][2]} caption={imgs[0][3]} />
        : <div key={k++} className="rt-gallery" style={{ '--n': Math.min(imgs.length, 3) }}>{imgs.map((x, n) => <ImageBlock key={n} alt={x[1]} src={x[2]} caption={x[3]} />)}</div>);
      continue;
    }
    if (ANIMATION_OPEN.test(line)) {
      rich = true; const raw = []; i += 1;
      while (i < lines.length && !ANIMATION_CLOSE.test(lines[i])) { raw.push(lines[i]); i += 1; }
      i += 1;
      const data = decodeAnimation(raw.join('\n'));
      blocks.push(data ? <AnimationBlock key={k++} data={data} /> : <p key={k++} className="muted">تعذر عرض الرسم المتحرك.</p>);
      continue;
    }
    if (SIDE_OPEN.test(line)) {
      // صورة وبجانبها كلام: الصورة أول سطر = على اليمين، آخر سطر = على الشمال.
      rich = true; const inner = []; let depth = 0; i += 1;
      while (i < lines.length && !(depth === 0 && CARDS_CLOSE.test(lines[i]))) {
        if (/^:::\w+/.test(lines[i])) depth += 1; else if (CARDS_CLOSE.test(lines[i])) depth -= 1;
        inner.push(lines[i]); i += 1;
      }
      i += 1;
      const body = inner.filter((l) => l.trim());
      const last = body.length > 1 && !IMG.test(body[0]) && IMG.test(body[body.length - 1]);
      const at = last ? body.length - 1 : body.findIndex((l) => IMG.test(l));
      const img = at >= 0 ? body[at].match(IMG) : null;
      const rest = parse(inner.filter((l) => l !== body[at]).join('\n')).blocks;
      const fig = img && <div key="img" className="rt-side-img"><ImageBlock alt={img[1]} src={img[2]} caption={img[3]} /></div>;
      const words = <div key="txt" className="rt-side-text rt">{rest}</div>;
      blocks.push(<div key={k++} className="rt-side">{last ? [words, fig] : [fig, words]}</div>);
      continue;
    }
    if (CARDS_OPEN.test(line)) {
      rich = true; const cards = []; i += 1;
      while (i < lines.length && !CARDS_CLOSE.test(lines[i])) {
        const parts = lines[i].trim().replace(/^-\s+/, '').split('|').map((s) => s.trim());
        if (lines[i].trim().startsWith('-') && parts.length === 3 && parts.every(Boolean)) cards.push({ ico: parts[0], title: parts[1], tag: '', text: parts[2] });
        else if (lines[i].trim().startsWith('-') && parts.length === 4 && parts.every(Boolean)) cards.push({ ico: parts[0], title: parts[1], tag: parts[2], text: parts[3] });
        i += 1;
      }
      i += 1;
      blocks.push(<div key={k++} className="rt-cards">{cards.map((c, n) => (
        <div key={n} className="rt-card">
          <h5 className="rt-card-t">{inline(c.title, `ct${k}-${n}`)}</h5>
          {c.tag && <span className={`rt-card-tag${/إضافي/.test(c.tag) ? ' extra' : ''}`}>{inline(c.tag, `cg${k}-${n}`)}</span>}
          <p className="rt-card-p">{inline(c.text, `cp${k}-${n}`)}</p>
        </div>))}</div>);
      continue;
    }
    if (isTableStart(lines, i)) {
      rich = true; const rows = [lines[i], lines[i + 1]]; i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(lines[i]); i += 1; }
      blocks.push(<TableBlock key={k++} rows={rows} />); continue;
    }
    if (/^>\s?/.test(line)) {
      rich = true; const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, '')); i += 1; }
      blocks.push(<div key={k++} className="rt-note">{q.map((t, n) => (t.trim() ? <p key={n}>{inline(t, `q${k}-${n}`)}</p> : null))}</div>); continue;
    }
    if (/^-\s+/.test(line)) {
      rich = true; const items = [];
      while (i < lines.length && /^-\s+/.test(lines[i])) { items.push(lines[i].replace(/^-\s+/, '')); i += 1; }
      blocks.push(<ul key={k++} className="rt-list">{items.map((t, n) => <li key={n}>{inline(t, `li${k}-${n}`)}</li>)}</ul>); continue;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      rich = true; const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\d+[.)]\s+/, '')); i += 1; }
      blocks.push(<ol key={k++} className="rt-list rt-ol">{items.map((t, n) => <li key={n}>{inline(t, `ol${k}-${n}`)}</li>)}</ol>); continue;
    }
    const para = [line]; i += 1;
    while (i < lines.length && lines[i].trim() && !isSpecial(lines, i)) { para.push(lines[i]); i += 1; }
    const joined = para.join('\n');
    if (/\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)/.test(joined)) rich = true;
    blocks.push(<p key={k++} className="rt-p">{inline(joined, `p${k}`)}</p>);
  }
  return { blocks, rich };
}

export default function RichText({ text, plain = false }) {
  if (!text) return null;
  const { blocks, rich } = parse(text);
  if (!rich) return <p style={{ whiteSpace: 'pre-line' }}>{text}</p>;
  return <div className={`rt${plain ? ' rt-plain' : ''}`}>{blocks}</div>;
}
