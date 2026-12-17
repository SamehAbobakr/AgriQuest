// Flow 09 - Write path: join_room + submit_answer, with an explicit anonymous-rejection check and a
// no-duplicate-points check on repeat submissions. SYNTHETIC / STAGING DATA ONLY.
// Run: k6 run -e WRITE_TESTS=true -e LOADTEST_USERS=200 -e LOADTEST_EMAIL=loadtest+{n}@example.com \
//            -e LOADTEST_PASSWORD=... -e LOADTEST_ROOM_SLUG=loadtest-room -e LOADTEST_ROOM_ID=<uuid> \
//            -e LOADTEST_TASK_IDS=<uuid>,<uuid> -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... \
//            load-tests/09-submissions.js
// Before running, execute load-tests/sql/write_test_seed.sql and load-tests/setup-users.mjs.
// Afterwards run load-tests/sql/verify_no_duplicate_scoring.sql and load-tests/sql/write_test_teardown.sql.
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { discover } from './lib/discover.js';
import { stepSubmissions, pause } from './lib/journeys.js';

export const options = rampingOptions({
  // Writes hit unique indexes and row locks; keep the global p95<2s target and break write latency out separately.
  'http_req_duration{flow:submissions}': [{ threshold: 'p(95)<2000' }],
});

export function setup() {
  if (__ENV.WRITE_TESTS !== 'true') {
    throw new Error('Refusing to run the write flow: set WRITE_TESTS=true and use synthetic/staging data only');
  }
  return discover();
}

export function flow(ctx) {
  stepSubmissions(ctx);
  sleep(pause());
}
