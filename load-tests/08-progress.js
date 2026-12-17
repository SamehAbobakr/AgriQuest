// Flow 08 - Progress: dashboard reads (paths_overview, activity_calendar, badge_status, my_certificates,
// room_joins with embedded rooms, saved_rooms). Requires synthetic accounts.
// Run: k6 run -e LOADTEST_USERS=200 -e LOADTEST_EMAIL=loadtest+{n}@example.com -e LOADTEST_PASSWORD=... \
//            -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/08-progress.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { stepProgress, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function flow() {
  stepProgress();
  sleep(pause());
}
