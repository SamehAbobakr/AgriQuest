import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);
  const [profileError, setProfileError] = useState('');
  const loadProfile = useCallback(async (u) => {
    if (!u) { setProfileError(''); return setProfile(null); }
    let { data, error } = await supabase.from('profiles').select('*').eq('id', u.id).maybeSingle();
    if (!data) { await new Promise((r) => setTimeout(r, 800)); ({ data, error } = await supabase.from('profiles').select('*').eq('id', u.id).maybeSingle()); }
    setProfileError(data ? '' : error ? `${error.code || ''} ${error.message}` : 'لا يوجد صف لهذا الحساب في جدول profiles');
    setProfile(data);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (data && tz && tz !== data.tz) supabase.rpc('set_timezone', { p_tz: tz }).then(({ error }) => { if (!error) setProfile((p) => (p ? { ...p, tz } : p)); });
  }, []);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); loadProfile(data.session?.user).finally(() => setReady(true)); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setUser(s?.user ?? null); loadProfile(s?.user); });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);
  const value = { user, profile, profileError, ready, refreshProfile: () => loadProfile(user), signOut: () => supabase.auth.signOut() };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
