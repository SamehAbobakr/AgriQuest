import { certificateSvg } from '../lib/certSvg';
import { useCertSettings } from '../lib/certSettings';

export default function Certificate({ cert }) {
  const settings = useCertSettings();
  const svg = certificateSvg({
    name: cert.learner_name,
    path: cert.path_name,
    specialty: cert.specialty_name || '',
    settings,
  });
  return <div className="cert-print" role="img" aria-label={`شهادة ${cert.learner_name} — ${cert.path_name}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
