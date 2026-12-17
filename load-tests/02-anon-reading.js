// Flow 02 - Anonymous reading: landing page / roadmap catalogue queries, paths_overview, path_map, leaderboard.
// Run: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/02-anon-reading.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { discover } from './lib/discover.js';
import { stepAnonCatalog, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function setup() {
  return discover();
}

export function flow(ctx) {
  stepAnonCatalog(ctx);
  sleep(pause());
}
