import { useEffect, useState } from 'react';
import { supabase } from './supabase';
// Certificate design set by the admin (logo / seal / signatures). Missing or failed load = the built-in design.
let cache = null;
export async function loadCertSettings(force = false) {
  if (cache && !force) return cache;
  const { data } = await supabase.from('certificate_settings').select('*').eq('id', 1).maybeSingle();
  cache = data || {}; return cache;
}
export const resetCertSettingsCache = () => { cache = null; };
export function useCertSettings() {
  const [s, setS] = useState(cache || {});
  useEffect(() => { let on = true; loadCertSettings().then((d) => on && setS(d)).catch(() => {}); return () => { on = false; }; }, []);
  return s;
}
