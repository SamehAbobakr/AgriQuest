// Unified Marketing & Product Analytics for QestoLabX:
// 1) First-party Supabase tracking via RPC `track_event` (works out of the box once 077 SQL runs).
// 2) Optional Google Analytics 4 (set VITE_GA_MEASUREMENT_ID=G-XXXXXXX in env).
// 3) Optional Meta Pixel for Facebook/Instagram Ads (set VITE_META_PIXEL_ID=1234567890 in env).
// Safe no-op in tests, SSR, or when env vars / migration are absent.
import { supabase } from './supabase';

const VISITOR_KEY = 'aq-vid';
const SESSION_KEY = 'aq-sid';
const ATTR_KEY = 'aq-utm-session';
const FIRST_ATTR_KEY = 'aq-utm-first';
const LOGIN_SENT_KEY = 'aq-login-tracked';
const OPT_OUT_KEY = 'aq-analytics-optout';

const GA_ID = import.meta.env?.VITE_GA_MEASUREMENT_ID || '';
const META_ID = import.meta.env?.VITE_META_PIXEL_ID || '';

let initialized = false;
let lastTrackedPath = '';

const META_EVENT_MAP = {
  page_view: 'PageView',
  sign_up: 'CompleteRegistration',
  room_join: 'Lead',
  room_complete: 'SubmitApplication',
  certificate_issue: 'Purchase',
};

const GA_EVENT_MAP = {
  sign_up: 'sign_up',
  login: 'login',
  room_join: 'join_group',
  room_complete: 'level_end',
  lab_complete: 'unlock_achievement',
  certificate_issue: 'earn_virtual_currency',
};

function safeStorage(kind) {
  try {
    return typeof window === 'undefined' ? null : window[kind];
  } catch {
    return null;
  }
}

function makeId(prefix = 'v') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function getVisitorId() {
  const ls = safeStorage('localStorage');
  if (!ls) return '';
  let id = ls.getItem(VISITOR_KEY);
  if (!id || id.length < 6) {
    id = makeId('v');
    try { ls.setItem(VISITOR_KEY, id); } catch { /* blocked */ }
  }
  return id;
}

export function getSessionId() {
  const ss = safeStorage('sessionStorage');
  if (!ss) return '';
  let id = ss.getItem(SESSION_KEY);
  if (!id) {
    id = makeId('s');
    try { ss.setItem(SESSION_KEY, id); } catch { /* blocked */ }
  }
  return id;
}

export function detectDevice(ua = '', width = 0) {
  const agent = String(ua || (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
  const w = width || (typeof window !== 'undefined' ? window.innerWidth : 0);
  if (/ipad|tablet|playbook|silk/.test(agent) || (w >= 641 && w <= 1024 && /android/.test(agent))) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/.test(agent) || (w > 0 && w <= 640)) return 'mobile';
  return 'desktop';
}

function cleanRef(ref) {
  if (!ref) return '';
  try {
    const u = new URL(ref);
    if (typeof window !== 'undefined' && u.host === window.location.host) return '';
    return u.host.replace(/^www\./, '').slice(0, 120);
  } catch {
    return '';
  }
}

export function captureAttribution(search = '', referrer = '') {
  const rawSearch = search || (typeof window !== 'undefined' ? window.location.search : '');
  const rawRef = referrer || (typeof document !== 'undefined' ? document.referrer : '');
  const params = new URLSearchParams(rawSearch);
  const utm = {
    utm_source: params.get('utm_source') || params.get('ref') || '',
    utm_medium: params.get('utm_medium') || '',
    utm_campaign: params.get('utm_campaign') || '',
    utm_content: params.get('utm_content') || '',
    utm_term: params.get('utm_term') || '',
    referrer: cleanRef(rawRef),
  };
  const hasUtm = Boolean(utm.utm_source || utm.utm_medium || utm.utm_campaign || utm.utm_content || utm.utm_term);
  const ss = safeStorage('sessionStorage');
  const ls = safeStorage('localStorage');

  if (hasUtm || utm.referrer) {
    if (ss) {
      try { ss.setItem(ATTR_KEY, JSON.stringify(utm)); } catch { /* blocked */ }
    }
    if (ls && !ls.getItem(FIRST_ATTR_KEY)) {
      try { ls.setItem(FIRST_ATTR_KEY, JSON.stringify(utm)); } catch { /* blocked */ }
    }
    return utm;
  }

  try {
    const saved = ss?.getItem(ATTR_KEY) || ls?.getItem(FIRST_ATTR_KEY);
    if (saved) return JSON.parse(saved);
  } catch { /* ignore */ }
  return utm;
}

function isOptedOut() {
  const ls = safeStorage('localStorage');
  if (ls?.getItem(OPT_OUT_KEY) === '1') return true;
  return false;
}

function dntEnabled() {
  try {
    return navigator.doNotTrack === '1' || window.doNotTrack === '1';
  } catch {
    return false;
  }
}

function loadGa4() {
  if (!GA_ID || typeof document === 'undefined' || dntEnabled()) return;
  if (document.getElementById('aq-ga4')) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { send_page_view: false, anonymize_ip: true });
  const s = document.createElement('script');
  s.id = 'aq-ga4';
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(s);
}

