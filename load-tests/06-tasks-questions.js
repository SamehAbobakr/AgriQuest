// Flow 06 - Tasks & questions: the room page (room + embedded tasks, task_questions, status, answers).
// Works anonymously (published room + tasks + questions) and signed-in (adds joins, completions, my_answers).
// Run: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... load-tests/06-tasks-questions.js
import { sleep } from 'k6';
import { rampingOptions } from './config.js';
import { discover } from './lib/discover.js';
import { authConfigured, currentSession } from './lib/auth.js';
import { stepTasksQuestions, pause } from './lib/journeys.js';

export const options = rampingOptions();

export function setup() {
  return discover();
}

export function flow(ctx) {
  stepTasksQuestions(ctx, authConfigured() ? currentSession() : null);
  sleep(pause());
}
