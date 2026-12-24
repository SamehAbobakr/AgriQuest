import { lazy } from 'react';

const RETRY_KEY = 'aq-chunk-retry';

// Hard-navigate to the current URL with a unique query parameter. This bypasses a browser/edge cache
// that still holds the previous index.html after a deploy (whose hashed chunks no longer exist).
function bounce() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_r', Date.now().toString(36));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

// User-initiated retry from the error boundary: clear the one-shot guard and load a fresh document.
export function reloadFresh() {
  try { sessionStorage.removeItem(RETRY_KEY); } catch { /* storage blocked */ }
  bounce();
}

// lazy() مع إعادة تحميل الصفحة مرة واحدة إذا فشل تحميل الملف (بعد نشر نسخة جديدة أو انقطاع الشبكة).
export default function lazyRetry(factory) {
  return lazy(() => factory().then((m) => {
    try { sessionStorage.removeItem(RETRY_KEY); } catch { /* ignore */ }
    return m;
  }).catch((err) => {
    let tried = false;
    try {
      tried = sessionStorage.getItem(RETRY_KEY) === '1';
      if (!tried) sessionStorage.setItem(RETRY_KEY, '1');
    } catch { /* ignore */ }
    if (!tried) {
      bounce();
      return new Promise(() => {});
    }
    throw err;
  }));
}
