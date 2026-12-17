// Flow 10 - Mixed journey (progressive load test): weighted realistic mix of every flow.
// Default stages escalate 10 -> 50 -> 100 -> 200 -> 500 -> 1000 VUs; thresholds abort the run on the
// first failing stage (error rate >= 1% or p95 >= 2s). load-tests/run-progressive.mjs runs each step
// separately so escalation stops explicitly at the first failed step.
//
// Run: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... -e BASE_URL=... \
//            -e LOADTEST_USERS=300 -e LOADTEST_EMAIL=loadtest+{n}@example.com -e LOADTEST_PASSWORD=... \
//            load-tests/10-mixed-journey.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { discover } from './lib/discover.js';
import { stepMixed, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function setup() {
  return discover();
}

export function flow(ctx) {
  stepMixed(ctx);
  sleep(pause());
}
