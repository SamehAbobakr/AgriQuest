#!/usr/bin/env node
// Image optimization pipeline for AgriQuest static media (public/labs, public/modules, public/auth-farm.jpg).
//
// What it does, for every raster photo/illustration referenced by the app:
//   1. Keeps an untouched backup of the original in artifacts/image-originals/ (never committed).
//   2. Rewrites the original file path in place as an optimized fallback (JPEG q76 progressive / optimized PNG),
//      so every URL already stored in Supabase keeps working unchanged.
//   3. Emits responsive WebP + AVIF variants (<name>-<width>.<ext>) and records them in src/lib/imageManifest.json.
//   4. Writes scripts/image-optimization-state.json (hashes + sizes) so re-runs are fast, idempotent, and a fresh
//      clone recognizes already-optimized files without recompressing them.
//
// Usage:
//   npm run images:optimize           optimize new/changed images and refresh manifest + report
//   npm run images:optimize -- --check   verify every raster image is optimized and all variants exist (CI friendly)
//
// Run this whenever you add or replace a file under public/labs, public/modules or public/auth-farm.jpg.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const BACKUP = path.join(ROOT, 'artifacts', 'image-originals');
const STATE_FILE = path.join(ROOT, 'scripts', 'image-optimization-state.json');
const MANIFEST_FILE = path.join(ROOT, 'src', 'lib', 'imageManifest.json');
const REPORT_FILE = path.join(ROOT, 'artifacts', 'image-optimization-report.json');
const CHECK = process.argv.includes('--check');

// Raster sources to process. `maxWidth`/`maxHeight` cap the largest served copy (keeps text/detail legible).
const RULES = [
  { dir: 'public/labs', maxWidth: 1280, maxHeight: 1280, quality: 72, webpQuality: 72, avifQuality: 50, variants: true },
  { dir: 'public/modules', maxWidth: 1200, maxHeight: 1200, quality: 74, webpQuality: 74, avifQuality: 52, variants: true },
  { files: ['public/auth-farm.jpg'], maxWidth: 1000, maxHeight: 1200, quality: 72, webpQuality: 72, avifQuality: 50, variants: true },
  // Social preview: optimized PNG kept at the same URL, no responsive variants (crawlers read og:image directly).
  { files: ['public/og-certificate.png'], maxWidth: 1200, maxHeight: 630, quality: 90, variants: false },
];
const RASTER = /\.(jpe?g|png)$/i;
const WIDTH_BUCKETS = [320, 480, 640, 800, 960, 1200, 1280];
const AVIF_MIN_GAIN = 0.92; // only keep an AVIF variant when it is at least 8% smaller than WebP

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const relOf = (abs) => path.relative(PUBLIC, abs).split(path.sep).join('/');
const urlOf = (abs) => `/${relOf(abs)}`;
const readJson = async (file, fallback) => { try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; } };
const writeJson = (file, data) => fsp.writeFile(file, `${JSON.stringify(data, null, 1)}\n`, 'utf8');

async function listSources() {
  const out = [];
  for (const rule of RULES) {
    if (rule.dir) {
      const dir = path.join(ROOT, rule.dir);
      for (const name of (await fsp.readdir(dir)).sort()) {
        if (RASTER.test(name)) out.push({ abs: path.join(dir, name), rule });
      }
    } else {
      for (const rel of rule.files) out.push({ abs: path.join(ROOT, rel), rule });
    }
  }
  return out;
}

const isJpeg = (abs) => /\.jpe?g$/i.test(abs);
const variantBase = (abs) => path.join(path.dirname(abs), path.basename(abs).replace(RASTER, ''));
const variantPath = (abs, width, ext) => `${variantBase(abs)}-${width}.${ext}`;

async function encodeFallback(input, abs, rule) {
  const base = sharp(input).rotate().resize({ width: rule.maxWidth, height: rule.maxHeight, fit: 'inside', withoutEnlargement: true });
  if (isJpeg(abs)) {
    return base.clone().jpeg({ quality: rule.quality, mozjpeg: true, progressive: true, chromaSubsampling: '4:2:0' }).toBuffer({ resolveWithObject: true });
  }
  // PNG: keep the PNG container (URLs/DB rows use .png); palette + max compression, high quality to keep text crisp.
  return base.clone().png({ compressionLevel: 9, effort: 10, palette: true, quality: rule.quality, colours: 256 }).toBuffer({ resolveWithObject: true });
}

