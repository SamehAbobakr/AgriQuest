// Flow 04 - Profile: own profile row, public profile lookup, follow lists, badges catalogue.
// Run: k6 run -e LOADTEST_USERS=200 -e LOADTEST_EMAIL=loadtest+{n}@example.com -e LOADTEST_PASSWORD=... \
//            -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/04-profile.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { discover } from './lib/discover.js';
import { stepProfile, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function setup() {
  return discover();
}

export function flow(ctx) {
  stepProfile(ctx);
  sleep(pause());
}