function loadMetaPixel() {
  if (!META_ID || typeof document === 'undefined' || dntEnabled()) return;
  if (window.fbq) return;
  !(function (f, b, e, v, n, t, s) {
    if (f.fbq) return;
    n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!f._fbq) f._fbq = n;
    n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
    t = b.createElement(e); t.async = !0; t.src = v;
    s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
  window.fbq('init', META_ID);
}

export function analyticsStatus() {
  return {
    firstParty: true,
    ga4: Boolean(GA_ID),
    gaId: GA_ID || null,
    metaPixel: Boolean(META_ID),
    metaId: META_ID || null,
  };
}

export function initAnalytics() {
  if (initialized || typeof window === 'undefined' || isOptedOut()) return;
  initialized = true;
  captureAttribution();
  getVisitorId();
  getSessionId();
  loadGa4();
  loadMetaPixel();
}

export function identifyUser(user) {
  if (!initialized || typeof window === 'undefined' || isOptedOut()) return;
  const uid = user?.id || null;
  if (GA_ID && typeof window.gtag === 'function') {
    window.gtag('config', GA_ID, { user_id: uid || undefined, send_page_view: false });
  }
  if (!uid) return;
  // Send one `login` event per browser session per signed-in user
  const ss = safeStorage('sessionStorage');
  if (ss) {
    const key = `${LOGIN_SENT_KEY}:${uid}`;
    if (!ss.getItem(key)) {
      try { ss.setItem(key, '1'); } catch { /* blocked */ }
      trackEvent('login', { method: user?.app_metadata?.provider || 'session' });
    }
  }
}

export function trackEvent(eventName, meta = {}, explicitPath = '') {
  if (typeof window === 'undefined' || isOptedOut()) return;
  const visitorId = getVisitorId();
  if (!visitorId) return;
  const attr = captureAttribution();
  const path = explicitPath || window.location.pathname || '/';

  // 1) Google Analytics 4
  if (GA_ID && typeof window.gtag === 'function' && !dntEnabled()) {
    if (eventName === 'page_view') {
      window.gtag('event', 'page_view', { page_path: path, page_title: document.title });
    } else {
      window.gtag('event', GA_EVENT_MAP[eventName] || eventName, { ...meta, page_path: path });
    }
  }

  // 2) Meta Pixel (Facebook / Instagram Ads)
  if (META_ID && typeof window.fbq === 'function' && !dntEnabled()) {
    const std = META_EVENT_MAP[eventName];
    if (std) window.fbq('track', std, meta);
    else window.fbq('trackCustom', eventName, meta);
  }

  // 3) First-party Supabase tracking (fire-and-forget; never breaks UX if migration isn't run yet)
  try {
    Promise.resolve(
      supabase.rpc('track_event', {
        p_event_name: eventName,
        p_visitor_id: visitorId,
        p_session_id: getSessionId(),
        p_path: path,
        p_referrer: attr.referrer || null,
        p_utm_source: attr.utm_source || null,
        p_utm_medium: attr.utm_medium || null,
        p_utm_campaign: attr.utm_campaign || null,
        p_utm_content: attr.utm_content || null,
        p_utm_term: attr.utm_term || null,
        p_device: detectDevice(),
        p_meta: meta && typeof meta === 'object' ? meta : {},
      })
    ).catch(() => {});
  } catch { /* ignore */ }
}

export function trackPageView(pathname) {
  if (!pathname || pathname === lastTrackedPath) return;
  lastTrackedPath = pathname;
  trackEvent('page_view', {}, pathname);
}