async function optimizeOne({ abs, rule }, state) {
  const rel = urlOf(abs);
  const backupFile = path.join(BACKUP, relOf(abs));
  const current = await fsp.readFile(abs);
  const currentHash = sha(current);
  const prev = state[rel];

  const signature = sha(Buffer.from(JSON.stringify({ maxWidth: rule.maxWidth, maxHeight: rule.maxHeight, quality: rule.quality, webpQuality: rule.webpQuality || rule.quality, avifQuality: rule.avifQuality, variants: rule.variants, buckets: WIDTH_BUCKETS })));

  // Already optimized with the current settings and unchanged since last run: nothing to recompress.
  if (prev && prev.optimizedHash === currentHash && prev.signature === signature) {
    return { rel, skipped: true, meta: prev };
  }

  const backupBuf = await fsp.readFile(backupFile).catch(() => null);
  let original;
  if (prev && prev.originalHash === currentHash) {
    original = current; // original restored on disk
  } else if (prev && prev.optimizedHash === currentHash && backupBuf) {
    original = backupBuf; // settings changed (or variants need refresh): re-derive from the untouched backup
  } else {
    // New (or replaced) source file: keep it untouched as the backup, then derive every output from the backup.
    original = current;
    await fsp.mkdir(path.dirname(backupFile), { recursive: true });
    await fsp.writeFile(backupFile, original);
  }

  const { data: fallback, info } = await encodeFallback(original, abs, rule);
  // Never make the fallback bigger than the original; reference the smaller of the two.
  const originalSize = original.length;
  const useFallback = fallback.length < originalSize;
  const servedFallback = useFallback ? fallback : original;
  if (useFallback && !servedFallback.equals(current)) await fsp.writeFile(abs, servedFallback);
  const optimizedHash = sha(servedFallback);

  const baseW = info.width;
  const baseH = info.height;
  let widths = [];
  let avifWidths = [];
  let webpBytes = 0;
  let avifBytes = 0;

  if (rule.variants) {
    widths = [...WIDTH_BUCKETS.filter((w) => w < baseW - 40), baseW];
    for (const w of widths) {
      const resized = sharp(original).rotate().resize({ width: w, withoutEnlargement: true, fit: 'inside' });
      const webpBuf = await resized.clone().webp({ quality: rule.webpQuality || rule.quality, effort: 4, smartSubsample: true }).toBuffer();
      const webpFile = variantPath(abs, w, 'webp');
      await fsp.writeFile(webpFile, webpBuf);
      webpBytes += webpBuf.length;

      const avifBuf = await resized.clone().avif({ quality: rule.avifQuality || 50, effort: 4, chromaSubsampling: '4:2:0' }).toBuffer();
      if (avifBuf.length <= webpBuf.length * AVIF_MIN_GAIN) {
        await fsp.writeFile(variantPath(abs, w, 'avif'), avifBuf);
        avifWidths.push(w);
        avifBytes += avifBuf.length;
      } else {
        await fsp.rm(variantPath(abs, w, 'avif'), { force: true });
      }
    }
    // Drop stale variants from earlier runs (e.g. after the source image was replaced by a smaller one).
    const keep = new Set([
      ...widths.map((w) => path.basename(variantPath(abs, w, 'webp'))),
      ...avifWidths.map((w) => path.basename(variantPath(abs, w, 'avif'))),
    ]);
    const baseName = path.basename(variantBase(abs));
    for (const name of await fsp.readdir(path.dirname(abs))) {
      if (name.startsWith(`${baseName}-`) && /\.(webp|avif)$/i.test(name) && !keep.has(name)) {
        await fsp.rm(path.join(path.dirname(abs), name), { force: true });
      }
    }
  } else {
    // Static single-file image (og:image): remove any variants left from a previous configuration.
    const baseName = path.basename(variantBase(abs));
    for (const name of await fsp.readdir(path.dirname(abs))) {
      if (name.startsWith(`${baseName}-`) && /\.(webp|avif)$/i.test(name)) await fsp.rm(path.join(path.dirname(abs), name), { force: true });
    }
  }

  const meta = {
    url: urlOf(abs),
    w: baseW,
    h: baseH,
    widths,
    avif: avifWidths,
    originalBytes: originalSize,
    optimizedBytes: servedFallback.length,
    webpBytes,
    avifBytes,
    originalHash: sha(original),
    optimizedHash,
    signature,
    updatedAt: new Date().toISOString(),
  };
  return { rel: urlOf(abs), skipped: false, meta };
}

