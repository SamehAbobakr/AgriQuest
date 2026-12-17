// Flow 03 - Auth: password grant once per VU, refresh-token grant near expiry, /auth/v1/user.
// Needs synthetic accounts: see load-tests/README.md and setup-users.mjs.
// Run: k6 run -e LOADTEST_USERS=200 -e LOADTEST_EMAIL=loadtest+{n}@example.com -e LOADTEST_PASSWORD=... \
//            -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/03-auth.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { stepAuth, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function flow() {
  stepAuth();
  sleep(pause());
}
