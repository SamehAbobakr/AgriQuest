import { useMemo } from 'react';
import QRCode from 'qrcode';
import { certificateSvg } from '../lib/certSvg';
import { useCertSettings } from '../lib/certSettings';
// cert: { code, learner_name, path_name, issued_at, est_minutes }
export default function Certificate({ cert }) {
  const settings = useCertSettings();
  const svg = useMemo(() => {
    const url = `${window.location.origin}/verify/${cert.code}`;
    return certificateSvg({ name: cert.learner_name, path: cert.path_name, issuedAt: cert.issued_at, minutes: cert.est_minutes, code: cert.code, url, qr: QRCode.create(url, { errorCorrectionLevel: 'M' }).modules, settings });
  }, [cert, settings]);
  return <div className="cert-print" role="img" aria-label={`شهادة ${cert.learner_name} — ${cert.path_name}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
