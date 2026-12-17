import { Fragment } from 'react';

// عارض نصوص غنية مبسّط للمهام (بدون HTML خام):
// ## عنوان قسم، ### عنوان فرعي، **نص عريض**، صور ![وصف](رابط "تعليق")، جداول | ... |، قوائم - ، وصناديق تنبيه > .
// أي نص عادي لا يحتوي هذه العلامات يظهر كما هو تمامًا بسطر جديد لكل سطر.
const safeSrc = (s) => /^(\/(?!\/)|https:\/\/)/i.test(s);
const safeHref = (s) => /^https?:\/\//i.test(s);

function inline(text, base) {
  const out = []; let last = 0; let i = 0; let m;
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|!\[([^\]]*)\]\(([^)\s]+)\)/g;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${base}-${i++}`;
    if (m[1] != null) out.push(<strong key={key}>{m[1]}</strong>);
    else if (m[2] != null) {
      out.push(safeHref(m[3])
        ? <a key={key} href={m[3]} target="_blank" rel="noopener noreferrer">{m[2]}</a>
        : <Fragment key={key}>{m[2]}</Fragment>);
    } else if (m[4] != null && safeSrc(m[5])) {
      out.push(<img key={key} className="rt-inline-img" src={m[5]} alt={m[4]} loading="lazy" />);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.includes('-');
const isTableStart = (lines, i) => lines[i].trim().startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1]);
const isSpecial = (lines, i) => /^#{2,3}\s+/.test(lines[i]) || /^!\[[^\]]*\]\([^)]+\)\s*$/.test(lines[i])
  || /^>\s?/.test(lines[i]) || /^-\s+/.test(lines[i]) || isTableStart(lines, i);

function ImageBlock({ alt, src, caption }) {
  if (!safeSrc(src)) return null;
  return (<figure className="rt-fig">
    <img src={src} alt={alt || caption || ''} loading="lazy" />
    {(caption || alt) && <figcaption>{caption || alt}</figcaption>}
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

function parse(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const blocks = []; let i = 0; let k = 0; let rich = false;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    let m;
    if ((m = line.match(/^###\s+(.+?)\s*$/))) {
      rich = true; blocks.push(<h5 key={k++} className="rt-h2">{inline(m[1], `h2-${k}`)}</h5>); i += 1; continue;
    }
    if ((m = line.match(/^##\s+(.+?)\s*$/))) {
      rich = true; blocks.push(<h4 key={k++} className="rt-h">{inline(m[1], `h-${k}`)}</h4>); i += 1; continue;
    }
    if ((m = line.match(/^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)\s*$/))) {
      rich = true; blocks.push(<ImageBlock key={k++} alt={m[1]} src={m[2]} caption={m[3]} />); i += 1; continue;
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
    const para = [line]; i += 1;
    while (i < lines.length && lines[i].trim() && !isSpecial(lines, i)) { para.push(lines[i]); i += 1; }
    blocks.push(<p key={k++} className="rt-p">{inline(para.join('\n'), `p${k}`)}</p>);
  }
  return { blocks, rich };
}

export default function RichText({ text }) {
  if (!text) return null;
  const { blocks, rich } = parse(text);
  if (!rich) return <p style={{ whiteSpace: 'pre-line' }}>{text}</p>;
  return <div className="rt">{blocks}</div>;
}
