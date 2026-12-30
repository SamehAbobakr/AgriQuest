#!/usr/bin/env node
// Runs the local PGlite/SQL database test suite.
// Usage:
//   npm run test:db                         run smoke + every tests/db/*.test.mjs
//   npm run test:db -- notifications        run only test files whose name matches a substring
//   npm run test:db -- notifications index  run files matching any of the given substrings
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbDir = path.join(root, 'tests', 'db');
const testFiles = readdirSync(dbDir)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort();

const filters = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
const selected = filters.length
  ? testFiles.filter((name) => filters.some((needle) => name.includes(needle)))
  : ['smoke.mjs', ...testFiles];

if (!selected.length) {
  console.error(`No database tests matched: ${filters.join(', ')}`);
  process.exit(1);
}

const failed = [];
const started = Date.now();
for (const name of selected) {
  const file = path.join(dbDir, name);
  console.log(`\n▶ tests/db/${name}`);
  const result = spawnSync(process.execPath, [file], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) failed.push(name);
}

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\nDB tests: ${selected.length - failed.length}/${selected.length} passed in ${seconds}s`);
if (failed.length) {
  console.error(`Failed:\n${failed.map((name) => `  - tests/db/${name}`).join('\n')}`);
  process.exit(1);
}
