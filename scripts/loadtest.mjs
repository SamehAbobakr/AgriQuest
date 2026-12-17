#!/usr/bin/env node
/**
 * AgriQuest load test — constant arrival rate, zero dependencies (Node 18+).
 *
 * Examples:
 *   node scripts/loadtest.mjs --url http://localhost:4173 --rps 1000 --duration 10
 *   node scripts/loadtest.mjs --supabase --rps 1000 --duration 10 --yes
 *   node scripts/loadtest.mjs --url https://iquest.pages.dev --path /leaderboard --rps 1000 --duration 10 --yes
 *
 * It tries to send exactly `--rps` requests every second (default 1000/s) for
 * `--duration` seconds, keeping connections alive, and reports:
 *   achieved req/s, success rate, HTTP/network error breakdown, latency percentiles
 *   (p50 / p90 / p95 / p99 / max) and a PASS / FAIL verdict.
 */
import { performance } from 'node:perf_hooks';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `
AgriQuest load test (constant arrival rate)

Options:
  --url <base>         Base URL (default: http://localhost:4173)
  --path <path>        Path appended to --url (default: /)
  --rps <n>            Target requests per second (default: 1000)
  --duration <sec>     Measured duration in seconds (default: 10)
  --warmup <sec>       Warm-up seconds, not counted (default: 1)
  --concurrency <n>    Max in-flight requests (default: same as --rps)
  --timeout <sec>      Per-request timeout in seconds (default: 10)
  --method <verb>      HTTP method (default: GET)
  --header "K: V"      Extra header, repeatable
  --body <text>        Request body
  --supabase           Test the Supabase RPC leaderboard(p_period, p_limit)
  --period <p>         weekly | monthly | overall (default: weekly)
  --json <file>        Write the full report as JSON
  --yes                Required for any non-localhost target (confirms you own it)
  -h, --help           Show this help

Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from .env (or the environment)
when --supabase is used.
`.trim();

