// ارتفاع الصورة يُحفظ داخل رابطها نفسه (…/photo.webp#h=300) فلا يحتاج أي تعديل في قاعدة البيانات.
const TAG = /#h=(\d+)$/;
export const imageHeight = (url) => Number(String(url || '').match(TAG)?.[1]) || 0;
export const bareImage = (url) => String(url || '').replace(TAG, '');
export const withHeight = (url, h) => (h ? `${bareImage(url)}#h=${h}` : bareImage(url));

// غلاف من نوع «أيقونة» (…/icon.webp#fit=icon-44598a): يظهر كاملًا فوق شريط باللون المحفوظ في الرابط.
const ICON = /#fit=icon(?:-([0-9a-f]{6}))?$/i;
export const isIcon = (url) => ICON.test(String(url || ''));
export const iconColor = (url) => `#${String(url || '').match(ICON)?.[1] || '44598a'}`;
export const bareIcon = (url) => String(url || '').replace(ICON, '');
export const withIcon = (url, on, color = iconColor(url)) => `${bareIcon(url)}${on ? `#fit=icon-${color.slice(1)}` : ''}`;
