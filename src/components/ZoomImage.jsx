import { useState } from 'react';
import ImageLightbox from './ImageLightbox';
import ResponsiveImage from './ResponsiveImage';
import { stripCredit } from '../lib/imageCredit';
import { bareImage, imageHeight } from '../lib/imageSize';

// صورة قابلة للتكبير بالنقر أو بلوحة المفاتيح (Enter / Space).
export default function ZoomImage({ src: rawSrc, alt: rawAlt = '', caption, className = '', sizes = '(max-width: 760px) 100vw, 760px', ...rest }) {
  const [open, setOpen] = useState(false);
  const [ratio, setRatio] = useState(0);
  const src = bareImage(rawSrc);
  const h = imageHeight(rawSrc);
  // بعد تحميل الصورة نحسب العرض من الارتفاع المطلوب، فتصغر على الموبايل بدون تشويه أو فراغات.
  const size = h ? {
    onLoad: (e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight),
    style: { maxWidth: '100%', maxHeight: 'none', ...(ratio ? { width: Math.round(h * ratio), height: 'auto', aspectRatio: ratio } : { height: h }) },
  } : {};
  const alt = stripCredit(rawAlt); // سطر المصدر/الترخيص يظهر في صفحة الخصوصية لا تحت الصورة
  const label = stripCredit(caption) || alt;
  const zoomLabel = label ? `تكبير الصورة: ${label}` : 'تكبير الصورة';
  const show = () => setOpen(true);
  return (<>
    <ResponsiveImage {...rest} {...size} className={className} src={src} alt={alt} sizes={sizes} role="button" tabIndex={0} aria-haspopup="dialog" aria-label={zoomLabel}
      onClick={show}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } }} />
    {open && <ImageLightbox image={{ src, alt: label }} onClose={() => setOpen(false)} />}
  </>);
}
