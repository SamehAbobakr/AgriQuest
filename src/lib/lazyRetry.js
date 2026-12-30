import { lazy } from 'react';

const RETRY_KEY = 'aq-chunk-retry';
let attempted = false;
let reloading = false;

// Hard-navigate to the current URL with a unique query parameter. This bypasses a browser/edge cache
// that still holds the previous index.html after a deploy (whose hashed chunks no longer exist).
function bounce() {
  reloading = true;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_r', Date.now().toString(36));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

function clearGuard() {
  attempted = false;
  reloading = false;
  try { sessionStorage.removeItem(RETRY_KEY); } catch { /* storage blocked */ }
}

// One automatic reload per session when a hashed chunk is missing after a new deploy.
// Returns true when a reload was triggered (or is already in progress), false when already tried.
export function recoverChunkError() {
  if (reloading) return true;
  if (attempted) return false;
  attempted = true;
  try {
    if (sessionStorage.getItem(RETRY_KEY) === '1') return false;
    sessionStorage.setItem(RETRY_KEY, '1');
  } catch { /* storage blocked: keep the in-memory one-shot guard */ }
  bounce();
  return true;
}

// User-initiated retry from the error boundary: clear the one-shot guard and load a fresh document.
export function reloadFresh() {
  clearGuard();
  bounce();
}

// Shared retry path for direct dynamic imports (not only React.lazy routes).
export function importWithRetry(factory) {
  return factory().then((m) => {
    clearGuard();
    return m;
  }).catch((err) => {
    if (recoverChunkError()) return new Promise(() => {});
    throw err;
  });
}

// lazy() مع إعادة تحميل الصفحة مرة واحدة إذا فشل تحميل الملف (بعد نشر نسخة جديدة أو انقطاع الشبكة).
export default function lazyRetry(factory) {
  return lazy(() => importWithRetry(factory));
}
