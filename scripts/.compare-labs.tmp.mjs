import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const outDir = path.join(root, 'artifacts', '.tmp-sheets');
await fs.mkdir(outDir, { recursive: true });

const samples = [
  ['engine-cutaway', '.jpg', 100, 250, 360, 360],
  ['tractor-small', '.jpg', 300, 250, 360, 360],
  ['factory-extraction', '.jpg', 300, 200, 360, 360],
  ['livestock-cows', '.jpg', 300, 200, 360, 360],
];

for (const [name, ext, left, top, w, h] of samples) {
  const orig = path.join(root, 'artifacts/image-originals/labs', name + ext);
  const opt = path.join(root, 'public/labs', name + ext);
  const a = await sharp(orig).extract({ left, top, width: w, height: h }).resize(w * 2, h * 2, { kernel: 'nearest' }).png().toBuffer();
  const b = await sharp(opt).extract({ left, top, width: w, height: h }).resize(w * 2, h * 2, { kernel: 'nearest' }).png().toBuffer();
  await sharp({ create: { width: w * 4 + 20, height: h * 2, channels: 3, background: '#000' } })
    .composite([{ input: a, left: 0, top: 0 }, { input: b, left: w * 2 + 20, top: 0 }])
    .jpeg({ quality: 95 }).toFile(path.join(outDir, `cmp-${name}.jpg`));
  console.log('wrote', name);
}
