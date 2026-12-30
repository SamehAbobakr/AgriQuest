import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/;
const EXT = /\.(jsx?|css|html|json|md|txt)$/;

function collect(dir, out = []) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return out;
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git'].includes(entry.name)) continue;
      collect(path.join(dir, entry.name), out);
    }
    return out;
  }
  if (EXT.test(full)) {
    const text = fs.readFileSync(full, 'utf8');
    text.split(/\r?\n/).forEach((line, index) => {
      if (DIACRITICS.test(line)) out.push(`${dir}:${index + 1}`);
    });
  }
  return out;
}

describe('platform copy', () => {
  it('contains no Arabic diacritics (tashkeel) in src, public or index.html', () => {
    const offenders = ['src', 'public'].flatMap((dir) => collect(dir));
    if (fs.existsSync(path.join(root, 'index.html'))) collect('index.html', offenders);
    expect(offenders).toEqual([]);
  });
});
