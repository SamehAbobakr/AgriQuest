import { describe, it, expect } from 'vitest';
import { certificateSvg, fmtHoursAr } from '../../src/lib/certSvg.js';

describe('certificateSvg', () => {
  it('renders the full certificate with the inline brand logo when no custom logo is configured', () => {
    const svg = certificateSvg({
      name: 'محمد أحمد',
      path: 'أساسيات الجرار',
      issuedAt: '2026-12-15T10:00:00Z',
      minutes: 360,
      code: 'AGQ-1',
      url: 'https://example.test/verify/AGQ-1',
    });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('data:image/png;base64,');
    expect(svg).toContain('QestoLabX');
  });

  it('prefers a custom logo_url from certificate settings', () => {
    const svg = certificateSvg({
      preview: true,
      settings: { logo_url: 'https://cdn.example/logo.png' },
    });
    expect(svg).toContain('href="https://cdn.example/logo.png"');
    expect(svg).not.toContain('data:image/png;base64,');
  });

  it('formats Arabic hours for singular, dual, plural and fractional values', () => {
    expect(fmtHoursAr(60)).toContain('ساعة');
    expect(fmtHoursAr(120)).toContain('ساعتان');
    expect(fmtHoursAr(90)).toMatch(/[١1][٫.][٥5]/);
  });
});
