// Flow 01 - Page delivery (Cloudflare Pages): HTML shell, hashed assets, SPA fallback, cache headers.
// Run: k6 run -e BASE_URL=https://<project>.pages.dev load-tests/01-page-delivery.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { stepPageDelivery, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function flow() {
  stepPageDelivery();
  sleep(pause());
}
