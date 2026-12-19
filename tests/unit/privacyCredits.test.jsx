import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import Privacy from '../../src/pages/Privacy.jsx';

describe('Privacy page image credits', () => {
  it('does not credit the removed factory hero image (USAID in Africa)', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    expect(container.querySelector('h2')).toBeTruthy();
    expect(text).not.toContain('USAID in Africa');
    expect(text).not.toContain('محطة معالجة المانجو');
    expect(text).not.toContain('مصدر الصورة');
  });

  it('keeps credits for the remaining factory photos on the privacy page', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    for (const name of ['IPPA photographer', 'Yahuzaishat', 'Thomas Fehring', 'Ctechmarketing', 'Li7618u', 'Nikitha Jotheswari']) {
      expect(text).toContain(name);
    }
    expect(text).toContain('مصادر الصور');
  });

  it('lists the irrigation/water room photo sources on the privacy page', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    for (const name of [
      'MIR ABU KALAM', 'KishanMalaviyaatCHETAK ELECTRICALS', 'Mar11', 'Le plombier du désert', 'Acroterion',
    ]) expect(text).toContain(name);
    expect(text).toContain('هندسة نظم المياه والري');
    expect(text).toContain('public/labs/CREDITS.md');
    expect(text).not.toContain('Vraj Acharya');
  });
});
