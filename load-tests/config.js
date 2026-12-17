// Shared k6 configuration for the AgriQuest load-test suite.
//
// Targets (from the mission brief):
//   * error rate  < 1%   (http_req_failed)
//   * API p95     < 2 s  (http_req_duration)
//   * no lost progress / no duplicate scoring / no unauthorized access (checked in the write flow + SQL)
//
// Every value can be overridden with a k6 environment variable (-e KEY=value):
//   BASE_URL              Cloudflare Pages URL under test (default http://localhost:4173, `npm run preview`)
//   SUPABASE_URL          Supabase project URL (e.g. https://<ref>.supabase.co)
//   SUPABASE_ANON_KEY     publishable/anon key (safe for client use; never the service_role key)
//   LOADTEST_USERS        number of synthetic accounts created for auth flows (default 0)
//   LOADTEST_EMAIL        email template containing {n}, e.g. loadtest+{n}@example.com
//   LOADTEST_PASSWORD     password of the synthetic accounts
//   ROOM_SLUG / PATH_SLUG optional overrides for content discovery
//   WRITE_TESTS           "true" enables the submission flow (synthetic/staging data only)
//   LOADTEST_ROOM_SLUG    room used by the write flow (must exist in the synthetic/staging project)
//   LOADTEST_ROOM_ID      uuid of the same room (used by join_room)
//   LOADTEST_TASK_IDS     comma-separated task ids of answerable (non-lab) tasks in that room
//   LOADTEST_ANSWER       a wrong-but-valid answer is NOT needed: submit_answer returns 200 {correct:false}
//                         and awards no points; use a per-VU guess like "loadtest-<vu>" (default) or the
//                         real answer if you also want to exercise the scoring path
//   K6_VUS / K6_DURATION  when set, replaces the progressive stages with a single constant step (used by
//                         run-progressive.mjs to escalate 10 -> 50 -> 100 -> 200 -> 500 -> 1000 VUs and
//                         stop at the first step whose thresholds fail)
//   K6_DEBUG              "true" prints a sample response body in the first iteration (never prints tokens)

const clean = (u) => String(u || '').replace(/\/+$/, '');

export const BASE_URL = clean(__ENV.BASE_URL || 'http://localhost:4173');
export const SUPABASE_URL = clean(__ENV.SUPABASE_URL || '');
export const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || '';
export const DEBUG = __ENV.K6_DEBUG === 'true';

export const TARGETS = { errorRate: 0.01, p95Ms: 2000 };

function thresholds(extra) {
  return Object.assign(
    {
      http_req_failed: [
        { threshold: 'rate<' + TARGETS.errorRate, abortOnFail: true, delayAbortEval: '10s' },
      ],
      http_req_duration: [
        { threshold: 'p(95)<' + TARGETS.p95Ms, abortOnFail: true, delayAbortEval: '10s' },
      ],
      checks: [{ threshold: 'rate>0.99', abortOnFail: true, delayAbortEval: '10s' }],
    },
    extra || {},
  );
}

// Progressive stages: 10 -> 50 -> 100 -> 200 -> 500 -> 1000 VUs, each ramp followed by a hold.
export const PROGRESSIVE_STAGES = [
  { target: 10, duration: '1m' }, { target: 10, duration: '2m' },
  { target: 50, duration: '1m' }, { target: 50, duration: '3m' },
  { target: 100, duration: '1m' }, { target: 100, duration: '3m' },
  { target: 200, duration: '2m' }, { target: 200, duration: '4m' },
  { target: 500, duration: '3m' }, { target: 500, duration: '5m' },
  { target: 1000, duration: '4m' }, { target: 1000, duration: '5m' },
  { target: 0, duration: '1m' },
];

export function rampingOptions(extraThresholds, extraScenarios) {
  const single = Number(__ENV.K6_VUS || 0);
  const stages = single > 0
    ? [{ target: single, duration: __ENV.K6_DURATION || '2m' }]
    : PROGRESSIVE_STAGES;
  // Think time keeps VUs from spinning at 100% CPU and makes the VU count meaningful (real users pause).
  const thinkMin = Number(__ENV.K6_THINK_MIN || 1);
  const thinkMax = Number(__ENV.K6_THINK_MAX || 3);
  return {
    scenarios: Object.assign({
      flow: {
        executor: 'ramping-vus',
        exec: 'flow',
        startVUs: 0,
        stages: stages,
        gracefulRampDown: '30s',
      },
    }, extraScenarios || {}),
    thresholds: thresholds(extraThresholds),
    summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
    thinkTime: { min: thinkMin, max: thinkMax },
    discardResponseBodies: false,
    noConnectionReuse: false,
    userAgent: 'AgriQuest-k6-loadtest/1.0',
  };
}

export const ETIQUETTE = {
  // Rounded sleep between iterations (each flow calls sleep(randThinkTime())).
  minSeconds: Number(__ENV.K6_THINK_MIN || 1),
  maxSeconds: Number(__ENV.K6_THINK_MAX || 3),
};

// Synthetic accounts (see load-tests/setup-users.mjs). The template must contain {n}; n starts at 1.
export const LT_USERS = Number(__ENV.LOADTEST_USERS || 0);
export const LT_EMAIL = __ENV.LOADTEST_EMAIL || '';
export const LT_PASSWORD = __ENV.LOADTEST_PASSWORD || '';

// Write flow (09) configuration.
export const WRITE_TESTS = __ENV.WRITE_TESTS === 'true';
export const LT_ROOM_SLUG = __ENV.LOADTEST_ROOM_SLUG || '';
export const LT_ROOM_ID = __ENV.LOADTEST_ROOM_ID || '';
export const LT_TASK_IDS = String(__ENV.LOADTEST_TASK_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
export const LT_ANSWER = __ENV.LOADTEST_ANSWER || '';
