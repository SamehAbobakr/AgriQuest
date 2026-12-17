#!/usr/bin/env node
// Progressive k6 runner: 10 -> 50 -> 100 -> 200 -> 500 -> 1000 VUs.
// Each step runs as its own k6 invocation with thresholds (error < 1%, p95 < 2 s, checks > 99%). k6 exits
// non-zero when a threshold fails, and this runner stops escalating at the first failing step.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... LOADTEST_USERS=... LOADTEST_EMAIL=... LOADTEST_PASSWORD=... \
//   node load-tests/run-progressive.mjs [--script 10-mixed-journey.js] [--steps 10,50,100,200,500,1000]
//                                       [--duration 120] [--out artifacts/loadtest] [--k6 k6] [--dry-run]
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

function parseArgs(argv) {
  const out = { script: '10-mixed-journey.js', steps: '10,50,100,200,500,1000', duration: '120', out: 'artifacts/loadtest', k6: process.env.K6_BIN || 'k6', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--script') out.script = argv[++i];
    else if (a === '--steps') out.steps = argv[++i];
    else if (a === '--duration') out.duration = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--k6') out.k6 = argv[++i];
    else if (a === '--help' || a === '-h') { console.log('See the header of load-tests/run-progressive.mjs for usage.'); process.exit(0); }
    else { console.error(`Unknown argument: ${a}`); process.exit(2); }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const steps = args.steps.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0);
const outDir = path.resolve(ROOT, args.out);
const scriptPath = path.resolve(HERE, args.script);
const duration = /^\d+$/.test(String(args.duration)) ? `${args.duration}s` : String(args.duration);

if (!existsSync(scriptPath)) { console.error(`Script not found: ${scriptPath}`); process.exit(2); }
if (!args.dryRun) {
  const probe = spawnSync(args.k6, ['version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    console.error(`k6 binary not found (${args.k6}). Install k6 from https://k6.io/docs/get-started/installation/ or pass --k6 <path>.`);
    process.exit(127);
  }
}

function num(summary, metric, key) {
  try { return summary.metrics[metric].values[key]; } catch { return null; }
}
function fmt(v, digits = 3) { return v == null ? 'n/a' : Number(v).toFixed(digits); }

const rows = [];
let stoppedAt = null;
const summaryFile = path.join(outDir, 'progressive-summary.json');

for (const vus of steps) {
  const stepFile = path.join(outDir, `step-${vus}.json`);
  const k6Args = [
    'run', '--summary-export', stepFile,
    '-e', `K6_VUS=${vus}`, '-e', `K6_DURATION=${duration}`,
    scriptPath,
  ];
  console.log(`\n=== Step ${vus} VUs for ${duration} (${args.script}) ===`);
  if (args.dryRun) {
    console.log(`[dry-run] ${args.k6} ${k6Args.join(' ')}`);
    rows.push({ vus, status: 'dry-run' });
    continue;
  }
  mkdirSync(outDir, { recursive: true });
  const res = spawnSync(args.k6, k6Args, { stdio: 'inherit', env: process.env, cwd: ROOT });
  const row = { vus, duration, exitCode: res.status };
  if (existsSync(stepFile)) {
    try {
      const s = JSON.parse(readFileSync(stepFile, 'utf8'));
      row.requests = num(s, 'http_reqs', 'count');
      row.rps = num(s, 'http_reqs', 'rate');
      row.errorRate = num(s, 'http_req_failed', 'rate');
      row.avgMs = num(s, 'http_req_duration', 'avg');
      row.p95Ms = num(s, 'http_req_duration', 'p(95)');
      row.p99Ms = num(s, 'http_req_duration', 'p(99)');
      row.checksRate = num(s, 'checks', 'rate');
      row.iterations = num(s, 'iterations', 'count');
      const failedThresholds = [];
      for (const [name, m] of Object.entries(s.metrics || {})) {
        for (const t of m.thresholds || []) if (!t.ok) failedThresholds.push(`${name}: ${t.threshold}`);
      }
      row.failedThresholds = failedThresholds;
    } catch (err) {
      row.parseError = String(err.message);
    }
  }
  rows.push(row);
  console.log(`Step ${vus}: exit=${row.exitCode} errors=${fmt(row.errorRate)} p95=${fmt(row.p95Ms, 1)}ms avg=${fmt(row.avgMs, 1)}ms rps=${fmt(row.rps, 1)} checks=${fmt(row.checksRate)}`);
  if (res.error) { console.error(`Failed to launch k6: ${res.error.message}`); stoppedAt = vus; break; }
  const thresholdFailed = res.status !== 0 || (row.failedThresholds && row.failedThresholds.length > 0);
  if (thresholdFailed) {
    stoppedAt = vus;
    console.log(`Stopping escalation at ${vus} VUs: thresholds failed${row.failedThresholds?.length ? ' (' + row.failedThresholds.join('; ') + ')' : ''}.`);
    break;
  }
}

const report = {
  script: args.script, duration, steps, stoppedAt, generatedAt: new Date().toISOString(),
  targets: { errorRateBelow: 0.01, p95BelowMs: 2000 },
  rows, summaryFile,
};
if (!args.dryRun) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(summaryFile, JSON.stringify(report, null, 2));
  console.log(`\nWrote ${summaryFile}`);
}
if (args.dryRun) process.exit(0);
process.exit(stoppedAt == null ? 0 : 1);
