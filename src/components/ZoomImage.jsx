import { useState } from 'react';
import ImageLightbox from './ImageLightbox';
import { stripCredit } from '../lib/imageCredit';

// صورة قابلة للتكبير بالنقر أو بلوحة المفاتيح (Enter / Space).
export default function ZoomImage({ src, alt: rawAlt = '', caption, className = '', ...rest }) {
  const [open, setOpen] = useState(false);
  const alt = stripCredit(rawAlt); // سطر المصدر/الترخيص يظهر في صفحة الخصوصية لا تحت الصورة
  const label = stripCredit(caption) || alt;
  const zoomLabel = label ? `تكبير الصورة: ${label}` : 'تكبير الصورة';
  const show = () => setOpen(true);
  return (<>
    <img {...rest} className={className} src={src} alt={alt} role="button" tabIndex={0} aria-haspopup="dialog" aria-label={zoomLabel}
      onClick={show}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } }} />
    {open && <ImageLightbox image={{ src, alt: label }} onClose={() => setOpen(false)} />}
  </>);
}
