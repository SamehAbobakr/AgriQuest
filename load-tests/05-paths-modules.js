// Flow 05 - Paths & modules: /paths and /learn?tab=modules catalogue reads + paths_overview + path_map.
// Works anonymously, and with synthetic accounts when configured (adds the learner's own progress).
// Run: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/05-paths-modules.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { discover } from './lib/discover.js';
import { authConfigured, currentSession } from './lib/auth.js';
import { stepPathsModules, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function setup() {
  return discover();
}

export function flow(ctx) {
  stepPathsModules(ctx, authConfigured() ? currentSession() : null);
  sleep(pause());
}
