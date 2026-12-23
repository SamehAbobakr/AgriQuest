import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const outDir = path.join(root, 'artifacts', '.tmp-sheets');
await fs.mkdir(outDir, { recursive: true });

const groups = {
  tractor: ['tractor-small', 'tractor-medium', 'tractor-large', 'tractor-engine', 'tractor-clutch', 'tractor-gearbox', 'tractor-wheels', 'tractor-plow', 'tractor-pto'],
  engineFactory: ['engine-cutaway', 'engine-piston', 'engine-cylinder', 'engine-connecting-rod', 'engine-crankshaft', 'engine-diesel', 'factory-washing', 'factory-peeling', 'factory-extraction', 'factory-thermal', 'factory-packaging', 'factory-juice'],
  livestockWater: ['livestock-cows', 'livestock-sheep', 'livestock-poultry', 'livestock-goats', 'mango-fruits', 'mango-rotten', 'mango-unripe', 'water-bore-well-pump', 'water-canal-bangladesh', 'water-pump-centrifugal', 'water-pump-station', 'water-pump-submersible', 'water-rain-tank-rajasthan', 'water-sabarmati-reservoir'],
};

const extOf = async (base) => {
  for (const ext of ['.jpg', '.png']) {
    try { await fs.access(path.join(root, 'artifacts/image-originals/labs', base + ext)); return ext; } catch { /* next */ }
  }
  return '.jpg';
};

for (const [name, list] of Object.entries(groups)) {
  const cell = 300;
  const cols = 4;
  const rows = Math.ceil(list.length / cols);
  const comps = [];
  for (let i = 0; i < list.length; i++) {
    const ext = await extOf(list[i]);
    const file = path.join(root, 'artifacts/image-originals/labs', list[i] + ext);
    const buf = await sharp(file).rotate().resize({ width: cell - 16, height: cell - 16, fit: 'inside', withoutEnlargement: false }).jpeg({ quality: 92 }).toBuffer();
    const m = await sharp(buf).metadata();
    comps.push({ input: buf, left: (i % cols) * cell + Math.round((cell - m.width) / 2), top: Math.floor(i / cols) * cell + Math.round((cell - m.height) / 2) });
    const label = Buffer.from(`<svg width="${cell}" height="22"><rect width="100%" height="100%" fill="#000" opacity=".75"/><text x="6" y="16" font-family="Arial" font-size="14" fill="#fff">${i + 1}. ${list[i]}</text></svg>`);
    comps.push({ input: label, left: (i % cols) * cell, top: Math.floor(i / cols) * cell });
  }
  await sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: '#1a1f2b' } })
    .composite(comps).jpeg({ quality: 88 }).toFile(path.join(outDir, `${name}.jpg`));
  console.log(name, list.map((n, i) => `${i + 1}=${n}`).join(' | '));
}
