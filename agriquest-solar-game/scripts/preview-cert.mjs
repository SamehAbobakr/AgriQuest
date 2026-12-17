// node scripts/preview-cert.mjs  -> writes certificate-preview.svg + certificate-card.svg (sample data)
import { writeFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { certificateSvg } from '../src/lib/certSvg.js';
const url = 'https://agriquest.example/verify/AGQ-7F3A-9C21-B84D';
const qr = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
writeFileSync('certificate-preview.svg', certificateSvg({ name: 'محمد أحمد علي', path: 'أساسيات الجرار', issuedAt: '2026-12-15T10:00:00Z', minutes: 360, code: 'AGQ-7F3A-9C21-B84D', url, qr }));
writeFileSync('certificate-card.svg', certificateSvg({ preview: true }));
