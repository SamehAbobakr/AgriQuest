import { useState } from 'react';
import { certificateSvg } from '../lib/certSvg';

const initialSample = {
  name: 'أحمد محمود',
  path: 'هندسة نظم الري الحديثة',
  specialty: 'الهندسة الزراعية',
};

export default function CertificateSample({ settings }) {
  const [sample, setSample] = useState(initialSample);
  const svg = certificateSvg({
    ...sample,
    sample: true,
    settings: {
      ...settings,
      sig1_label: settings?.sig1_label || 'CEO : Sameh Mohamed',
      sig2_label: settings?.sig2_label || 'الإدارة الأكاديمية',
    },
  });
  return (
    <section className="cert-sample" aria-label="معاينة الشهادة التجريبية">
      <h4>معاينة الشهادة</h4>
      <p className="muted">بيانات تجريبية للمعاينة فقط، ولا تصدر شهادة أو تحفظ بيانات متعلم.</p>
      <div className="cert-sample-fields" dir="rtl">
        {[
          ['name', 'اسم المتعلم'],
          ['path', 'اسم المسار'],
          ['specialty', 'اسم التخصص'],
        ].map(([key, label]) => (
          <label key={key}>
            {label}
            <input value={sample[key]} maxLength={64} onChange={(event) => {
              setSample((current) => ({ ...current, [key]: event.target.value }));
            }} />
          </label>
        ))}
      </div>
      <div className="cert-art" role="img" aria-label="نموذج شهادة تجريبي" dangerouslySetInnerHTML={{ __html: svg }} />
      <button className="btn secondary" type="button" onClick={() => setSample(initialSample)}>إعادة البيانات التجريبية</button>
    </section>
  );
}