async function main() {
  const state = await readJson(STATE_FILE, {});
  const sources = await listSources();
  const results = [];

  if (CHECK) {
    const problems = [];
    for (const src of sources) {
      const entry = state[urlOf(src.abs)];
      if (!entry) { problems.push(`missing from state: ${urlOf(src.abs)}`); continue; }
      const current = await fsp.readFile(src.abs);
      if (sha(current) !== entry.optimizedHash) problems.push(`source changed but not optimized: ${urlOf(src.abs)} (run npm run images:optimize)`);
      for (const w of entry.widths || []) {
        if (!fs.existsSync(variantPath(src.abs, w, 'webp'))) problems.push(`missing variant: ${urlOf(variantPath(src.abs, w, 'webp'))}`);
      }
      for (const w of entry.avif || []) {
        if (!fs.existsSync(variantPath(src.abs, w, 'avif'))) problems.push(`missing variant: ${urlOf(variantPath(src.abs, w, 'avif'))}`);
      }
    }
    if (problems.length) {
      console.error(`Image optimization check failed (${problems.length}):\n  - ${problems.join('\n  - ')}`);
      process.exitCode = 1;
    } else {
      console.log(`Image optimization check passed: ${sources.length} raster images optimized with all variants present.`);
    }
    return;
  }

  // Bounded concurrency: sharp uses libvips thread pool; 4 in flight keeps CPU/AVIF work efficient.
  const queue = [...sources];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const res = await optimizeOne(item, state);
      state[res.rel] = res.meta;
      results.push(res);
      const tag = res.skipped ? 'skip' : '  ok';
      console.log(`${tag} ${res.rel}  ${Math.round(res.meta.originalBytes / 1024)}KB -> ${Math.round(res.meta.optimizedBytes / 1024)}KB fallback` +
        (res.meta.widths?.length ? ` | ${res.meta.widths.length} webp${res.meta.avif?.length ? ` + ${res.meta.avif.length} avif` : ''}` : ''));
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));

  // Stable, minimal manifest consumed by src/lib/images.js (no hashes/timestamps here).
  const manifest = {};
  for (const key of Object.keys(state).sort()) {
    const e = state[key];
    if (!e.widths?.length) continue;
    manifest[key] = { w: e.w, h: e.h, widths: e.widths, avif: e.avif || [] };
  }
  await fsp.mkdir(path.dirname(MANIFEST_FILE), { recursive: true });
  await writeJson(MANIFEST_FILE, manifest);
  await writeJson(STATE_FILE, Object.fromEntries(Object.keys(state).sort().map((k) => [k, state[k]])));

  // Inventory report: all sources (including unchanged ones) + SVGs kept as-is.
  const all = sources.map(({ abs }) => {
    const e = state[urlOf(abs)] || {};
    return { url: urlOf(abs), originalBytes: e.originalBytes || 0, optimizedBytes: e.optimizedBytes || 0, webpBytes: e.webpBytes || 0, avifBytes: e.avifBytes || 0, widths: e.widths?.length || 0, avif: e.avif?.length || 0 };
  });
  const svgs = [];
  for (const dir of ['public/labs', 'public/modules']) {
    for (const name of await fsp.readdir(path.join(ROOT, dir))) {
      if (/\.svg$/i.test(name)) svgs.push({ url: `/${dir.replace(/^public\//, '')}/${name}`, bytes: (await fsp.stat(path.join(ROOT, dir, name))).size });
    }
  }
  const sum = (k) => all.reduce((n, r) => n + r[k], 0);
  const originalTotal = sum('originalBytes');
  const fallbackTotal = sum('optimizedBytes');
  const report = {
    generatedAt: new Date().toISOString(),
    audited: all.length,
    optimizedThisRun: results.filter((r) => !r.skipped).length,
    alreadyOptimized: results.filter((r) => r.skipped).length,
    declaredSvg: svgs,
    totals: {
      originalBytes: originalTotal,
      fallbackBytes: fallbackTotal,
      fallbackSavingPct: originalTotal ? +(100 * (1 - fallbackTotal / originalTotal)).toFixed(1) : 0,
      webpVariantsBytes: sum('webpBytes'),
      avifVariantsBytes: sum('avifBytes'),
    },
    images: all,
    svgs,
  };
  await fsp.mkdir(path.dirname(REPORT_FILE), { recursive: true });
  await writeJson(REPORT_FILE, report);

  const kb = (n) => `${Math.round(n / 1024)} KB`;
  console.log(`\nOptimized ${report.optimizedThisRun} image(s), ${report.alreadyOptimized} already up to date.`);
  console.log(`Fallback images: ${kb(originalTotal)} -> ${kb(fallbackTotal)} (${report.totals.fallbackSavingPct}% saved)`);
  console.log(`Responsive variants: WebP ${kb(report.totals.webpVariantsBytes)}, AVIF ${kb(report.totals.avifVariantsBytes)} (downloaded per screen width)`);
  console.log(`Manifest: ${path.relative(ROOT, MANIFEST_FILE)} | Report: ${path.relative(ROOT, REPORT_FILE)}`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
