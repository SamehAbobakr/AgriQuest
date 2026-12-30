// npm run cert:preview -> writes artifacts/certificate-preview.svg + artifacts/certificate-card.svg (sample data)
// Uses Vite's SSR loader so the shared src/lib/certSvg.js module (including its `?inline` logo import) runs in Node.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import QRCode from 'qrcode';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'artifacts');
mkdirSync(outDir, { recursive: true });

const server = await createServer({
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true },
});

try {
  const { certificateSvg } = await server.ssrLoadModule('/src/lib/certSvg.js');
  const url = 'https://agriquest.example/verify/AGQ-7F3A-9C21-B84D';
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  const full = certificateSvg({
    name: 'محمد أحمد علي',
    path: 'أساسيات الجرار',
    issuedAt: '2026-12-15T10:00:00Z',
    minutes: 360,
    code: 'AGQ-7F3A-9C21-B84D',
    url,
    qr,
  });
  const card = certificateSvg({ preview: true });
  writeFileSync(path.join(outDir, 'certificate-preview.svg'), full);
  writeFileSync(path.join(outDir, 'certificate-card.svg'), card);
  console.log('Wrote artifacts/certificate-preview.svg and artifacts/certificate-card.svg');
} finally {
  await server.close();
}
