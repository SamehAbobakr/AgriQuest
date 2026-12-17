import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { cachedQuery, invalidateCache } from './dataCache';
// Certificate design set by the admin (logo / seal / signatures). Missing or failed load = the built-in design.
const KEY = 'cert-settings';
const TTL = 60_000;
let last = {};
export async function loadCertSettings(force = false) {
  if (force) invalidateCache(KEY);
  const { data } = await cachedQuery(KEY, TTL, () => supabase.from('certificate_settings').select('*').eq('id', 1).maybeSingle());
  last = data || {};
  return last;
}
export const resetCertSettingsCache = () => { last = {}; invalidateCache(KEY); };
export function useCertSettings() {
  const [s, setS] = useState(last);
  useEffect(() => { let on = true; loadCertSettings().then((d) => { if (on) setS(d); }).catch(() => {}); return () => { on = false; }; }, []);
  return s;
}