function die(msg) {
  console.error(`\nError: ${msg}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const o = { headers: {}, rps: 1000, duration: 10, warmup: 1, timeout: 10, url: 'http://localhost:4173', path: '/', method: 'GET', period: 'weekly' };
  const next = (name, i) => {
    const v = argv[i];
    if (v === undefined) die(`missing value for ${name}`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h': case '--help': o.help = true; break;
      case '--url': o.url = next(a, ++i); break;
      case '--path': o.path = next(a, ++i); break;
      case '--rps': o.rps = Number(next(a, ++i)); break;
      case '--duration': o.duration = Number(next(a, ++i)); break;
      case '--warmup': o.warmup = Number(next(a, ++i)); break;
      case '--concurrency': o.concurrency = Number(next(a, ++i)); break;
      case '--timeout': o.timeout = Number(next(a, ++i)); break;
      case '--method': o.method = next(a, ++i).toUpperCase(); break;
      case '--body': o.body = next(a, ++i); break;
      case '--period': o.period = next(a, ++i); break;
      case '--json': o.json = next(a, ++i); break;
      case '--supabase': o.supabase = true; break;
      case '--yes': o.yes = true; break;
      case '--header': {
        const h = next(a, ++i);
        const idx = h.indexOf(':');
        if (idx < 1) die(`invalid --header "${h}" (expected "Name: Value")`);
        o.headers[h.slice(0, idx).trim()] = h.slice(idx + 1).trim();
        break;
      }
      default: die(`unknown option ${a} (try --help)`);
    }
  }
  return o;
}

function readDotEnv() {
  const p = resolve(ROOT, '.env');
  const out = {};
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

function buildTarget(o) {
  if (o.supabase) {
    const env = { ...readDotEnv(), ...process.env };
    const base = env.VITE_SUPABASE_URL;
    const key = env.VITE_SUPABASE_ANON_KEY;
    if (!base || !key) die('--supabase needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env');
    if (!['weekly', 'monthly', 'overall'].includes(o.period)) die('--period must be weekly, monthly or overall');
    return {
      label: `Supabase leaderboard RPC (${o.period})`,
      url: `${base.replace(/\/+$/, '')}/rest/v1/rpc/leaderboard`,
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json', ...o.headers },
      body: JSON.stringify({ p_period: o.period, p_limit: 50 }),
    };
  }
  let url;
  try { url = new URL(o.path || '/', o.url.endsWith('/') ? o.url : `${o.url}/`); } catch { die(`invalid --url "${o.url}"`); }
  if (!/^https?:$/.test(url.protocol)) die('only http:// and https:// targets are supported');
  return {
    label: url.href,
    url: url.href,
    method: o.method,
    headers: { Accept: '*/*', ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...o.headers },
    body: o.method === 'GET' || o.method === 'HEAD' ? undefined : o.body ?? '',
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);
const ms = (n) => (n >= 1000 ? `${(n / 1000).toFixed(2)}s` : `${n.toFixed(1)}ms`);

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { console.log(HELP); return; }
  for (const [k, min, max] of [['rps', 1, 200000], ['duration', 1, 600], ['warmup', 0, 600], ['timeout', 0.1, 120]]) {
    if (!Number.isFinite(o[k]) || o[k] < min || o[k] > max) die(`--${k} must be between ${min} and ${max}`);
  }
  o.concurrency = o.concurrency ?? Math.max(50, Math.ceil(o.rps));
  if (!Number.isFinite(o.concurrency) || o.concurrency < 1 || o.concurrency > 200000) die('--concurrency must be between 1 and 200000');

  const target = buildTarget(o);
  const host = new URL(target.url).hostname;
  const local = ['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host);
  if (!local && !o.yes) {
    die(`"${host}" is not localhost. Load-testing a remote server only makes sense if it is yours — re-run with --yes to confirm.`);
  }

  console.log(`\nAgriQuest load test`);
  console.log(`  Target      : ${target.label}`);
  console.log(`  Method      : ${target.method}`);
  console.log(`  Target rate : ${o.rps} req/s for ${o.duration}s (+${o.warmup}s warm-up)`);
  console.log(`  Concurrency : ${o.concurrency} max in-flight, timeout ${o.timeout}s`);
  if (!local) console.log(`  ! Remote target "${host}" — confirm you are allowed to send this load.`);
  if (o.supabase) console.log(`  ! This hits the real Supabase database (${o.rps * (o.duration + o.warmup)} RPC calls planned).`);

  const timeoutMs = o.timeout * 1000;
  const t0 = performance.now();
  const measureStart = t0 + o.warmup * 1000;
  const endAt = t0 + (o.warmup + o.duration) * 1000;

  const stats = {
    sent: 0, sentMeasured: 0, completed: 0, ok: 0, failed: 0, dropped: 0, skipped: 0, inflight: 0, bytes: 0,
    byStatus: new Map(), byError: new Map(), latencies: [], buckets: new Map(),
  };
  let firstError = null;
  let stopping = false;
  const onSigint = () => { if (stopping) process.exit(130); stopping = true; console.log('\n  Stopping early…'); };
  process.on('SIGINT', onSigint);

  async function fire(record) {
    stats.inflight++;
    const started = performance.now();
    try {
      const res = await fetch(target.url, {
        method: target.method,
        headers: target.headers,
        body: target.body,
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      if (!record) return;
      const took = performance.now() - started;
      stats.completed++;
      stats.bytes += text.length;
      const sec = Math.floor((started - measureStart) / 1000) + 1;
      const b = stats.buckets.get(sec) || { ok: 0, failed: 0 };
      if (res.ok) {
        stats.ok++; stats.latencies.push(took);
        b.ok++; stats.buckets.set(sec, b);
      } else {
        stats.failed++; bump(stats.byStatus, res.status);
        b.failed++; stats.buckets.set(sec, b);
        if (!firstError) firstError = `HTTP ${res.status} ${res.statusText}: ${text.slice(0, 160).replace(/\s+/g, ' ')}`;
      }
    } catch (e) {
      if (!record) return;
      stats.completed++; stats.failed++;
      const name = e?.name === 'TimeoutError' ? 'TimeoutError' : `${e?.name || 'Error'}: ${e?.message || e}`;
      bump(stats.byError, name);
      if (!firstError) firstError = name;
      const sec = Math.floor((started - measureStart) / 1000) + 1;
      const b = stats.buckets.get(sec) || { ok: 0, failed: 0 };
      b.failed++; stats.buckets.set(sec, b);
    } finally {
      stats.inflight--;
    }
  }

  const interval = 1000 / o.rps;
  let nextAt = t0;
  let nextReport = measureStart + 1000;

  while (!stopping) {
    const now = performance.now();
    if (now >= endAt) break;

    if (now >= nextAt) {
      // If the event loop fell far behind, drop the missed slots instead of
      // firing a huge burst that would not represent a steady arrival rate.
      if (nextAt < now - 250) {
        stats.skipped += Math.floor((now - nextAt) / interval);
        nextAt = now;
      }
      let burst = 0;
      while (nextAt <= now && burst < 50) {
        const measured = nextAt >= measureStart;
        stats.sent++;
        if (measured) stats.sentMeasured++;
        if (stats.inflight < o.concurrency) {
          fire(measured);
        } else if (measured) {
          stats.dropped++;
        }
        nextAt += interval;
        burst++;
      }
    } else {
      await sleep(Math.min(nextAt - now, 5));
    }

    const t = performance.now();
    if (t >= nextReport && t >= measureStart) {
      const sec = Math.round((nextReport - measureStart) / 1000);
      if (nextReport < endAt) {
        const b = stats.buckets.get(sec) || { ok: 0, failed: 0 };
        const sorted = stats.latencies.slice().sort((a, b2) => a - b2);
        console.log(`  t+${String(sec).padStart(2)}s  ok ${String(b.ok).padStart(5)}  fail ${String(b.failed).padStart(4)}  p95 ${ms(percentile(sorted, 95)).padStart(7)}`);
      }
      nextReport += 1000;
    }
  }

  const measureEnd = Math.min(performance.now(), endAt);
  // Let in-flight requests finish (bounded by the request timeout).
  while (stats.inflight > 0) await sleep(25);

  const measuredSec = Math.max(0.001, (measureEnd - measureStart) / 1000);
  const sorted = stats.latencies.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((s, x) => s + x, 0);
  const avg = sorted.length ? sum / sorted.length : 0;
  const offered = stats.sentMeasured / measuredSec;
  const completedRate = stats.completed / measuredSec;
  const errorRate = stats.completed ? stats.failed / stats.completed : 1;
  const successPct = stats.completed ? (stats.ok / stats.completed) * 100 : 0;

  const p = (n) => percentile(sorted, n);
  const enoughLoad = offered >= o.rps * 0.97 && stats.dropped === 0;
  const pass = enoughLoad && errorRate <= 0.01 && p(99) <= Math.max(1000, timeoutMs * 0.5);

  console.log(`\n  ── Results (${measuredSec.toFixed(1)}s measured) ──`);
  console.log(`  Offered rate   : ${offered.toFixed(1)} req/s (target ${o.rps})`);
  console.log(`  Completed rate : ${completedRate.toFixed(1)} req/s`);
  console.log(`  Requests       : ${stats.completed} completed — ${stats.ok} ok, ${stats.failed} failed  (success ${successPct.toFixed(2)}%)`);
  console.log(`  Errors         : HTTP ${[...stats.byStatus].map(([k, v]) => `${k}×${v}`).join(', ') || 'none'} | network ${[...stats.byError].map(([k, v]) => `${k}×${v}`).join(', ') || 'none'}`);
  console.log(`  Latency (ok)   : min ${ms(p(0))} | avg ${ms(avg)} | p50 ${ms(p(50))} | p90 ${ms(p(90))} | p95 ${ms(p(95))} | p99 ${ms(p(99))} | max ${ms(p(100))}`);
  console.log(`  Throughput     : ${(stats.bytes / 1024 / 1024).toFixed(2)} MB (${(stats.bytes / 1024 / 1024 / measuredSec).toFixed(2)} MB/s)`);
  if (stats.dropped || stats.skipped) {
    console.log(`  Client limits  : ${stats.dropped} dropped by concurrency cap, ${stats.skipped} timer slots skipped`);
  }
  if (firstError) console.log(`  First error    : ${firstError}`);

  let verdict;
  if (!enoughLoad) {
    verdict = `INCONCLUSIVE — this machine only generated ${offered.toFixed(0)} of ${o.rps} req/s (client-side limit). ` +
      `Close other apps, raise --concurrency, run from a stronger machine, or use a distributed tool (k6 cloud / Artillery).`;
  } else if (pass) {
    verdict = `PASS — the target sustained ${offered.toFixed(0)} req/s with ${successPct.toFixed(2)}% success and p99 ${ms(p(99))}.`;
  } else {
    verdict = `FAIL — at ${offered.toFixed(0)} req/s: ${successPct.toFixed(2)}% success, p99 ${ms(p(99))}, ` +
      `${stats.failed} failed requests. The target did not hold ${o.rps} req/s.`;
  }
  console.log(`\n  ${verdict}\n`);

  if (o.json) {
    const report = {
      at: new Date().toISOString(),
      target: target.label,
      config: { rps: o.rps, duration: o.duration, warmup: o.warmup, concurrency: o.concurrency, timeout: o.timeout, method: target.method },
      summary: {
        measuredSeconds: +measuredSec.toFixed(3),
        offeredRps: +offered.toFixed(1),
        completedRps: +completedRate.toFixed(1),
        requested: stats.sent,
        completed: stats.completed, ok: stats.ok, failed: stats.failed,
        successPct: +successPct.toFixed(2),
        httpErrors: Object.fromEntries(stats.byStatus),
        networkErrors: Object.fromEntries(stats.byError),
        droppedByConcurrency: stats.dropped, skippedSlots: stats.skipped,
        latencyMs: { min: +p(0).toFixed(2), avg: +avg.toFixed(2), p50: +p(50).toFixed(2), p90: +p(90).toFixed(2), p95: +p(95).toFixed(2), p99: +p(99).toFixed(2), max: +p(100).toFixed(2) },
        bytes: stats.bytes,
        verdict: enoughLoad ? (pass ? 'PASS' : 'FAIL') : 'INCONCLUSIVE',
        firstError,
      },
      timeline: [...stats.buckets.entries()].sort((a, b) => a[0] - b[0]).map(([second, b]) => ({ second, ...b })),
    };
    const file = resolve(process.cwd(), o.json);
    writeFileSync(file, JSON.stringify(report, null, 2));
    console.log(`  Report saved: ${file}\n`);
  }

  process.off('SIGINT', onSigint);
  process.exitCode = pass ? 0 : enoughLoad ? 2 : 3;
}

main().catch((e) => { console.error(e); process.exit(1); });
