import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// عارض صورة مكبّرة فوق الصفحة: يُغلق بزر الإغلاق أو النقر خارج الصورة أو مفتاح Esc.
export default function ImageLightbox({ image, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    if (!image) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [image, onClose]);
  if (!image) return null;
  const label = image.alt || '';
  return createPortal(
    <div className="img-lb" role="dialog" aria-modal="true" aria-label="عرض الصورة مكبرة"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <button ref={closeRef} type="button" className="img-lb-close" aria-label="إغلاق الصورة" onClick={onClose}><X size={22} aria-hidden /></button>
      <figure className="img-lb-in">
        <img src={image.src} alt={label || 'الصورة المكبرة'} />
        {label && <figcaption>{label}</figcaption>}
      </figure>
    </div>,
    document.body,
  );
}
