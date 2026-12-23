import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const samples = ['tractor-small', 'tractor-gearbox', 'factory-extraction', 'factory-washing', 'water-bore-well-pump', 'engine-cutaway', 'livestock-cows'];
const settings = [
  { name: 'old', jq: 72, wq: 72, aq: 50, jc: '4:2:0' },
  { name: 'newA', jq: 84, wq: 82, aq: 60, jc: '4:4:4' },
  { name: 'newB', jq: 86, wq: 84, aq: 64, jc: '4:4:4' },
];
const kb = (n) => `${Math.round(n / 1024)}K`;
for (const s of samples) {
  const orig = path.join(root, 'artifacts/image-originals/labs', `${s}.jpg`);
  const base = sharp(orig).rotate().resize({ width: 1280, height: 1600, fit: 'inside', withoutEnlargement: true });
  const m = await base.clone().metadata();
  const row = [`${s} ${m.width}x${m.height}`];
  for (const st of settings) {
    const w = m.width >= 960 ? 960 : m.width;
    const r = () => sharp(orig).rotate().resize({ width: w, withoutEnlargement: true, fit: 'inside' });
    const jpeg = await base.clone().jpeg({ quality: st.jq, mozjpeg: true, progressive: true, chromaSubsampling: st.jc }).toBuffer();
    const webp = await r().webp({ quality: st.wq, effort: 5, smartSubsample: true }).toBuffer();
    const webpE4 = await r().webp({ quality: st.wq, effort: 4, smartSubsample: true }).toBuffer();
    const avif = await r().avif({ quality: st.aq, effort: 5, chromaSubsampling: '4:2:0' }).toBuffer();
    const avifE4 = await r().avif({ quality: st.aq, effort: 4, chromaSubsampling: '4:2:0' }).toBuffer();
    row.push(`${st.name}@${w}: jpeg ${kb(jpeg.length)} webp ${kb(webp.length)}/${kb(webpE4.length)} avif ${kb(avif.length)}/${kb(avifE4.length)}`);
  }
  console.log(row.join(' | '));
}
