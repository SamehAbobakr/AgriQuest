// Flow 07 - Leaderboard: leaderboard(p_period, p_limit) for weekly/monthly/overall, anon and signed-in.
// Primary target of migration 035 (30s snapshot cache + metadata refresh).
// Run: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/07-leaderboard.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { authConfigured, currentSession } from './lib/auth.js';
import { discover } from './lib/discover.js';
import { stepLeaderboard, pause } from './lib/journeys.js';

export const options = rampingOptions({ 'http_req_duration{expected_response:true}': [{ threshold: 'p(95)<2000' }] });

export function setup() {
  return discover();
}

export function flow() {
  // Half of the iterations simulate anonymous visitors, half signed-in learners (when accounts exist).
  const signed = authConfigured() && __ITER % 2 === 0;
  stepLeaderboard(signed ? currentSession() : null);
  sleep(pause());
}
