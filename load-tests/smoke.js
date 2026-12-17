// Quick smoke run for the suite (2 VUs, 30 s) to verify env vars / synthetic data before escalating.
// Run: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... -e BASE_URL=... load-tests/smoke.js
import { sleep } from 'k6';
import { discover } from './lib/discover.js';
import { stepPageDelivery, stepAnonCatalog, stepLeaderboard, pause } from './lib/journeys.js';
import { authConfigured, currentSession } from './lib/auth.js';

export const options = {
  vus: 2,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
    checks: ['rate>0.99'],
  },
};

export function setup() {
  return discover();
}

export default function (ctx) {
  stepPageDelivery();
  stepAnonCatalog(ctx);
  stepLeaderboard(authConfigured() ? currentSession() : null);
  sleep(pause());
}
