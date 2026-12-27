import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
export const DIFFICULTY = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', insane: 'مجنون' };
export const fmtMinutes = (m) => `\u2066${m} min\u2069`;
