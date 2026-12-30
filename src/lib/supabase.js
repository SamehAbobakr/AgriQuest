import { createClient } from '@supabase/supabase-js';

// Direct static access matters: Vite replaces literal `import.meta.env.VITE_*` reads at build time.
// Do not destructure `import.meta.env` or switch to `process.env` in browser code.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export function validateSupabaseEnv(url, anonKey) {
  const missing = [];
  if (typeof url !== 'string' || !url.trim()) missing.push('VITE_SUPABASE_URL');
  if (typeof anonKey !== 'string' || !anonKey.trim()) missing.push('VITE_SUPABASE_ANON_KEY');
  if (missing.length) {
    throw new Error(
      `Missing required Supabase build variable(s): ${missing.join(', ')}. ` +
      'Set them in Cloudflare Workers Builds -> Settings -> Build -> Build variables and secrets ' +
      '(and in .env locally), then rebuild. Do not log or commit their values.',
    );
  }
  return { url: url.trim(), anonKey: anonKey.trim() };
}

const supabaseConfig = validateSupabaseEnv(supabaseUrl, supabaseAnonKey);
export const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey);
export const DIFFICULTY = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', insane: 'مجنون' };
export const fmtMinutes = (m) => `\u2066${m} min\u2069`;
