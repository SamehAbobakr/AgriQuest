import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const dir = path.join(root, 'public/labs');
const files = (await fs.readdir(dir)).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
const rows = [];
for (const f of files) {
  const m = await sharp(path.join(dir, f)).metadata();
  const st = await fs.stat(path.join(dir, f));
  let om = null;
  let ost = 0;
  try {
    const op = path.join(root, 'artifacts/image-originals/labs', f);
    om = await sharp(op).metadata();
    ost = (await fs.stat(op)).size;
  } catch { /* no backup */ }
  rows.push({ f, w: m.width, h: m.height, kb: Math.round(st.size / 1024), ow: om?.width, oh: om?.height, okb: Math.round(ost / 1024) });
}
console.log(rows.map((x) => `${x.f.padEnd(34)} ${String(x.w).padStart(4)}x${String(x.h).padStart(4)} ${String(x.kb).padStart(4)}KB | orig ${String(x.ow).padStart(4)}x${String(x.oh).padStart(4)} ${String(x.okb).padStart(4)}KB`).join('\n'));

const manifest = JSON.parse(await fs.readFile(path.join(root, 'src/lib/imageManifest.json'), 'utf8'));
console.log('\nMANIFEST /labs:');
for (const [k, v] of Object.entries(manifest)) {
  if (!k.startsWith('/labs/')) continue;
  console.log(`${k.padEnd(38)} ${String(v.w).padStart(4)}x${String(v.h).padStart(4)} widths ${v.widths.join(',')} | avif ${v.avif.join(',')}`);
}

const state = JSON.parse(await fs.readFile(path.join(root, 'scripts/image-optimization-state.json'), 'utf8'));
console.log('\nSTATE /labs sizes:');
for (const [k, v] of Object.entries(state)) {
  const m = k.match(/^\/labs\/(.+)$/);
  if (!m) continue;
  const base = m[1].replace(/\.[a-z0-9]+$/i, '');
  const sizes = await Promise.all(v.widths.map(async (width) => {
    const s = await fs.stat(path.join(dir, `${base}-${width}.webp`)).catch(() => null);
    return `${width}:${s ? Math.round(s.size / 1024) : '-'}KB`;
  }));
  console.log(`${m[1].padEnd(36)} orig ${String(Math.round(v.originalBytes / 1024)).padStart(4)}KB -> fallback ${String(Math.round(v.optimizedBytes / 1024)).padStart(4)}KB | ${sizes.join(' ')}`);
}
