// Synthetic-account authentication for k6 flows. Tokens live only in VU memory.
import { fail } from 'k6';
import { LT_USERS, LT_EMAIL, LT_PASSWORD } from '../config.js';
import { gotrue, ok } from './client.js';

const sessions = {}; // user index -> { token, refresh, expiresAt, user, email }

export function authConfigured() {
  return LT_USERS > 0 && LT_EMAIL.indexOf('{n}') >= 0 && LT_PASSWORD.length > 0;
}

export function requireAuthConfig(flowName) {
  if (!authConfigured()) {
    fail(flowName + ' needs synthetic accounts: set -e LOADTEST_USERS=... -e LOADTEST_EMAIL=loadtest+{n}@example.com -e LOADTEST_PASSWORD=...');
  }
}

export function userIndexForVU(vu) {
  const v = vu || __VU || 1;
  return (v - 1) % LT_USERS;
}

export function emailFor(i) {
  return LT_EMAIL.replace('{n}', String(i + 1));
}

function passwordLogin(i) {
  const email = emailFor(i);
  const res = gotrue('POST', 'token?grant_type=password', { email: email, password: LT_PASSWORD }, null, { flow: 'auth', step: 'password_grant' });
  if (!ok(res, 'auth password grant')) return null;
  const b = res.json();
  if (!b || !b.access_token) return null;
  return {
    email: email,
    token: b.access_token,
    refresh: b.refresh_token,
    expiresAt: Date.now() + Math.max(60, (b.expires_in || 3600) - 120) * 1000,
    user: b.user || {},
  };
}

function refreshSession(s, i) {
  if (!s.refresh) return passwordLogin(i);
  const res = gotrue('POST', 'token?grant_type=refresh_token', { refresh_token: s.refresh }, null, { flow: 'auth', step: 'refresh_grant' });
  if (!ok(res, 'auth refresh grant')) return passwordLogin(i);
  const b = res.json();
  if (!b || !b.access_token) return passwordLogin(i);
  s.token = b.access_token;
  s.refresh = b.refresh_token || s.refresh;
  s.expiresAt = Date.now() + Math.max(60, (b.expires_in || 3600) - 120) * 1000;
  if (b.user) s.user = b.user;
  return s;
}

/** Return a valid session for user index i, logging in or refreshing when needed. */
export function sessionFor(i) {
  let s = sessions[i];
  if (!s) {
    s = passwordLogin(i);
    if (!s) return null;
    sessions[i] = s;
    return s;
  }
  if (Date.now() >= s.expiresAt) {
    s = refreshSession(s, i);
    if (!s) return null;
    sessions[i] = s;
  }
  return s;
}

/** Session for the VU handling this iteration. */
export function currentSession() {
  const i = userIndexForVU();
  return sessionFor(i);
}

/** The profile username (used for public profile and followers queries). */
export function usernameFor(session) {
  if (!session) return '';
  const u = session.user || {};
  const meta = u.user_metadata || {};
  return meta.username || meta.preferred_username || ('user_' + String(u.id || '').slice(0, 8));
}
