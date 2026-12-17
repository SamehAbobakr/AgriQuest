import { lazy } from 'react';
// lazy() مع إعادة تحميل الصفحة مرة واحدة إذا فشل تحميل الملف (بعد نشر نسخة جديدة أو انقطاع الشبكة).
export default function lazyRetry(factory) {
  return lazy(() => factory().then((m) => { try { sessionStorage.removeItem('aq-chunk-retry'); } catch { /* ignore */ } return m; }).catch((err) => {
    let tried = false;
    try { tried = sessionStorage.getItem('aq-chunk-retry') === '1'; if (!tried) sessionStorage.setItem('aq-chunk-retry', '1'); } catch { /* ignore */ }
    if (!tried) { window.location.reload(); return new Promise(() => {}); }
    throw err;
  }));
}
