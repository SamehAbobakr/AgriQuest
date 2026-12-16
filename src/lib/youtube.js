// Extracts the 11-char YouTube id from any common URL form (watch, youtu.be, embed, shorts, live) or a bare id.
export function youtubeId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    const h = u.hostname.replace(/^www\.|^m\./, '');
    let id = null;
    if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (h.endsWith('youtube.com') || h.endsWith('youtube-nocookie.com')) {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else { const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([\w-]{11})/); if (m) id = m[2]; }
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}
export const youtubeEmbed = (input) => { const id = youtubeId(input); return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null; };

// Parses the admin's links text ("title | url" per line) into safe http(s) links.
export function parseLinks(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.lastIndexOf('|'); const url = (i >= 0 ? l.slice(i + 1) : l).trim(); const title = (i >= 0 ? l.slice(0, i).trim() : '') || url;
    try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? { title, url: u.href } : null; } catch { return null; }
  }).filter(Boolean);
}
