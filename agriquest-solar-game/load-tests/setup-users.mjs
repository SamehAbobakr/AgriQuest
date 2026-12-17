#!/usr/bin/env node
// Create (or delete) synthetic Supabase auth users for the k6 auth / profile / progress / write flows.
// Uses the Supabase Admin API with a service_role key that is read ONLY from the environment and never
// written to disk. Run it against a staging / isolated project (or with a clearly synthetic email domain).
//
// Usage:
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//   LOADTEST_USERS=300 LOADTEST_EMAIL='loadtest+{n}@example.com' LOADTEST_PASSWORD='...' \
//   node load-tests/setup-users.mjs            # create missing synthetic users (idempotent)
//   ... node load-tests/setup-users.mjs --delete   # delete synthetic users matching the template
import { setTimeout as delay } from 'node:timers/promises';

const args = new Set(process.argv.slice(2));
const DELETE = args.has('--delete');
const URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const COUNT = Number(process.env.LOADTEST_USERS || 100);
const TEMPLATE = process.env.LOADTEST_EMAIL || 'loadtest+{n}@example.com';
const PASSWORD = process.env.LOADTEST_PASSWORD || '';
const CONCURRENCY = Math.max(1, Number(process.env.SETUP_CONCURRENCY || 4));
const PAGE_SIZE = 1000;

function die(msg) { console.error(msg); process.exit(1); }

if (!URL) die('SUPABASE_URL is required');
if (!KEY) die('SUPABASE_SERVICE_ROLE_KEY is required (never commit it; pass it through the environment only)');
if (!TEMPLATE.includes('{n}')) die("LOADTEST_EMAIL must contain '{n}', e.g. 'loadtest+{n}@example.com'");
if (!DELETE && (PASSWORD.length < 10 || COUNT < 1)) die('Set LOADTEST_PASSWORD (10+ chars) and LOADTEST_USERS (>= 1)');

const emailFor = (i) => TEMPLATE.replace('{n}', String(i + 1));
const allEmails = Array.from({ length: COUNT }, (_, i) => emailFor(i).toLowerCase());
const allEmailsSet = new Set(allEmails);

const headers = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
};

async function listUsers() {
  const users = [];
  for (let page = 1; page <= 100; page++) {
    const res = await fetch(`${URL}/auth/v1/admin/users?page=${page}&per_page=${PAGE_SIZE}`, { headers });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`list users failed: HTTP ${res.status} ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const batch = Array.isArray(data) ? data : (data.users || []);
    users.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return users;
}

async function createUser(i) {
  const email = emailFor(i);
  const username = `lt_${String(i + 1).padStart(3, '0')}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await fetch(`${URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { username, full_name: `Load Test ${i + 1}` },
    }),
  });
  if (res.ok) return { status: 'created', email };
  const text = await res.text().catch(() => '');
  if (res.status === 422 || /already|exists|registered/i.test(text)) return { status: 'exists', email };
  return { status: 'failed', email, detail: `HTTP ${res.status} ${text.slice(0, 160)}` };
}

async function main() {
  let existing;
  try { existing = await listUsers(); } catch (err) { die(err.message); }
  const byEmail = new Map(existing.map((u) => [String(u.email || '').toLowerCase(), u]));
  const matching = existing.filter((u) => allEmailsSet.has(String(u.email || '').toLowerCase()));

  if (DELETE) {
    let removed = 0; let failed = 0;
    for (const u of matching) {
      const res = await fetch(`${URL}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers });
      if (res.ok) removed++; else failed++;
      await delay(30);
    }
    console.log(`Deleted ${removed} synthetic user(s) matching ${TEMPLATE}${failed ? `, ${failed} failed` : ''}.`);
    process.exit(failed ? 1 : 0);
  }

  const todo = allEmails.map((e, i) => ({ email: e, i })).filter((x) => !byEmail.has(x.email));
  let created = 0; let failed = 0;
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const item = todo[next++];
      const r = await createUser(item.i);
      if (r.status === 'created') created++;
      else if (r.status === 'exists') { /* appeared between list and create */ }
      else { failed++; console.error(`${r.email}: ${r.detail}`); }
      await delay(25); // be gentle with GoTrue rate limits
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, todo.length)) }, worker));
  console.log(`Synthetic users: ${allEmails.length} requested, ${allEmails.length - todo.length} already existed, ${created} created, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => die(err.stack || err.message));
