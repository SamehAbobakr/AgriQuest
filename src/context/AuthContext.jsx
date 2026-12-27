import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { clearCache } from '../lib/dataCache';
import { identifyUser, trackEvent } from '../lib/analytics';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);
  const [profileError, setProfileError] = useState('');
  // Sequence number so a slow response for a previous session can never overwrite the current one.
  const seq = useRef(0);
  // Tracks the user id whose profile is loaded (or loading), to ignore duplicate auth events.
  const uidRef = useRef(undefined);

  const loadProfile = useCallback(async (u) => {
    const my = ++seq.current;
    if (!u) { setProfileError(''); setProfile(null); return; }
    const fetchProfile = () => supabase.from('profiles').select('*').eq('id', u.id).maybeSingle();
    let { data, error } = await fetchProfile();
    // A brand-new account can briefly race the profile-creation trigger: retry once after a short delay.
    if (!data && !error) {
      await new Promise((r) => setTimeout(r, 800));
      if (my !== seq.current) return;
      ({ data, error } = await fetchProfile());
    }
    if (my !== seq.current) return;
    setProfileError(data ? '' : error ? `${error.code || ''} ${error.message}` : 'لا يوجد صف لهذا الحساب في جدول profiles');
    setProfile(data);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (data && tz && tz !== data.tz) {
      const { error: tzError } = await supabase.rpc('set_timezone', { p_tz: tz });
      if (!tzError && my === seq.current) setProfile((p) => (p ? { ...p, tz } : p));
    }
  }, []);

  const applySession = useCallback((session) => {
    const u = session?.user ?? null;
    setUser(u);
    const uid = u?.id ?? null;
    if (uid === uidRef.current) return; // token refresh / duplicate INITIAL_SESSION: profile is already loaded
    uidRef.current = uid;
    identifyUser(u);
    loadProfile(u);
  }, [loadProfile]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (alive) applySession(data.session); })
      .catch(() => {})
      .finally(() => { if (alive) setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      // Defer Supabase calls out of the auth callback: supabase-js runs it while holding its internal
      // auth lock, and awaiting another Supabase call inside it can stall. Deferring also lets the
      // getSession() result above win when both report the same user (no duplicate profile fetch).
      setTimeout(() => { if (alive) applySession(session); }, 0);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [applySession]);

  const signOut = useCallback(async () => {
    trackEvent('logout');
    clearCache(); // drop any cached leaderboard rows for this user before the session ends
    await supabase.auth.signOut();
  }, []);

  const refreshProfile = useCallback(() => {
    const uid = uidRef.current;
    return loadProfile(uid ? { id: uid } : null);
  }, [loadProfile]);

  const value = useMemo(() => ({ user, profile, profileError, ready, refreshProfile, signOut }),
    [user, profile, profileError, ready, refreshProfile, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
