import { useEffect, useState } from 'react';
import { certificateSvg } from '../lib/certSvg';
import { useCertSettings } from '../lib/certSettings';
// cert: { code, learner_name, path_name, issued_at, est_minutes }
export default function Certificate({ cert }) {
  const settings = useCertSettings();
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let off = false;
    // مكتبة الـ QR تحمل عند عرض الشهادة فقط
    import('qrcode').then(({ default: QRCode }) => {
      if (off) return;
      const url = `${window.location.origin}/verify/${cert.code}`;
      setSvg(certificateSvg({ name: cert.learner_name, path: cert.path_name, specialty: cert.specialty_name || '', issuedAt: cert.issued_at, minutes: cert.est_minutes, code: cert.code, url, qr: QRCode.create(url, { errorCorrectionLevel: 'M' }).modules, settings }));
    });
    return () => { off = true; };
  }, [cert, settings]);
  return <div className="cert-print" role="img" aria-label={`شهادة ${cert.learner_name} — ${cert.path_name}${cert.specialty_name ? ` — ${cert.specialty_name}` : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
