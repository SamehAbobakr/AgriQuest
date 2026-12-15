import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
export const DIFFICULTY = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', insane: 'مجنون' };
export const fmtMinutes = (m) => (m < 60 ? `${m} دقيقة` : `${+(m / 60).toFixed(1)} ساعة`);
