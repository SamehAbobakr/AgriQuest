#!/usr/bin/env node
/**
 * Pre-build guard: Cloudflare Pages Functions live in ./functions and are uploaded by
 * `wrangler pages deploy dist --project-name=agriquest` only when that folder exists in the
 * directory the command is run from. If the folder is missing, the build still succeeds and
 * the deploy silently removes /sitemap.xml, /robots.txt, /api/upload and /verify/:code from
 * production (they fall back to the SPA HTML / 405). Failing the build makes that impossible.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const REQUIRED = [
  ['functions/_middleware.js', ['onRequest']],
  ['functions/sitemap.xml.js', ['onRequestGet', 'onRequestHead']],
  ['functions/robots.txt.js', ['onRequestGet', 'onRequestHead']],
  ['functions/api/upload.js', ['onRequestPost']],
  ['functions/verify/[code].js', ['onRequestGet']],
];

const problems = [];
for (const [file, handlers] of REQUIRED) {
  const full = resolve(ROOT, file);
  if (!existsSync(full)) {
    problems.push(`missing ${file}`);
    continue;
  }
  const src = readFileSync(full, 'utf8');
  if (!src.trim()) problems.push(`empty ${file}`);
  for (const handler of handlers) {
    const exported = new RegExp(`export\\s+(?:async\\s+)?function\\s+${handler}\\b|export\\s*\\{[^}]*\\b${handler}\\b`).test(src);
    if (!exported) problems.push(`${file} does not export ${handler}`);
  }
}

// _routes.json must opt /assets/* into the middleware so missing hashed chunks return a real 404
// instead of the SPA index.html rewrite (which causes the text/html module MIME error).
const routesFile = resolve(ROOT, 'public/_routes.json');
if (!existsSync(routesFile)) problems.push('missing public/_routes.json');
else {
  try {
    const routes = JSON.parse(readFileSync(routesFile, 'utf8'));
    if (!Array.isArray(routes.include) || !routes.include.includes('/assets/*')) {
      problems.push('public/_routes.json must include /assets/*');
    }
  } catch {
    problems.push('public/_routes.json is not valid JSON');
  }
}

if (problems.length) {
  console.error('Cloudflare Pages Functions are incomplete; refusing to build/deploy without them:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('Restore the functions/ folder (e.g. `git checkout -- functions`) and build again.');
  console.error('Deploying dist without functions/ would remove /sitemap.xml, /robots.txt, /api/upload and /verify/:code from production.');
  process.exit(1);
}

console.log(`Cloudflare Pages Functions OK (${REQUIRED.length} files).`);
