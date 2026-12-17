import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';

const sb = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signOut: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: sb.getSession, onAuthStateChange: sb.onAuthStateChange, signOut: sb.signOut },
    from: sb.from,
    rpc: sb.rpc,
  },
}));

import { cachedQuery, clearCache } from '../../src/lib/dataCache.js';
import { AuthProvider, useAuth } from '../../src/context/AuthContext.jsx';

let emitAuth;
function ProfileTable(handler) {
  sb.from.mockImplementation((table) => {
    if (table !== 'profiles') throw new Error(`unexpected table ${table}`);
    return { select: () => ({ eq: () => ({ maybeSingle: handler }) }) };
  });
}
const user = (id) => ({ id, email: `${id}@example.com` });
const profile = (id, extra = {}) => ({ id, username: `user_${id}`, full_name: `User ${id}`, tz: 'UTC', xp: 0, ...extra });

function Probe() {
  const { user: u, profile: p, profileError, ready, signOut, refreshProfile } = useAuth();
  return (
    <div>
      <span data-testid="ready">{String(ready)}</span>
      <span data-testid="uid">{u?.id || 'none'}</span>
      <span data-testid="profile">{p ? `${p.username}:${p.tz}:${p.xp}` : 'none'}</span>
      <span data-testid="err">{profileError || ''}</span>
      <button onClick={signOut}>signout</button>
      <button onClick={() => refreshProfile()}>refresh</button>
    </div>
  );
}

function renderAuth() {
  return render(<AuthProvider><Probe /></AuthProvider>);
}

const SESSION = { user: user('u1'), access_token: 't' };

describe('AuthProvider', () => {
  beforeEach(() => {
    clearCache();
    emitAuth = null;
    sb.getSession.mockReset().mockResolvedValue({ data: { session: SESSION }, error: null });
    sb.signOut.mockReset().mockResolvedValue({ error: null });
    sb.rpc.mockReset().mockResolvedValue({ data: null, error: null });
    sb.onAuthStateChange.mockReset().mockImplementation((cb) => {
      emitAuth = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Africa/Cairo' });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads the profile once even when getSession and INITIAL_SESSION report the same user', async () => {
    const handler = vi.fn().mockResolvedValue({ data: profile('u1', { tz: 'UTC' }), error: null });
    ProfileTable(handler);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('uid')).toHaveTextContent('u1'));
    await waitFor(() => expect(screen.getByTestId('ready')).toHaveTextContent('true'));
    // A duplicate auth event for the same user must not trigger a second profile query.
    await act(async () => { emitAuth('INITIAL_SESSION', { user: user('u1') }); await new Promise((r) => setTimeout(r, 10)); });
    await act(async () => { emitAuth('TOKEN_REFRESHED', { user: user('u1') }); await new Promise((r) => setTimeout(r, 10)); });
    expect(sb.from).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('user_u1:Africa/Cairo:0'));
    // Timezone differs from the stored profile, so set_timezone is called once and the profile is patched.
    expect(sb.rpc).toHaveBeenCalledWith('set_timezone', { p_tz: 'Africa/Cairo' });
    expect(sb.rpc).toHaveBeenCalledTimes(1);
  });

  it('does not call set_timezone when the stored timezone already matches', async () => {
    ProfileTable(vi.fn().mockResolvedValue({ data: profile('u1', { tz: 'Africa/Cairo' }), error: null }));
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('user_u1:Africa/Cairo:0'));
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it('handles the signed-out state', async () => {
    sb.getSession.mockResolvedValue({ data: { session: null }, error: null });
    ProfileTable(vi.fn());
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('ready')).toHaveTextContent('true'));
    expect(screen.getByTestId('uid')).toHaveTextContent('none');
    expect(screen.getByTestId('profile')).toHaveTextContent('none');
    expect(sb.from).not.toHaveBeenCalled();
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it('reports a helpful profileError when the row is missing and the retry finds nothing', async () => {
    vi.useFakeTimers();
    const handler = vi.fn().mockResolvedValue({ data: null, error: null });
    ProfileTable(handler);
    sb.getSession.mockResolvedValue({ data: { session: { user: user('u1') } }, error: null });
    renderAuth();
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(handler).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(850); });
    expect(handler).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('err').textContent).toContain('profiles');
    expect(screen.getByTestId('profile')).toHaveTextContent('none');
  });

  it('recovers from the signup race when the delayed retry finds the profile row', async () => {
    vi.useFakeTimers();
    const handler = vi.fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: profile('u1', { tz: 'UTC' }), error: null });
    ProfileTable(handler);
    sb.getSession.mockResolvedValue({ data: { session: { user: user('u1') } }, error: null });
    renderAuth();
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByTestId('profile')).toHaveTextContent('none');
    await act(async () => { await vi.advanceTimersByTimeAsync(850); });
    expect(screen.getByTestId('err')).toHaveTextContent('');
    expect(screen.getByTestId('profile')).toHaveTextContent('user_u1:Africa/Cairo:0');
  });

  it('ignores a slow profile response from a previous user after the session changes', async () => {
    let resolveFirst;
    const first = new Promise((r) => { resolveFirst = r; });
    const handler = vi.fn((id) => (id === 'u1' ? first : Promise.resolve({ data: profile('u2', { username: 'user_u2', tz: 'Africa/Cairo' }), error: null })));
    // maybeSingle is called after eq('id', uid): emulate the filter by reading the eq argument.
    sb.from.mockImplementation(() => {
      let who;
      return { select: () => ({ eq: (_col, val) => { who = val; return { maybeSingle: () => handler(who) }; } }) };
    });
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('uid')).toHaveTextContent('u1'));
    await act(async () => { emitAuth('SIGNED_IN', { user: user('u2') }); await new Promise((r) => setTimeout(r, 10)); });
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('user_u2:Africa/Cairo:0'));

    // Now the stale response for u1 arrives: it must not overwrite u2's profile.
    await act(async () => { resolveFirst({ data: profile('u1', { username: 'stale_u1' }), error: null }); await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.getByTestId('profile')).toHaveTextContent('user_u2:Africa/Cairo:0');
    expect(screen.getByTestId('uid')).toHaveTextContent('u2');
  });

  it('refreshProfile re-fetches the current user and signOut clears cached data', async () => {
    let xp = 0;
    const handler = vi.fn(async () => ({ data: profile('u1', { tz: 'Africa/Cairo', xp }), error: null }));
    ProfileTable(handler);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('user_u1:Africa/Cairo:0'));

    xp = 55;
    fireEvent.click(screen.getByText('refresh'));
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('user_u1:Africa/Cairo:55'));
    expect(handler).toHaveBeenCalledTimes(2);

    let loads = 0;
    const loader = async () => { loads += 1; return { rows: [] }; };
    await cachedQuery('leaderboard:u1:weekly:50', 60_000, loader);
    await cachedQuery('leaderboard:u1:weekly:50', 60_000, loader);
    expect(loads).toBe(1); // second call served from the cache
    fireEvent.click(screen.getByText('signout'));
    await waitFor(() => expect(sb.signOut).toHaveBeenCalledTimes(1));
    await cachedQuery('leaderboard:u1:weekly:50', 60_000, loader);
    expect(loads).toBe(2); // cache was cleared on sign-out, so the loader runs again
  });
});
