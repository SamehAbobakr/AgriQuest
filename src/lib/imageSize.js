// ارتفاع الصورة يُحفظ داخل رابطها نفسه (…/photo.webp#h=300) فلا يحتاج أي تعديل في قاعدة البيانات.
const TAG = /#h=(\d+)$/;
export const imageHeight = (url) => Number(String(url || '').match(TAG)?.[1]) || 0;
export const bareImage = (url) => String(url || '').replace(TAG, '');
export const withHeight = (url, h) => (h ? `${bareImage(url)}#h=${h}` : bareImage(url));

// غلاف من نوع «أيقونة» (…/icon.webp#fit=icon) يظهر كاملًا من غير قص.
export const isIcon = (url) => /#fit=icon$/.test(String(url || ''));
export const withIcon = (url, on) => `${String(url || '').replace(/#fit=icon$/, '')}${on ? '#fit=icon' : ''}`;
