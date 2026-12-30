#!/usr/bin/env node
/**
 * Pre-build guard: the Cloudflare Worker entry (worker.js) routes dynamic requests to the
 * handlers in ./functions, while ./dist is served as static assets. If any handler or the
 * worker entry is missing, the deploy would drop /sitemap.xml, /robots.txt, /api/upload and
 * /verify/:code or fall back to SPA HTML. Failing the build makes that impossible.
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

const workerFile = resolve(ROOT, 'worker.js');
if (!existsSync(workerFile)) problems.push('missing worker.js');
else {
  const workerSrc = readFileSync(workerFile, 'utf8');
  if (!/export\s+default\s*\{/.test(workerSrc) || !/async\s+fetch\s*\(/.test(workerSrc)) {
    problems.push('worker.js must export a default fetch handler');
  }
}

// Keep the legacy Pages route file covered as well: it opts /assets/* into the middleware so
// missing hashed chunks return a real 404 instead of SPA index.html (wrong module MIME).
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
  console.error('Cloudflare Worker/Functions files are incomplete; refusing to build/deploy without them:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('Restore worker.js and the functions/ folder (e.g. `git checkout -- worker.js functions`) and build again.');
  console.error('Deploying dist without them would remove /sitemap.xml, /robots.txt, /api/upload and /verify/:code from production.');
  process.exit(1);
}

console.log(`Cloudflare Worker + Functions OK (worker.js + ${REQUIRED.length} function files).`);
